import type React from 'react';

import type { CardioSession } from '../cardio/api';
import { Card, CardAction, CardHeader, CardTitle } from '../components/ui/card';
import { ActivityCalendar } from './activity-calendar';
import { GoalProgress } from './goal-progress';
import { cleanDate, type Goal, type Page, today } from './model';
import { StatsGrid } from './stats-grid';
import { VolumeChart } from './volume-chart';
import { type RecordsProps, WorkoutRecords } from './workout-records';

/** The dashboard: period totals, the volume chart and the records of the period. */
export function DashboardPage({
  periodControls,
  goals,
  cardioSessions,
  recordsProps,
  from,
  to,
  custom,
  setPage,
}: {
  periodControls: React.ReactNode;
  goals: Goal[];
  cardioSessions: CardioSession[];
  recordsProps: RecordsProps;
  from: string;
  to: string;
  custom: boolean;
  setPage: (page: Page) => void;
}) {
  const { workouts } = recordsProps;
  // #644: goals still open (not achieved, period not over), the nearest deadline first, at most three.
  const open = goals.filter((g) => !g.achieved && cleanDate(g.deadline) >= today()).slice(0, 3);
  return (
    <>
      {periodControls}
      <StatsGrid
        workouts={workouts}
        goals={goals}
        cardioSessions={cardioSessions}
        from={from}
        to={to}
        custom={custom}
      />
      <div className="mb-6">
        <Card className="gap-0 py-0 shadow-none">
          <CardHeader className="px-4 pt-5 md:px-6 md:pt-6">
            <CardTitle asHeading="h2" className="text-body font-semibold">
              Training volume
            </CardTitle>
            <CardAction className="flex items-center gap-2 text-meta whitespace-nowrap">
              <i aria-hidden className="size-2 rounded-xs bg-primary" />
              Volume (kg)
            </CardAction>
          </CardHeader>
          <VolumeChart workouts={workouts} from={from} to={to} custom={custom} />
        </Card>
      </div>
      {open.length > 0 && (
        <Card
          data-slot="goal-progress"
          className="mb-6 gap-4 px-4 py-5 shadow-none md:px-6 md:py-6"
        >
          <CardTitle asHeading="h2" className="text-body font-semibold">
            Goal progress
          </CardTitle>
          <ul className="m-0 grid list-none gap-5 p-0 md:grid-cols-3">
            {open.map((g) => (
              <li key={g.id} className="flex min-w-0 flex-col gap-1">
                <span className="text-body-sm font-medium">{g.exercise}</span>
                <GoalProgress goal={g} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <ActivityCalendar />
      <WorkoutRecords {...recordsProps} onAll={() => setPage('journal')} />
    </>
  );
}
