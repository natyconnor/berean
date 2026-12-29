import {
  heroBackgroundLayerStyle,
  heroGradientOverlayLayerStyle,
} from "@/lib/hero-backdrop";

/** The hero image under its dark gradient, filling the positioned parent. */
export function HeroBackdrop({ translate }: { translate?: string }) {
  return (
    <>
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={heroBackgroundLayerStyle({ translate })}
      />
      <div
        className="absolute inset-0 bg-linear-to-b from-black/60 via-black/50 to-black/90"
        style={heroGradientOverlayLayerStyle({ translate })}
      />
    </>
  );
}
