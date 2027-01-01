import { X } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-media-query";

export interface ScreenshotImage {
  src: string;
  width: number;
  height: number;
}

export interface Screenshot extends ScreenshotImage {
  alt: string;
  /** A closer crop for narrow screens, where the full one is too small to read. */
  phone?: ScreenshotImage;
}

function PageImage({ screenshot }: { screenshot: Screenshot }) {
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
 * A screenshot on the home page. Clicking it opens it as large as the window
 * allows; on phones it already fills the width, so it is only a picture.
 */
export function FeatureScreenshot({ screenshot }: { screenshot: Screenshot }) {
  const isMobile = useIsMobile();
  if (isMobile) return <PageImage screenshot={screenshot} />;

  const { src, width, height, alt } = screenshot;
  return (
    <Dialog>
      <DialogTrigger
        aria-label={`Enlarge screenshot: ${alt}`}
        className="block w-full cursor-zoom-in rounded-xl transition-transform duration-500 ease-out outline-none focus-visible:ring-2 focus-visible:ring-white/50 motion-safe:hover:scale-[1.01]"
      >
        <PageImage screenshot={screenshot} />
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        overlayClassName="bg-black/85"
        className="w-max max-w-none gap-0 border-0 bg-transparent p-0 shadow-none sm:max-w-none"
      >
        <DialogTitle className="sr-only">{alt}</DialogTitle>
        {/* As wide as the window or as tall as it, whichever comes first.
            Clicking the picture again closes it, as do the button and Escape. */}
        <DialogClose
          tabIndex={-1}
          aria-hidden
          className="cursor-zoom-out outline-none"
        >
          <img
            src={src}
            width={width}
            height={height}
            alt=""
            className="h-auto max-w-none rounded-xl border border-white/10"
            style={{
              width: `min(94vw, calc(88vh * ${width / height}), ${width}px)`,
            }}
          />
        </DialogClose>
        <DialogClose
          aria-label="Close"
          className="absolute right-0 bottom-full mb-1 rounded-full p-2 text-white/70 transition-colors outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-white/50"
        >
          <X className="h-5 w-5" aria-hidden />
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
