import { useEffect, useState } from 'react';

import { formatDuration } from '../cardio/format';
import { BulletChart } from '../components/chart/goal-chart';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardDescription, CardTitle } from '../components/ui/card';
import { extendedDeadline } from '../workspace/model';
import {
  amount,
  distanceOf,
  type GoalShape,
  goalTitle,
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
  edit,
}: {
  goal: StoredGoal;
  today: string;
  saving: boolean;
  remove: (goal: StoredGoal, button: HTMLButtonElement) => void;
  suggest: (next: GoalShape) => void;
  /** Opens the form with the values of `goal` (#757). */
  edit: (goal: StoredGoal) => void;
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
          {/* #586: a bullet chart (role="meter") shows this period against the target tick. */}
          {p.current && (
            <BulletChart
              className="mt-5 w-full"
              label={`This ${unit}`}
              value={p.current.value}
              {...(targetOf(goal) > 0 ? { target: targetOf(goal), max: targetOf(goal) } : {})}
              valueText={`${amount(goal, p.current.value)} / ${amount(goal, targetOf(goal))}`}
              tone={goal.achieved ? 'success' : 'primary'}
            />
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
      <div className="mt-3 flex flex-wrap gap-x-5">
        {ended && !goal.achieved && (
          <Button
            variant="link"
            size="sm"
            className="px-0"
            aria-label={`Extend ${title} goal`}
            disabled={saving}
            onClick={() => edit({ ...goal, deadline: extendedDeadline(today) })}
          >
            Extend
          </Button>
        )}
        <Button
          variant="link"
          size="sm"
          className="px-0"
          aria-label={`Edit ${title} goal`}
          disabled={saving}
          onClick={() => edit(goal)}
        >
          Edit
        </Button>
        <Button
          variant="link"
          size="sm"
          className="px-0"
          aria-label={`Delete ${title} goal`}
          disabled={saving}
          onClick={(e) => remove(goal, e.currentTarget)}
        >
          Delete goal
        </Button>
      </div>
    </Card>
  );
}
