import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SaveErrorLine } from "./save-error-line";

interface DeleteStudySessionDialogProps {
  /** When non-null, the dialog is open and targets this session. */
  candidate: { id: string; title: string } | null;
  busy: boolean;
  /** Why the last try failed. */
  error: string | null;
  onOpenChange: (open: boolean) => void;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export function DeleteStudySessionDialog({
  candidate,
  busy,
  error,
  onOpenChange,
  onCancel,
  onConfirm,
}: DeleteStudySessionDialogProps) {
  return (
    <Dialog open={candidate !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete study session?</DialogTitle>
          <DialogDescription>
            {candidate
              ? `"${candidate.title}" will be removed from your study sessions. Your hearted verses and notes are not affected. This can't be undone.`
              : "This can't be undone."}
          </DialogDescription>
        </DialogHeader>
        <SaveErrorLine error={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => void onConfirm()}
            disabled={candidate === null || busy}
          >
            Delete session
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
