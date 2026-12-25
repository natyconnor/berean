import { type JSX, type ReactNode } from "react";
import { CheckCircle2, Info, X } from "lucide-react";

import {
  CONNECT_COPY,
  CONNECT_RECITE_LABEL,
  DONE_FOR_NOW_LABEL,
  NEXT_VERSE_PROMPT_COPY,
  PRACTICE_WHAT_YOU_KNOW_LABEL,
  SECTION_COMPLETE_COPY,
  SECTION_RECITE_LABEL,
  START_VERSE_PROMPT_COPY,
  WARMUP_SKIP_LABEL,
  type RopeStartOverride,
} from "@/components/memory/passage/passage-session-model";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function CarriedOverNotice({
  notice,
  onDismiss,
}: {
  notice: string;
  onDismiss: () => void;
}): JSX.Element {
  return (
    <div
      role="note"
      className="mx-auto mb-4 flex max-w-xl items-center gap-2 rounded-lg border bg-muted/40 py-1.5 pr-1.5 pl-3 text-sm text-muted-foreground"
    >
      <Info className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">{notice}</p>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="shrink-0"
        aria-label="Dismiss"
        onClick={onDismiss}
      >
        <X aria-hidden />
      </Button>
    </div>
  );
}

export function NextVersePanel({
  finishedTitle,
  nextTitle,
  onStart,
  onDone,
  busy = false,
}: {
  finishedTitle: string | null;
  nextTitle: string;
  onStart: () => void;
  onDone: () => void;
  busy?: boolean;
}): JSX.Element {
  return (
    <CheckpointCard
      title={finishedTitle ?? nextTitle}
      description={
        finishedTitle ? NEXT_VERSE_PROMPT_COPY : START_VERSE_PROMPT_COPY
      }
      success={Boolean(finishedTitle)}
    >
      <Button type="button" onClick={onStart} disabled={busy}>
        {busy ? "Starting…" : `Start ${nextTitle}`}
      </Button>
      <Button type="button" variant="outline" onClick={onDone} disabled={busy}>
        {DONE_FOR_NOW_LABEL}
      </Button>
    </CheckpointCard>
  );
}

export function DoneTodayPanel({
  finishedTitle,
  description,
  canPractice,
  onPractice,
  onDone,
}: {
  finishedTitle: string | null;
  description: string;
  canPractice: boolean;
  onPractice: () => void;
  onDone: () => void;
}): JSX.Element {
  return (
    <CheckpointCard
      title={finishedTitle ?? "That's enough for today"}
      description={description}
      success
    >
      {canPractice ? (
        <Button type="button" onClick={onPractice}>
          {PRACTICE_WHAT_YOU_KNOW_LABEL}
        </Button>
      ) : null}
      <Button
        type="button"
        variant={canPractice ? "outline" : "default"}
        onClick={onDone}
      >
        {DONE_FOR_NOW_LABEL}
      </Button>
    </CheckpointCard>
  );
}

export function SectionCompletePanel({
  onRecite,
  onSkip,
}: {
  onRecite: () => void;
  onSkip: () => void;
}): JSX.Element {
  return (
    <CheckpointCard
      title="Section complete"
      description={SECTION_COMPLETE_COPY}
    >
      <Button type="button" onClick={onRecite}>
        {SECTION_RECITE_LABEL}
      </Button>
      <Button type="button" variant="outline" onClick={onSkip}>
        Continue
      </Button>
    </CheckpointCard>
  );
}

export function ConnectPanel({
  title,
  onRecite,
  onSkip,
}: {
  title: string;
  onRecite: () => void;
  onSkip: () => void;
}): JSX.Element {
  return (
    <CheckpointCard title={title} description={CONNECT_COPY}>
      <Button type="button" onClick={onRecite}>
        {CONNECT_RECITE_LABEL}
      </Button>
      <Button type="button" variant="outline" onClick={onSkip}>
        Skip for now
      </Button>
    </CheckpointCard>
  );
}

/** Above an untried warm-up: start it further back, or skip it. */
export function WarmupControls({
  starts,
  start,
  onStart,
  onSkip,
}: {
  /** The earlier starts to offer. */
  starts: { section: boolean; beginning: boolean };
  start: RopeStartOverride;
  onStart: (start: RopeStartOverride) => void;
  onSkip: () => void;
}): JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {starts.section ? (
        <Button
          type="button"
          variant={start === "section" ? "default" : "outline"}
          size="sm"
          onClick={() => onStart("section")}
        >
          From the start of this section
        </Button>
      ) : null}
      {starts.beginning ? (
        <Button
          type="button"
          variant={start === "beginning" ? "default" : "outline"}
          size="sm"
          onClick={() => onStart("beginning")}
        >
          From the beginning of the passage
        </Button>
      ) : null}
      <Button type="button" variant="ghost" size="sm" onClick={onSkip}>
        {WARMUP_SKIP_LABEL}
      </Button>
    </div>
  );
}

function CheckpointCard({
  title,
  description,
  success = false,
  children,
}: {
  title: string;
  description: string;
  success?: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="flex min-h-[55vh] items-center justify-center">
      <Card className="mx-auto w-full max-w-xl overflow-hidden">
        <CardHeader className="gap-3 text-center">
          {success ? (
            <CheckCircle2
              className="mx-auto h-8 w-8 text-primary"
              aria-hidden
            />
          ) : null}
          <CardTitle className="text-3xl tracking-tight">{title}</CardTitle>
          <CardDescription className="text-sm">{description}</CardDescription>
        </CardHeader>
        <CardFooter className="flex flex-wrap items-center justify-center gap-2 border-t">
          {children}
        </CardFooter>
      </Card>
    </div>
  );
}
