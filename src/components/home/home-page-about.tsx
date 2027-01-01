import type { CSSProperties, ReactNode } from "react";
import linksScreenshot from "./screenshots/links.webp";
import linksPhoneScreenshot from "./screenshots/links-phone.webp";
import memoryScreenshot from "./screenshots/memory.webp";
import notesScreenshot from "./screenshots/notes.webp";
import notesPhoneScreenshot from "./screenshots/notes-phone.webp";
import { cn } from "@/lib/utils";
import { DEFAULT_ESV_COPYRIGHT } from "../../../shared/esv-copyright";
import {
  HOME_PAGE_CLOSING,
  HOME_PAGE_FEATURES,
  HOME_PAGE_INTRO,
  type HomePageFeatureId,
} from "../../../shared/home-page-copy";

interface ScreenshotImage {
  src: string;
  width: number;
  height: number;
}

interface Screenshot extends ScreenshotImage {
  alt: string;
  /** A closer crop for narrow screens, where the full one is too small to read. */
  phone?: ScreenshotImage;
}

/** Sizes are the files' own, so the page keeps its place while they load. */
const SCREENSHOTS: Record<HomePageFeatureId, Screenshot> = {
  notes: {
    src: notesScreenshot,
    width: 2200,
    height: 1250,
    alt: "Psalm 1 in Berean, with notes beside verses 1, 2 and 3",
    phone: { src: notesPhoneScreenshot, width: 1720, height: 1180 },
  },
  links: {
    src: linksScreenshot,
    width: 1902,
    height: 790,
    alt: "A note on John 1:1 linked to Genesis 1:1, with that verse showing above it",
    phone: { src: linksPhoneScreenshot, width: 942, height: 510 },
  },
  memory: {
    src: memoryScreenshot,
    width: 1338,
    height: 1512,
    alt: "Learning Psalm 119:11 by typing it with some words cut to their first letters",
  },
};

const TEXT_STYLE: CSSProperties = {
  fontFamily: "'Cormorant Garamond', serif",
  fontWeight: 400,
};

const TITLE_CLASS =
  "text-3xl leading-tight text-balance text-white/95 sm:text-4xl";
const BODY_CLASS =
  "mt-5 text-lg leading-relaxed text-pretty text-white/70 sm:text-xl sm:leading-relaxed";

function Divider() {
  return (
    <div className="flex items-center justify-center gap-4" aria-hidden>
      <div className="h-px w-16 bg-white/20" />
      <div className="h-1.5 w-1.5 rotate-45 bg-white/30" />
      <div className="h-px w-16 bg-white/20" />
    </div>
  );
}

function FeatureScreenshot({ screenshot }: { screenshot: Screenshot }) {
  const { phone } = screenshot;
  return (
    <picture>
      {phone ? (
        <source
          media="(max-width: 639.98px)"
          srcSet={phone.src}
          width={phone.width}
          height={phone.height}
        />
      ) : null}
      <img
        src={screenshot.src}
        width={screenshot.width}
        height={screenshot.height}
        alt={screenshot.alt}
        loading="lazy"
        decoding="async"
        className="h-auto w-full rounded-xl border border-white/10 shadow-[0_24px_80px_-24px_rgba(214,150,70,0.28)]"
      />
    </picture>
  );
}

/**
 * What Berean is, below the home page's opening screen. `action` is the
 * button that goes into the app: Sign in with Google, or Enter Berean.
 */
export function HomePageAbout({ action }: { action: ReactNode }) {
  return (
    <div className="relative z-10 overflow-hidden bg-[#0b0805] px-6 pt-24 pb-10 sm:pt-32">
      <section className="mx-auto max-w-2xl text-center">
        <h2 className={TITLE_CLASS} style={TEXT_STYLE}>
          {HOME_PAGE_INTRO.title}
        </h2>
        <p className={BODY_CLASS} style={TEXT_STYLE}>
          {HOME_PAGE_INTRO.body}
        </p>
      </section>

      <div className="mx-auto mt-24 flex max-w-6xl flex-col gap-24 sm:mt-32 sm:gap-32">
        {HOME_PAGE_FEATURES.map((feature, index) => (
          <section
            key={feature.id}
            className="grid items-center gap-10 lg:grid-cols-12 lg:gap-16"
          >
            <div
              className={cn(
                "mx-auto max-w-2xl text-center lg:col-span-5 lg:mx-0 lg:text-left",
                index % 2 === 1 && "lg:order-last",
              )}
            >
              <h2 className={TITLE_CLASS} style={TEXT_STYLE}>
                {feature.title}
              </h2>
              <p className={BODY_CLASS} style={TEXT_STYLE}>
                {feature.body}
              </p>
            </div>
            <div
              className={cn(
                "lg:col-span-7",
                // Tall and narrow: full width would fill the whole screen.
                feature.id === "memory" && "mx-auto w-full max-w-md",
              )}
            >
              <FeatureScreenshot screenshot={SCREENSHOTS[feature.id]} />
            </div>
          </section>
        ))}
      </div>

      <section className="mx-auto mt-28 max-w-2xl text-center sm:mt-36">
        <Divider />
        <h2 className={cn(TITLE_CLASS, "mt-16")} style={TEXT_STYLE}>
          {HOME_PAGE_CLOSING.title}
        </h2>
        <p className={BODY_CLASS} style={TEXT_STYLE}>
          {HOME_PAGE_CLOSING.body}{" "}
          <a
            href={HOME_PAGE_CLOSING.linkHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-white/85 underline decoration-white/35 underline-offset-4 transition-colors hover:text-white hover:decoration-white/70"
          >
            {HOME_PAGE_CLOSING.linkText}
          </a>
          .
        </p>
        <div className="mx-auto mt-10 w-full max-w-xs">{action}</div>
      </section>

      <footer className="mx-auto mt-28 max-w-2xl text-center text-xs leading-relaxed text-white/45">
        {DEFAULT_ESV_COPYRIGHT}
      </footer>
    </div>
  );
}
