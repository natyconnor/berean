import type { NoteBody } from "@/lib/note-inline-content";

/**
 * A plain text box in place of the note editor's rich one. In the test file:
 *
 *   vi.mock("@/components/notes/editor/inline-verse-editor", () =>
 *     import("@/test/inline-verse-editor-mock"));
 */
export function InlineVerseEditor({
  onChange,
}: {
  onChange: (body: NoteBody) => void;
}) {
  return (
    <textarea
      aria-label="Note"
      onChange={(event) =>
        onChange({
          version: 1,
          segments: [{ type: "text", text: event.target.value }],
        })
      }
    />
  );
}
