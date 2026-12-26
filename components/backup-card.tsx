"use client";

import { useRef, useState } from "react";
import { Button, Card, Notice, SectionTitle } from "./ui";
import { IconAlert, IconCheck, IconDownload, IconUpload } from "./icons";
import { exportBackup, parseBackup, useStore } from "@/lib/storage";
import { dateStamp, downloadFile } from "@/lib/download";
import type { StoreShape } from "@/lib/types";

/** Backups are a few MB at most; anything far larger isn't one. */
const MAX_FILE_BYTES = 25 * 1024 * 1024;

type Status = { tone: "ok" | "warn"; text: string } | null;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function BackupCard() {
  const { store, restoreBackup } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ data: StoreShape; skipped: number } | null>(null);
  const [status, setStatus] = useState<Status>(null);

  const hasData = store.analyses.length > 0 || !!store.profile;

  function download() {
    downloadFile(exportBackup(), `compx-backup-${dateStamp()}.json`, "application/json");
    setStatus({
      tone: "ok",
      text: `Backup saved with ${plural(store.analyses.length, "report")}. Keep the file somewhere safe, like iCloud Drive or Google Drive.`,
    });
  }

  async function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // let the same file be picked again
    if (!file) return;
    setPending(null);

    if (file.size > MAX_FILE_BYTES) {
      setStatus({ tone: "warn", text: "That file is far too big to be a CompX backup." });
      return;
    }
    const parsed = parseBackup(await file.text());
    if (!parsed.ok) {
      setStatus({ tone: "warn", text: parsed.error });
      return;
    }
    // Nothing here to lose, so skip the merge/replace question.
    if (!hasData) apply(parsed.data, parsed.skipped, "replace");
    else {
      setStatus(null);
      setPending({ data: parsed.data, skipped: parsed.skipped });
    }
  }

  function apply(data: StoreShape, skipped: number, mode: "merge" | "replace") {
    const before = new Set(store.analyses.map((a) => a.id));
    const added = data.analyses.filter((a) => !before.has(a.id)).length;
    const saved = restoreBackup(data, mode);
    setPending(null);

    if (!saved) {
      setStatus({
        tone: "warn",
        text: "This backup is too large for this browser's storage. It's loaded for now but will be gone when you close the tab.",
      });
      return;
    }
    const restored =
      mode === "merge"
        ? `Merged: ${plural(added, "new report")} added.`
        : `Restored ${plural(data.analyses.length, "report")}${data.profile ? ` and ${data.profile.name}'s profile` : ""}.`;
    setStatus({
      tone: "ok",
      text: skipped
        ? `${restored} ${plural(skipped, "damaged report")} couldn't be read and ${skipped === 1 ? "was" : "were"} skipped.`
        : restored,
    });
  }

  return (
    <Card>
      <SectionTitle
        title="Backup & restore"
        hint="Your history lives only in this browser. Save a backup to keep it safe or move it to another device."
      />

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="md" onClick={download} disabled={!hasData}>
          <IconDownload className="h-4 w-4" />
          Download backup
        </Button>
        <Button variant="ghost" size="md" onClick={() => input.current?.click()}>
          <IconUpload className="h-4 w-4" />
          Restore from file
        </Button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={pick}
          aria-label="Choose a CompX backup file"
        />
      </div>

      {pending && (
        <div className="mt-4 space-y-3">
          <Notice icon={<IconAlert className="h-4 w-4" />}>
            This backup has {plural(pending.data.analyses.length, "report")}. This browser already
            has {plural(store.analyses.length, "report")}. Merge keeps both and drops duplicates;
            replace swaps everything here for the backup.
          </Notice>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => apply(pending.data, pending.skipped, "merge")}>
              Merge (recommended)
            </Button>
            <Button variant="danger" size="sm" onClick={() => apply(pending.data, pending.skipped, "replace")}>
              Replace everything
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPending(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {status && (
        <p
          role="status"
          className={`mt-4 flex items-start gap-2 text-xs leading-relaxed ${status.tone === "ok" ? "text-mint" : "text-amber"}`}
        >
          {status.tone === "ok" ? (
            <IconCheck className="mt-px h-3.5 w-3.5 shrink-0" />
          ) : (
            <IconAlert className="mt-px h-3.5 w-3.5 shrink-0" />
          )}
          {status.text}
        </p>
      )}
    </Card>
  );
}
