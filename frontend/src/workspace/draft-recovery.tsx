import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { type useWorkoutDraft } from './use-workout-draft';

// #576: the card that offers a local draft left by an earlier visit: restore it or discard it.
export function DraftRecovery({ draft }: { draft: ReturnType<typeof useWorkoutDraft> }) {
  const { recovery, updateEditor, setRecovery, persist, setSaveState } = draft;
  if (!recovery) return null;
  return (
    <Card
      role="region"
      aria-label="Local draft"
      className="mb-6 gap-3 p-4 shadow-none md:flex-row md:items-center md:justify-between md:p-5"
    >
      <p className="text-body-sm text-muted-foreground">
        This browser has a local draft. It is kept separately from server records. Restore or
        discard it before entering another record.
      </p>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            updateEditor(recovery.editor);
            setRecovery(null);
            setSaveState('Local draft · Before server save');
          }}
        >
          Restore draft
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            persist(null);
            setRecovery(null);
            setSaveState('Draft discarded');
          }}
        >
          Discard draft
        </Button>
      </div>
    </Card>
  );
}
