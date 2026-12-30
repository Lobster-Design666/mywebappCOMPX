# CompX — AI Tennis Lab

Upload a clip of yourself hitting; CompX samples frames from the video, sends them
to Google's Gemini for analysis, and returns a per-stroke technique report with scores,
written notes, corrections and drills. A coach chat sits on top of that report so
you can ask follow-up questions.

Free and usable with no account. Creating a local profile adds saved history,
streaks and milestones.

## Quick start

```bash
npm install
cp .env.local.example .env.local   # add your GOOGLE_GENERATIVE_AI_API_KEY
npm run dev                        # http://localhost:3000
```

**The app runs without an API key.** Uploads, frame extraction and the whole UI
work; the analysis and chat endpoints fall back to a deterministic demo engine and
every demo report is labelled as such in the interface. Add a key for real
analysis.

## How the analysis works

1. **Frames are extracted in the browser** (`lib/frames.ts`). A `<video>` element
   is seeked to twelve evenly-spaced timestamps inside the segment the player
   trimmed to, and each frame is drawn to a canvas and exported as a JPEG capped
   at 960px on the long edge. Trimming to one swing (about 5 seconds) puts the
   frames roughly 0.4 s apart, close enough to follow the swing's phases.
2. **Only those frames are uploaded.** The video file itself never leaves the
   device — this keeps request sizes small and means large clips are not a
   problem.
3. **`POST /api/analyze`** sends the frames, each labelled with its timestamp, to
   Gemini with a `responseSchema`, so the reply is guaranteed-shape JSON rather
   than prose that needs parsing. Scores are clamped and every field is
   validated server-side before it reaches the client. For each swing phase the
   model names the frame its note is based on, and the report shows a small
   still of that frame beside the note.
4. **`POST /api/chat`** streams a reply from the same model, grounded in the
   player's actual results: the report they opened the coach from (or their
   latest), including phase notes, pro comparisons and drills, plus a short
   history of recent scores for progress questions. `lib/coach.ts` builds this
   on the client without images, and the route rebuilds it field by field.

`lib/gemini.ts` talks to the REST API over `fetch` — no AI SDK dependency. It
walks a list of candidate models, treating 404 (model retired for this key), 503
(high demand) and 429 (rate limited) as "try the next one", which matters on the
free tier where any single model can be briefly unavailable. Note Gemini frames
its SSE stream with CRLF CRLF, not LF LF.

With no API key, both routes use the demo engine so the app can be tried
locally. With a key, a failed analysis (Gemini busy, refusal, parse or network
error) returns a retryable error instead of a simulated report — a fake report
would be saved to history and skew the trends. The upload page offers **Try
again**, which resends the frames it already extracted, and the failed attempt
is refunded from the hourly limit. Chat still falls back to a canned reply.

## Storage

Everything lives in `localStorage` under `compx.store.v1`: profile, analyses and
chat history. There is no backend database and nothing is sent anywhere except
the frames going to the analysis endpoint.

`lib/storage.ts` exposes the store through `useSyncExternalStore`, so the server
render and the first client render both see an empty store and hydration never
mismatches. If the quota is exceeded, stored thumbnails are dropped and the write
is retried.

Because nothing leaves the browser, the dashboard has a **Backup & restore**
card: it downloads everything as a JSON file and restores it on any device,
either merging with what's there (duplicates dropped by report id) or replacing
it. Imported files are validated field by field (`parseBackup` in
`lib/storage.ts`), so a damaged or hand-edited backup skips bad reports rather
than breaking the app.

The original clips are kept separately in **IndexedDB** (`lib/video-store.ts`),
keyed by report id, so a report can replay its swing with each phase marked on
the timeline, slow motion and looping (`components/swing-player.tsx`). Videos
stay on the device that analysed them, only the five most recent are kept, and
they aren't part of backups — a report without its video falls back to stills.

To swap in a real database later, `useStore()` is the only surface that touches
persistence — replace its internals and the pages are unchanged.

## Project layout

```
app/
  page.tsx              landing page
  (app)/                signed-in shell — sidebar + seven screens
    dashboard/          scores, recent reports, profile
    upload/             drag & drop, frame extraction, progress
    analysis/           per-stroke scorecard, strengths, fixes, drills
    coach/              streaming chat grounded in the latest report
    performance/        trend chart, stroke averages, drill history, export
    compare/            two reports side by side: score deltas, phase stills
    streaks/            streak tiles, activity heatmap, trends, badges
  api/analyze/          frames -> Gemini -> structured report
  api/chat/             streaming coach replies
components/
  charts.tsx            SVG line chart + activity heatmap (no chart library)
  icons.tsx             every icon in the app, as inline SVG
  app-shell.tsx         sidebar, mobile drawer, page header
  ui.tsx                buttons, cards, badges, score ring, meters
lib/
  frames.ts             browser-side video frame extraction
  storage.ts            localStorage store + streak computation
  derive.ts             week buckets, heatmap cells, summary export
  compare.ts            report diffing and default before/after pairing
  coach.ts              what the coach chat is told about the player's reports
  video-store.ts        on-device clip storage (IndexedDB) for report playback
  demo-engine.ts        deterministic fallback analysis
  viz.ts                validated chart palettes
```

## Chart colours

The multi-series palette in `lib/viz.ts` was checked with a palette validator
against the panel surface in dark mode and passes on lightness band, chroma
floor, colour-vision separation (worst all-pairs deutan ΔE 14.5), normal-vision
separation and 3:1 contrast. The neon brand colours are deliberately *not* used
as a multi-series set — three neon greens are nearly indistinguishable to a
red-green colourblind viewer. They remain in use for UI accents, single-series
marks and status bands, none of which are categorical encodings.

Every chart also ships a legend, direct end-labels, a hover tooltip and a "view
as table" toggle, so identity is never carried by colour alone.

## Scripts

```bash
npm run dev      # dev server (Turbopack)
npm run build    # production build
npm run start    # serve the production build
npm run lint     # eslint
```

## Installing on a phone

CompX is an installable web app (`app/manifest.ts`, icons in `public/` and
`app/apple-icon.png`). It opens full-screen from the home screen and starts on
the dashboard. iPhones never prompt, so the dashboard shows Share → Add to
Home Screen steps there (`components/install-tip.tsx`); Android Chrome gets an
Install button. Note that an iPhone home-screen app has storage separate from
Safari, so reports move across with Backup & restore.

## Deploying

The Vercel project is connected to this GitHub repo: every push to `main`
deploys to production at https://compx-xi.vercel.app, and pushes to other
branches get a preview URL. The Gemini key lives in the Vercel project's
environment variables (`GOOGLE_GENERATIVE_AI_API_KEY`), never in the repo.
