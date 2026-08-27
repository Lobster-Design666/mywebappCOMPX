"use client";

import { useState } from "react";
import { Button, Card, Notice, SectionTitle } from "./ui";
import { IconAlert, IconCheck, IconSpark, IconTrash, IconUser } from "./icons";
import { useStore } from "@/lib/storage";
import { LEVELS } from "@/lib/types";

export function ProfileCard() {
  const { store, saveProfile, reset } = useStore();
  const profile = store.profile;

  // `edits` is null until the user actually types, so the fields show the saved
  // profile as soon as it loads without an effect syncing store -> state.
  const [edits, setEdits] = useState<{ name: string; level: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const name = edits?.name ?? profile?.name ?? "";
  const level = edits?.level ?? profile?.level ?? LEVELS[2];
  const setName = (value: string) => setEdits({ name: value, level });
  const setLevel = (value: string) => setEdits({ name, level: value });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    saveProfile({
      name: trimmed.slice(0, 40),
      level,
      createdAt: profile?.createdAt ?? new Date().toISOString(),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2600);
  }

  return (
    <Card id="profile" className="scroll-mt-24">
      <SectionTitle
        title={profile ? "Your player profile" : "Save your progress"}
        hint={
          profile
            ? "Stored in this browser only. Changing your level re-calibrates future reports."
            : "Optional and free. Creates a local profile so streaks and history stick around."
        }
      />

      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="player-name" className="mb-1.5 block text-xs font-medium text-muted">
            Name
          </label>
          <input
            id="player-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="What should the coach call you?"
            className="h-11 w-full rounded-xl border border-line bg-panel-2 px-3.5 text-sm text-text transition-colors placeholder:text-faint focus:border-lime focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="player-level" className="mb-1.5 block text-xs font-medium text-muted">
            Playing level
          </label>
          <select
            id="player-level"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="h-11 w-full rounded-xl border border-line bg-panel-2 px-3.5 text-sm text-text transition-colors focus:border-lime focus:outline-none"
          >
            {LEVELS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-faint">
            Scores are graded against this level — a beginner and a tournament player hitting the
            same ball do not get the same number.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="md" disabled={!name.trim()}>
            {profile ? <IconCheck className="h-4 w-4" /> : <IconUser className="h-4 w-4" />}
            {profile ? "Save changes" : "Create profile"}
          </Button>
          {saved && (
            <span className="flex items-center gap-1.5 text-xs font-medium text-mint">
              <IconCheck className="h-3.5 w-3.5" />
              Saved
            </span>
          )}
        </div>
      </form>

      {profile && (
        <div className="mt-6 border-t border-line pt-5">
          {confirmReset ? (
            <div className="space-y-3">
              <Notice tone="warn" icon={<IconAlert className="h-4 w-4" />}>
                This permanently deletes your profile, every saved report and your streak history
                from this browser. It cannot be undone.
              </Notice>
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    reset();
                    setConfirmReset(false);
                    setEdits(null);
                  }}
                >
                  <IconTrash className="h-4 w-4" />
                  Yes, delete everything
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-xs text-faint">
                <IconSpark className="h-3.5 w-3.5 text-lime" />
                Member since {new Date(profile.createdAt).toLocaleDateString()}
              </p>
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
                Delete all my data
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
