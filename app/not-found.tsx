import type { Metadata } from "next";
import { ErrorScreen } from "@/components/error-screen";
import { ButtonLink } from "@/components/ui";

export const metadata: Metadata = { title: "Page not found" };

/** Shown for any URL the app doesn't have, e.g. an old or mistyped link. */
export default function NotFound() {
  return (
    <ErrorScreen
      code="404"
      title="That page isn't on the court"
      body="The link may be old or mistyped. Your reports are still saved in this browser."
      actions={
        <>
          <ButtonLink href="/dashboard" size="md">
            Go to dashboard
          </ButtonLink>
          <ButtonLink href="/upload" variant="secondary" size="md">
            Analyse a clip
          </ButtonLink>
          <ButtonLink href="/" variant="ghost" size="md">
            Home page
          </ButtonLink>
        </>
      }
    />
  );
}
