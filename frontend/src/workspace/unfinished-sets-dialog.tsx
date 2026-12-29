import type { RefObject } from 'react';

import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { plural } from '../lib/format';

/** #755: asked before a workout with sets not marked done is sent, because only done sets count. */
export function UnfinishedSetsDialog({
  open,
  count,
  onCancel,
  onAnswer,
  returnFocusRef,
}: {
  open: boolean;
  count: number;
  onCancel: () => void;
  onAnswer: (answer: 'all-done' | 'as-is') => void;
  /** The Save button that asked. */
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{plural(count, 'set')} not marked done</DialogTitle>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onAnswer('as-is')}>
            Save as is
          </Button>
          <Button onClick={() => onAnswer('all-done')}>Mark all done and save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
