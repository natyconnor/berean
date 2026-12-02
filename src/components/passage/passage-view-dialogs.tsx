import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface PassageViewDialogsProps {
  open: boolean;
  title: string;
  confirmLabel: string;
  onKeepEditing: () => void;
  onConfirm: () => void;
  /**
   * Keeps clicks in the dialog from counting as a click away from an open
   * note. Set when it is shown from outside the passage view, so
   * Keep editing leaves the reader exactly as it was.
   */
  dismissExempt?: boolean;
}

export function PassageViewDialogs({
  open,
  title,
  confirmLabel,
  onKeepEditing,
  onConfirm,
  dismissExempt = false,
}: PassageViewDialogsProps) {
  const exempt: Record<string, string> = dismissExempt
    ? { "data-passage-dismiss-exempt": "" }
    : {};
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onKeepEditing();
      }}
    >
      <DialogContent
        className="sm:max-w-md"
        aria-describedby={undefined}
        {...exempt}
        overlayProps={exempt}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          event.nativeEvent.stopPropagation();
          onKeepEditing();
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onKeepEditing}>
            Keep editing
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
