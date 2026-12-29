import { useRef, useState } from "react";

import { MAX_PACK_NAME_LENGTH } from "@/lib/memorize-status";

/** The pack's title as a text field, while it is being renamed. */
export function RenameField({
  initial,
  onFinish,
}: {
  initial: string;
  /** The new name, or `null` to cancel. */
  onFinish: (name: string | null) => void;
}) {
  const [value, setValue] = useState(initial);
  // An earlier rename can land while this is open and change `initial`.
  const [opened] = useState(initial);
  const finished = useRef(false);
  const finish = (name: string | null) => {
    if (finished.current) return;
    finished.current = true;
    // Untouched isn't a rename, whatever the pack is called by now.
    onFinish(name === opened ? null : name);
  };

  return (
    <input
      autoFocus
      data-keep-drawer-on-escape=""
      aria-label="Name"
      value={value}
      maxLength={MAX_PACK_NAME_LENGTH}
      size={Math.max(value.length + 2, 12)}
      onChange={(event) => setValue(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          finish(value);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(null);
        }
      }}
      onBlur={() => finish(value)}
      className="max-w-full rounded-md border border-input bg-background px-1.5 text-base font-semibold tracking-tight outline-none focus:border-ring sm:text-[length:inherit]"
    />
  );
}
