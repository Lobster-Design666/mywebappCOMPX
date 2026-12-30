"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/error-screen";
import { Button, ButtonLink } from "@/components/ui";

/** Crash screen for pages outside the app shell (the landing page). */
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ErrorScreen
      code="Something broke"
      title="This page hit an error"
      body="It's not you. Try again, and if it keeps happening, head into the app."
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
      footnote={error.digest ? `Error reference: ${error.digest}` : undefined}
    />
  );
}
