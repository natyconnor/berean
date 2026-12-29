import { vi } from "vitest";

/** No `retargetNewDraft` or `retargetEditNote`; tests add the one they need. */
export function fakeVerseRowActions() {
  return {
    handleAddNote: vi.fn(),
    handleVerseMouseDown: vi.fn(),
    handleMouseEnter: vi.fn(),
    handleSingleBubbleMouseEnter: vi.fn(),
    handleSingleBubbleMouseLeave: vi.fn(),
    handlePassageBubbleMouseEnter: vi.fn(),
    handlePassageBubbleMouseLeave: vi.fn(),
    openVerseNotes: vi.fn(),
    closeVerseNotes: vi.fn(),
    openPassageNotes: vi.fn(),
    closePassageNotes: vi.fn(),
    startEditingNote: vi.fn(),
    handleDelete: vi.fn().mockResolvedValue(undefined),
    handleSaveEdit: vi.fn().mockResolvedValue(undefined),
    handleSaveNew: vi.fn().mockResolvedValue(undefined),
    cancelEditor: vi.fn(),
    notifyEditorDirty: vi.fn(),
    handleEditorFocus: vi.fn(),
    startCreatingPassageNote: vi.fn(),
    handleNoteDeleteCleanup: vi.fn(),
    handleCreateHighlight: vi.fn(),
    handleDeleteHighlight: vi.fn(),
    handleRecolorHighlight: vi.fn(),
    handleSavedPassageHoverEnter: vi.fn(),
    handleSavedPassageHoverLeave: vi.fn(),
    handleToggleSaved: vi.fn(),
  };
}
