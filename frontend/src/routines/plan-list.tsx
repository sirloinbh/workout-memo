import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Spinner } from '../components/ui/spinner';
import { formatDate } from '../lib/format';
import { type Plan } from './model';

// #753: a plan that a later one replaced carries no badge.
const statusBadge = {
  active: { variant: 'default', text: 'Active' },
  upcoming: { variant: 'secondary', text: 'Upcoming' },
  ended: { variant: 'outline', text: 'Ended' },
} as const;
function StatusBadge({ status }: { status: Plan['status'] }) {
  if (!status || status === 'replaced') return null;
  const { variant, text } = statusBadge[status];
  return <Badge variant={variant}>{text}</Badge>;
}

export function PlanList({
  plans,
  disabled,
  opening,
  onOpen,
}: {
  plans: Plan[];
  disabled: boolean;
  opening: number | null;
  onOpen: (plan: Plan, button: HTMLButtonElement) => void;
}) {
  return (
    <ul data-slot="plan-list" className="mt-3 divide-y rounded-lg border">
      {plans.map((p) => (
        <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2">
          <div className="min-w-0 text-body-sm">
            <span className="mr-2 [overflow-wrap:anywhere]">{p.name}</span>
            <StatusBadge status={p.status} />
            <p className="text-meta text-muted-foreground">
              Start {formatDate(p.start_date)}
              {p.ended_on && ` · Ended ${formatDate(p.ended_on)}`}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-busy={opening === p.id || undefined}
            onClick={(e) => onOpen(p, e.currentTarget)}
          >
            {opening === p.id && <Spinner size="sm" aria-hidden />}
            View plan
          </Button>
        </li>
      ))}
    </ul>
  );
}
