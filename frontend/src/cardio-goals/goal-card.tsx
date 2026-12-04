import { useEffect, useState } from 'react';

import { formatDuration } from '../cardio/format';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardDescription, CardTitle } from '../components/ui/card';
import {
  amount,
  distanceOf,
  type GoalShape,
  goalTitle,
  percentOf,
  request,
  type StoredGoal,
  targetOf,
  typeLabels,
} from './model';

export function GoalCard({
  goal,
  today,
  saving,
  remove,
  suggest,
}: {
  goal: StoredGoal;
  today: string;
  saving: boolean;
  remove: (goal: StoredGoal, button: HTMLButtonElement) => void;
  suggest: (next: GoalShape) => void;
}) {
  const title = goalTitle(goal);
  // #251 (N3): only an achieved goal offers the next one; the server computes it.
  const [next, setNext] = useState<GoalShape | null>(null);
  useEffect(() => {
    if (!goal.achieved) return;
    let active = true;
    request<{ suggestion: GoalShape | null }>(`/${goal.id}/suggestion`)
      .then((data) => {
        if (active) setNext(data.suggestion);
      })
      // Without a suggestion the card simply shows none.
      .catch(() => undefined);
    return () => {
      active = false;
    };
    // `today` too: a page left open past midnight asks again, so the start date is today's.
  }, [goal.id, goal.achieved, today]);
  const upcoming = today < goal.start_date;
  const ended = today > goal.deadline;
  const p = goal.progress;
  // Period goals are "achieved" only for the current period, so an ended one reads Period ended.
  const badge = goal.achieved
    ? { variant: 'success' as const, text: 'Achieved' }
    : ended
      ? { variant: 'warning' as const, text: 'Period ended' }
      : upcoming
        ? { variant: 'outline' as const, text: 'Not started' }
        : { variant: 'outline' as const, text: 'In progress' };
  const unit = goal.period === 'week' ? 'week' : 'month';
  return (
    <Card
      data-slot="cardio-goal"
      className="items-start gap-0 px-6 py-6 shadow-none md:px-7 md:py-7"
    >
      <Badge variant={badge.variant} className="mb-5">
        {badge.text}
      </Badge>
      <CardTitle asHeading="h3" className="text-body font-semibold [overflow-wrap:anywhere]">
        {title}
      </CardTitle>
      <CardDescription className="mt-1 text-caption">{typeLabels[goal.goal_type]}</CardDescription>
      {p.kind === 'period' ? (
        <>
          {p.current && (
            <>
              <p className="mt-5 text-body-sm">
                This {unit} {amount(goal, p.current.value)}{' '}
                <span className="text-muted-foreground">/ {amount(goal, targetOf(goal))}</span>
              </p>
              <div
                role="progressbar"
                aria-label={`${title} progress this ${unit}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(percentOf(p.current.value, targetOf(goal)))}
                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{
                    width: `${percentOf(p.current.value, targetOf(goal))}%`,
                  }}
                />
              </div>
            </>
          )}
          <p className="mt-3 text-body-sm text-muted-foreground">
            {unit === 'week' ? 'Weeks' : 'Months'} achieved {p.periods_achieved} /{' '}
            {p.periods.length} total
          </p>
        </>
      ) : (
        <p className="mt-5 text-body-sm">
          {goal.goal_type === 'record_time'
            ? p.best === null
              ? `No records of ${distanceOf(goal, goal.target_distance_km!)} or more yet.`
              : `Fastest record ${formatDuration(p.best)}`
            : p.best === null
              ? 'No records with a distance yet.'
              : `Longest distance ${distanceOf(goal, p.best)}`}
        </p>
      )}
      <p className="mt-3 text-body-sm text-muted-foreground">
        {goal.start_date} — {goal.deadline}
      </p>
      {goal.achieved && next && (
        <Button
          variant="outline"
          size="sm"
          className="mt-4 h-auto min-h-8 text-left [overflow-wrap:anywhere] whitespace-normal"
          onClick={() => suggest(next)}
        >
          Next goal: {goalTitle(next)}
        </Button>
      )}
      <Button
        variant="link"
        size="sm"
        className="mt-3 px-0"
        aria-label={`Delete ${title} goal`}
        disabled={saving}
        onClick={(e) => remove(goal, e.currentTarget)}
      >
        Delete goal
      </Button>
    </Card>
  );
}
