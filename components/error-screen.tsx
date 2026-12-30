import type { ReactNode } from "react";
import { IconAlert } from "./icons";

/** Shared layout for the crash and not-found pages. */
export function ErrorScreen({
  code,
  title,
  body,
  actions,
  footnote,
}: {
  code: string;
  title: string;
  body: ReactNode;
  actions: ReactNode;
  footnote?: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-5 py-16 text-center">
      <span className="mb-5 grid h-14 w-14 place-items-center rounded-full bg-lime/10 text-lime">
        <IconAlert className="h-6 w-6" />
      </span>
      <p className="text-xs font-bold tracking-[0.14em] text-faint uppercase">{code}</p>
      <h1 className="mt-2 text-2xl font-semibold text-text">{title}</h1>
      <div className="mt-3 text-sm leading-relaxed text-muted">{body}</div>
      <div className="mt-7 flex flex-wrap justify-center gap-2">{actions}</div>
      {footnote && <p className="mt-6 text-xs text-faint">{footnote}</p>}
    </div>
  );
}
