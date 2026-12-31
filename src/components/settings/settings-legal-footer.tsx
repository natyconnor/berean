import { Link } from "@tanstack/react-router";

export function SettingsLegalFooter() {
  return (
    <section className="rounded-lg border border-border/60 bg-muted/30 px-4 py-3 text-center text-sm text-muted-foreground">
      <Link
        to="/privacy"
        className="underline underline-offset-4 hover:text-foreground"
      >
        Privacy Policy
      </Link>
      <span className="mx-2">·</span>
      <Link
        to="/terms"
        className="underline underline-offset-4 hover:text-foreground"
      >
        Terms of Service
      </Link>
      <span className="mx-2">·</span>
      <Link
        to="/license"
        className="underline underline-offset-4 hover:text-foreground"
      >
        License
      </Link>
    </section>
  );
}
