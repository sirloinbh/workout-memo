import { useEffect } from 'react';

import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';

/** #754: shown on every page while an open workout is parked; Resume brings its editor back. */
export function ResumeBar({
  title,
  saving,
  failed,
  onResume,
}: {
  title: string | undefined;
  saving: boolean;
  failed: boolean;
  onResume: () => void;
}) {
  // The editor may have been scrolled far down; the page starts at its top, where this bar is.
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, []);
  return (
    <Card
      role="region"
      aria-label="Workout in progress"
      className="mb-6 flex-row items-center justify-between gap-3 p-4 shadow-none"
    >
      <div className="min-w-0">
        <p className="text-body-sm font-semibold">Workout in progress</p>
        <p role="status" className="truncate text-meta text-muted-foreground">
          {saving ? 'Saving…' : failed ? 'Save failed' : title}
        </p>
      </div>
      <Button className="shrink-0" onClick={onResume}>
        Resume
      </Button>
    </Card>
  );
}
