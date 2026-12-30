import Link from "next/link";
import { ButtonLink, Card, Pill } from "@/components/ui";
import { CourtHero } from "@/components/court-hero";
import { InstallCta } from "@/components/install-tip";
import {
  IconArrowRight,
  IconBolt,
  IconChat,
  IconCheck,
  IconPlay,
  IconSpark,
  IconTarget,
  IconUpload,
  IconVideo,
  Logo,
} from "@/components/icons";

const STEPS = [
  {
    Icon: IconUpload,
    title: "1. Upload any clip",
    body: "Phone footage from the fence, a coach's tripod, doubles from the back of the court — if you can watch it, CompX can read it. Nothing leaves your device except a handful of still frames.",
  },
  {
    Icon: IconVideo,
    title: "2. Frame-by-frame analysis",
    body: "Your strokes are scored on contact point, preparation, balance and recovery, with a written note on each one explaining what the footage actually shows.",
  },
  {
    Icon: IconChat,
    title: "3. Ask follow-up questions",
    body: "The coach chat knows your last report. Ask why a score is low, what to do about it, or how to practise it alone against a wall.",
  },
];

const AUDIENCE = [
  "First-time players who have never had a lesson",
  "Juniors working toward a first tournament",
  "Club players stuck on the same plateau for years",
  "Competitive players fine-tuning one specific stroke",
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh">
      {/* ------------------------------------------------------------- nav */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-ink/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <Link href="/" className="focus-ring">
            <Logo />
          </Link>
          <nav aria-label="Sections" className="hidden items-center gap-7 text-sm text-muted md:flex">
            <a href="#how" className="transition-colors hover:text-lime focus-ring">
              How it works
            </a>
            <a href="#who" className="transition-colors hover:text-lime focus-ring">
              Who it&rsquo;s for
            </a>
            <a href="#free" className="transition-colors hover:text-lime focus-ring">
              Pricing
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <ButtonLink href="/dashboard" variant="ghost" size="sm">
                Open app
              </ButtonLink>
            </div>
            <ButtonLink href="/upload" size="sm">
              Analyse a clip
            </ButtonLink>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------------------ hero */}
      <section className="mx-auto max-w-6xl px-5 pt-14 pb-16 sm:pt-20 lg:pb-24">
        <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_1fr]">
          <div className="animate-rise">
            <Pill tone="lime">
              <IconBolt className="h-3.5 w-3.5" />
              Free · no sign-up needed
            </Pill>

            <h1 className="mt-5 text-[34px] leading-[1.08] font-semibold tracking-tight text-text sm:text-5xl lg:text-[56px]">
              Your tennis strokes,
              <br />
              <span className="text-lime">read properly.</span>
            </h1>

            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-muted sm:text-base">
              Upload a clip of yourself hitting. CompX watches the footage frame by frame and tells
              you what you already do well and the one thing worth fixing next — in plain language,
              at your level, whether this is your first week or your fifteenth year.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/upload" size="lg">
                Upload footage free
                <IconArrowRight className="h-4 w-4" />
              </ButtonLink>
              <ButtonLink href="/dashboard" variant="secondary" size="lg">
                <IconPlay className="h-4 w-4" />
                See a sample report
              </ButtonLink>
            </div>

            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-faint">
              {["No account required", "Your video never leaves your device", "Any age, any level"].map(
                (item) => (
                  <li key={item} className="flex items-center gap-2">
                    <IconCheck className="h-3.5 w-3.5 shrink-0 text-mint" />
                    {item}
                  </li>
                ),
              )}
            </ul>

            <InstallCta className="mt-8 lg:hidden" />
          </div>

          <div className="animate-rise rounded-2xl border border-line bg-panel p-2.5 shadow-2xl lg:p-3">
            <CourtHero className="w-full rounded-xl" />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------- how it works */}
      <section id="how" className="border-y border-line bg-panel-2/40 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-5">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">
              How CompX reads your game
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted">
              Three steps, about a minute end to end. No sensors, no wearables, no special camera.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {STEPS.map(({ Icon, title, body }) => (
              <Card key={title} className="transition-colors duration-200 hover:border-lime/40">
                <span className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-lime/10 text-lime">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="text-base font-semibold text-text">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ who */}
      <section id="who" className="py-16 sm:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">
              Built for every level, not just the good ones
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted">
              Most coaching tools assume you already know the vocabulary. CompX calibrates to the
              level you tell it, so a beginner gets &ldquo;turn your shoulders before the ball
              bounces&rdquo;
              and a competitive player gets contact-point geometry.
            </p>
            <ul className="mt-6 space-y-3">
              {AUDIENCE.map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm text-muted">
                  <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-lime" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <Card className="flex flex-col justify-between gap-6">
            <div>
              <span className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-mint/10 text-mint">
                <IconTarget className="h-5 w-5" />
              </span>
              <h3 className="text-lg font-semibold text-text">What you get back</h3>
              <ul className="mt-4 space-y-3 text-sm text-muted">
                {[
                  "A 0–100 score for forehand, backhand, serve and footwork",
                  "One specific written note per stroke, tied to what the frames show",
                  "Two to four corrections, ordered by how much they'd help",
                  "Drills matched to those corrections, with times and rep counts",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-lime" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <ButtonLink href="/upload" variant="secondary" size="md" className="w-full">
              Try it on your own footage
              <IconArrowRight className="h-4 w-4" />
            </ButtonLink>
          </Card>
        </div>
      </section>

      {/* ----------------------------------------------------------- free */}
      <section id="free" className="border-t border-line py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-5">
          <div className="grid gap-5 md:grid-cols-2">
            <Card className="border-lime/30 bg-lime/[0.04]">
              <Pill tone="lime">Always free</Pill>
              <h3 className="mt-4 text-xl font-semibold text-text">Analyse without an account</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Upload, get your report, chat with the coach. No email, no card, no limits on how
                many clips you run. Reports live in your browser for the session.
              </p>
              <ButtonLink href="/upload" size="md" className="mt-6">
                Start now
                <IconArrowRight className="h-4 w-4" />
              </ButtonLink>
            </Card>

            <Card>
              <Pill tone="mint">
                <IconSpark className="h-3.5 w-3.5" />
                Also free
              </Pill>
              <h3 className="mt-4 text-xl font-semibold text-text">Sign up to keep your history</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                A local profile — just a name and your level — unlocks saved reports, your
                improvement trend over time, daily streaks and milestone badges. Stored in this
                browser, never sent anywhere.
              </p>
              <ButtonLink href="/dashboard#profile" variant="secondary" size="md" className="mt-6">
                Create a local profile
                <IconArrowRight className="h-4 w-4" />
              </ButtonLink>
            </Card>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- footer */}
      <footer className="border-t border-line py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 sm:flex-row sm:items-center">
          <Logo />
          <p className="max-w-md text-xs leading-relaxed text-faint">
            CompX gives technique feedback, not medical advice. If something hurts, stop and see a
            physio.
          </p>
        </div>
      </footer>
    </div>
  );
}
