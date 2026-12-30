"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/error-screen";
import { Button, ButtonLink } from "@/components/ui";

/**
 * Crash screen inside the app shell, so the sidebar stays usable and the
 * player can move to another screen instead of facing a blank page.
 */
export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ErrorScreen
      code="Something broke"
      title="This screen hit an error"
      body={
        <>
          Your reports are safe — they&apos;re stored in this browser and nothing was deleted. Try again,
          or open another screen from the menu.
        </>
      }
      actions={
        <>
          <Button size="md" onClick={() => retry()}>
            Try again
          </Button>
          <ButtonLink href="/dashboard" variant="secondary" size="md">
            Go to dashboard
          </ButtonLink>
        </>
      }
      footnote={
        <>
          Keeps happening? Download a backup from the dashboard to keep your history safe.
          {error.digest ? ` Error reference: ${error.digest}` : ""}
        </>
      }
    />
  );
}
