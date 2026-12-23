import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  LAB_FLAGS,
  hideLabs,
  isFeatureBuiltIn,
  setLabFlag,
  useAnyLabOn,
  useFeatureFlag,
  useLabsVisible,
  type LabFlag,
} from "@/lib/feature-flags";

function LabRow({ lab }: { lab: LabFlag }) {
  const on = useFeatureFlag(lab.flag);
  const builtIn = isFeatureBuiltIn(lab.flag);
  const id = `lab-${lab.flag}`;
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1">
        <label htmlFor={id} className="text-sm font-medium">
          {lab.name}
        </label>
        <p className="text-xs text-muted-foreground">
          {lab.description}
          {builtIn ? " On for this build." : ""}
        </p>
      </div>
      <Switch
        id={id}
        checked={on}
        disabled={builtIn}
        onCheckedChange={(next) => setLabFlag(lab.flag, next)}
      />
    </div>
  );
}

/**
 * Early features someone can switch on for this browser. Hidden until the
 * app is opened with `?labs=1`.
 */
export function LabsSection() {
  const visible = useLabsVisible();
  const anyOn = useAnyLabOn();
  if (LAB_FLAGS.length === 0 || !visible) return null;
  return (
    <section
      className="rounded-lg border bg-card p-5 space-y-4"
      data-testid="labs-section"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Labs</h2>
          <p className="text-sm text-muted-foreground">
            Features that aren’t finished yet. They may change or go away. These
            settings only apply in this browser.
          </p>
        </div>
        {anyOn ? null : (
          <Button size="sm" variant="ghost" onClick={hideLabs}>
            Hide Labs
          </Button>
        )}
      </div>
      <div className="space-y-4">
        {LAB_FLAGS.map((lab) => (
          <LabRow key={lab.flag} lab={lab} />
        ))}
      </div>
    </section>
  );
}
