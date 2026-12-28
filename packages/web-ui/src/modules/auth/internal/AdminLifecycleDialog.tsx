import { Button, Modal, Spinner } from "@heroui/react";
import type { ReactNode } from "react";

interface AdminLifecycleDialogProps {
  action: "Close" | "Purge";
  subject: ReactNode;
  children: ReactNode;
  isOpen: boolean;
  isPending: boolean;
  showSpinner?: boolean;
  onDismiss: () => void;
  onConfirm: () => void;
}

export function AdminLifecycleDialog({
  action,
  subject,
  children,
  isOpen,
  isPending,
  showSpinner,
  onDismiss,
  onConfirm,
}: AdminLifecycleDialogProps) {
  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
    >
      <Modal.Backdrop>
        <Modal.Container>
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Heading className="text-lg font-semibold">
                {action} {subject}?
              </Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <p className="text-sm text-muted-foreground">{children}</p>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="outline" onPress={onDismiss}>
                Cancel
              </Button>
              <Button variant="danger" onPress={onConfirm} isDisabled={isPending}>
                {showSpinner && isPending ? <Spinner className="mr-2 h-4 w-4" /> : null}
                {action}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
