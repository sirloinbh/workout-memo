import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';

// #669: the card that offers a routine draft left by an earlier visit (Back, a reload, a closed tab):
// restore it or discard it. Like the workout editor's local draft (#576).
export function RoutineDraftRecovery({
  savedAt,
  onRestore,
  onDiscard,
}: {
  savedAt: number;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  return (
    <Card
      role="region"
      aria-label="Routine draft"
      className="mt-5 gap-3 p-4 shadow-none md:flex-row md:items-center md:justify-between md:p-5"
    >
      <p className="text-body-sm text-muted-foreground">
        This browser kept a routine draft you had not saved (last changed{' '}
        {new Date(savedAt).toLocaleString()}). Restore it to continue, or discard it.
      </p>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button variant="secondary" onClick={onRestore}>
          Restore draft
        </Button>
        <Button variant="ghost" onClick={onDiscard}>
          Discard draft
        </Button>
      </div>
    </Card>
  );
}
