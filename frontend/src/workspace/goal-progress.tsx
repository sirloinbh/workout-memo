import { BulletChart } from '../components/chart/goal-chart';
import { fmt, type Goal } from './model';

/**
 * #644: the best weight so far against the target weight, as a bullet chart (`role="meter"`). Only sets with at
 * least the target reps inside the goal period count, so the label says the reps. No qualifying set yet reads 0.
 */
export function GoalProgress({ goal, className }: { goal: Goal; className?: string }) {
  const best = goal.best_weight;
  return (
    <BulletChart
      className={className}
      label={`Best weight at ${goal.target_reps}+ reps`}
      value={best ?? 0}
      {...(goal.target_weight > 0 ? { target: goal.target_weight, max: goal.target_weight } : {})}
      valueText={
        best === null ? 'No qualifying set yet' : `${fmt(best)} / ${fmt(goal.target_weight)} kg`
      }
      tone={goal.achieved ? 'success' : 'primary'}
    />
  );
}
