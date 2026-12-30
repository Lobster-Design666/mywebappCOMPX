/**
 * Google Generative AI (Gemini) REST client.
 *
 * Deliberately hand-rolled over `fetch` rather than pulling in an SDK: the two
 * calls this app makes are small, and it keeps the dependency list to just
 * Next and React.
 *
 * The free tier is rate limited, so both helpers surface a distinguishable
 * error on 429 and the routes fall back to the demo engine rather than
 * failing the request.
 */

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

/**
 * Tried in order; the first that isn't a 404 wins. All are free-tier and
 * vision-capable. The Gemini 1.x/2.x flash models are NOT listed: Google has
 * retired them for new API keys, and they now 404 with "no longer available to
 * new users". Override with GEMINI_MODEL if you want to pin a specific one.
 */
const MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-flash-latest",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
].filter((m): m is string => Boolean(m));

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly rateLimited = false,
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

export function geminiKey(): string | null {
  return process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY || null;
}

export interface Part {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string };
}

function extractText(payload: GeminiResponse): string {
  const candidate = payload.candidates?.[0];
  if (payload.promptFeedback?.blockReason) {
    throw new GeminiError(`Request blocked: ${payload.promptFeedback.blockReason}`, 200);
  }
  if (candidate?.finishReason && !["STOP", "MAX_TOKENS"].includes(candidate.finishReason)) {
    throw new GeminiError(`Generation stopped: ${candidate.finishReason}`, 200);
  }
  const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text.trim()) throw new GeminiError("Empty response from Gemini", 200);
  return text;
}

/**
 * How long one model gets to answer before we move on to the next. A model
 * under heavy load can sit on a request for minutes; without a cap, one slow
 * model would hold the whole analysis hostage while faster ones sat idle.
 * Two attempts fit inside the client's 2-minute limit.
 */
const MODEL_TIMEOUT_MS = 50_000;

async function callModel(
  model: string,
  body: unknown,
  key: string,
  stream: boolean,
  timeoutMs: number,
): Promise<Response> {
  const method = stream ? "streamGenerateContent?alt=sse&" : "generateContent?";
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const response = await fetch(`${ENDPOINT}/${model}:${method}key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
    if (stream) {
      // The first bytes are in, so the model is answering; let the stream run.
      clearTimeout(timer);
      return response;
    }
    // Read the whole reply under the same deadline, then hand back a plain copy.
    const text = await response.text();
    clearTimeout(timer);
    return new Response(text, { status: response.status, headers: response.headers });
  } catch (error) {
    clearTimeout(timer);
    throw error;
  }
}

/** Statuses that mean "try the next model" rather than "give up". */
const RETRY_NEXT = new Set([404, 429, 503]);
const TIMED_OUT = 504;

/**
 * When every model was busy, the analysis waits this long and makes one more
 * pass. Google's own 503 message says demand spikes are usually short-lived.
 */
const BUSY_RETRY_DELAY_MS = 8_000;
/**
 * Everything, retries included, has to finish inside this budget so the reply
 * reaches the browser before its 2-minute limit gives up on the request.
 */
const TOTAL_BUDGET_MS = 105_000;
/** Not worth starting a call with less time than this left. */
const MIN_ATTEMPT_MS = 10_000;

interface Attempt {
  model: string;
  /** 429/503/timeout: worth another go later. */
  busy: boolean;
  timedOut: boolean;
}

async function onePass(
  models: string[],
  body: unknown,
  key: string,
  stream: boolean,
  deadline: number,
  attempts: Attempt[],
): Promise<{ response: Response | null; lastError: GeminiError | null }> {
  let lastError: GeminiError | null = null;

  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining < MIN_ATTEMPT_MS) break;
    const timeoutMs = Math.min(MODEL_TIMEOUT_MS, remaining);

    let response: Response;
    const began = Date.now();
    try {
      response = await callModel(model, body, key, stream, timeoutMs);
    } catch (networkError) {
      const timedOut = networkError instanceof Error && networkError.name === "AbortError";
      console.warn(`[gemini] ${model} ${timedOut ? "timed out" : "network error"} after ${Date.now() - began}ms`);
      attempts.push({ model, busy: timedOut, timedOut });
      lastError = new GeminiError(
        timedOut
          ? `${model} gave no answer within ${Math.round(timeoutMs / 1000)}s`
          : `Network error reaching ${model}: ${networkError instanceof Error ? networkError.message : "unknown"}`,
        timedOut ? TIMED_OUT : 0,
      );
      continue;
    }

    console.info(`[gemini] ${model} -> ${response.status} in ${Date.now() - began}ms`);
    if (response.ok) return { response, lastError: null };

    const detail = await response.text().catch(() => "");
    if (RETRY_NEXT.has(response.status)) {
      attempts.push({ model, busy: response.status !== 404, timedOut: false });
      lastError = new GeminiError(
        `${model} -> ${response.status}: ${detail.slice(0, 120)}`,
        response.status,
        response.status === 429,
      );
      continue;
    }

    throw new GeminiError(`Gemini ${response.status}: ${detail.slice(0, 200)}`, response.status);
  }

  return { response: null, lastError };
}

/**
 * Walks the model list until one answers.
 *
 * On the free tier a model being momentarily unavailable is routine, so 404
 * (retired for this key), 503 (high demand), 429 (rate limited) and timeouts
 * all fall through to the next candidate. Anything else is a real error and
 * stops the walk immediately. With `retryWhenBusy`, if every model was busy,
 * it waits briefly and tries again: models that refused quickly first (they
 * tend to recover), the one that hung last.
 */
async function withModel(
  body: unknown,
  key: string,
  stream: boolean,
  retryWhenBusy = false,
): Promise<Response> {
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const attempts: Attempt[] = [];

  const first = await onePass(MODELS, body, key, stream, deadline, attempts);
  if (first.response) return first.response;

  const allBusy = attempts.length > 0 && attempts.every((a) => a.busy);
  if (
    retryWhenBusy &&
    allBusy &&
    deadline - Date.now() > BUSY_RETRY_DELAY_MS + MIN_ATTEMPT_MS
  ) {
    console.info(`[gemini] every model busy; retrying in ${BUSY_RETRY_DELAY_MS / 1000}s`);
    await new Promise((resolve) => setTimeout(resolve, BUSY_RETRY_DELAY_MS));
    const busyModels = attempts.filter((a) => a.busy);
    const order = [
      ...busyModels.filter((a) => !a.timedOut).map((a) => a.model),
      ...busyModels.filter((a) => a.timedOut).map((a) => a.model),
    ];
    const second = await onePass(order, body, key, stream, deadline, attempts);
    if (second.response) return second.response;
    throw second.lastError ?? first.lastError ?? new GeminiError("Every Gemini model is busy", 503);
  }

  throw first.lastError ?? new GeminiError("No usable Gemini model for this API key", 404);
}

/** Single-shot generation constrained to a JSON schema. */
export async function geminiJson(options: {
  system: string;
  parts: Part[];
  schema: unknown;
  maxOutputTokens?: number;
}): Promise<string> {
  const key = geminiKey();
  if (!key) throw new GeminiError("No Gemini API key configured", 401);

  const response = await withModel(
    {
      systemInstruction: { parts: [{ text: options.system }] },
      contents: [{ role: "user", parts: options.parts }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: options.schema,
        maxOutputTokens: options.maxOutputTokens ?? 4096,
        temperature: 0.4,
      },
    },
    key,
    false,
    true, // an analysis is worth one more pass when every model is busy
  );

  return extractText((await response.json()) as GeminiResponse);
}

/** Streaming chat. Yields plain text deltas. */
export async function geminiStream(options: {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxOutputTokens?: number;
}): Promise<ReadableStream<Uint8Array>> {
  const key = geminiKey();
  if (!key) throw new GeminiError("No Gemini API key configured", 401);

  const response = await withModel(
    {
      systemInstruction: { parts: [{ text: options.system }] },
      contents: options.messages.map((m) => ({
        // Gemini calls the assistant side "model".
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      generationConfig: {
        maxOutputTokens: options.maxOutputTokens ?? 2048,
        temperature: 0.7,
      },
    },
    key,
    true,
  );

  const upstream = response.body;
  if (!upstream) throw new GeminiError("No response body", 502);

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = upstream.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // Gemini terminates SSE frames with CRLF CRLF, not LF LF. Splitting on
          // "\n\n" alone silently buffers the entire stream and emits nothing.
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const line = frame
              .split(/\r?\n/)
              .find((l) => l.startsWith("data:"));
            if (!line) continue;
            const json = line.slice(5).trim();
            if (!json || json === "[DONE]") continue;
            try {
              const payload = JSON.parse(json) as GeminiResponse;
              const text =
                payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
              if (text) controller.enqueue(encoder.encode(text));
            } catch {
              /* partial frame — ignore and keep buffering */
            }
          }
        }

        // A final frame with no trailing blank line would otherwise be dropped.
        const tail = buffer.split(/\r?\n/).find((l) => l.startsWith("data:"));
        if (tail) {
          const json = tail.slice(5).trim();
          if (json && json !== "[DONE]") {
            try {
              const payload = JSON.parse(json) as GeminiResponse;
              const text =
                payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
              if (text) controller.enqueue(encoder.encode(text));
            } catch {
              /* incomplete trailing frame */
            }
          }
        }

        controller.close();
      } catch {
        controller.enqueue(
          encoder.encode("\n\nThe coach connection dropped mid-reply. Try sending that again."),
        );
        controller.close();
      } finally {
        reader.releaseLock();
      }
    },
  });
}
