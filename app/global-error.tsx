"use client";

import "./globals.css";

/**
 * Last resort: the root layout itself failed, so this renders its own
 * document. Kept deliberately simple — plain links, no app components.
 */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <title>Something went wrong · CompX</title>
        <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-5 text-center">
          <p className="text-xs font-bold tracking-[0.14em] text-faint uppercase">CompX</p>
          <h1 className="mt-2 text-2xl font-semibold text-text">Something went wrong loading the app</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Your reports are safe in this browser. Try again, or reload the page.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => retry()}
              className="h-11 rounded-xl bg-lime px-5 text-sm font-semibold text-ink"
            >
              Try again
            </button>
            {/* A full page load on purpose: the app's own navigation may be what broke. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="flex h-11 items-center rounded-xl border border-line px-5 text-sm text-muted">
              Home page
            </a>
          </div>
          {error.digest && <p className="mt-6 text-xs text-faint">Error reference: {error.digest}</p>}
        </main>
      </body>
    </html>
  );
}
