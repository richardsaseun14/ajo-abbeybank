import type { ReactNode } from "react";
import { Alert } from "./ui/alert";
import { Button } from "./ui/button";
import { Dialog, DialogContent } from "./ui/dialog";

/**
 * One confirmation for every action that cannot be undone. The title asks,
 * the body says what changes, and the button repeats the verb.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirmLabel,
  cancelLabel = "Cancel",
  pendingLabel,
  danger = false,
  pending,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  pendingLabel: string;
  danger?: boolean;
  pending: boolean;
  error?: string;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        <div className="text-sm text-muted-foreground">{children}</div>
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2.5">
          <Button
            variant={danger ? "danger" : "primary"}
            size="lg"
            loading={pending}
            loadingText={pendingLabel}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
          <Button variant="secondary" size="lg" onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
