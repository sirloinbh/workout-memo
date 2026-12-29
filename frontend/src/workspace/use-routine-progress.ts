import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import type { Progress } from '../progress-data';
import { api } from './api';
import { today } from './model';

const progressQuery = {
  queryKey: ['routine-progress'],
  queryFn: () => api<Progress>('/routine-progress'),
};

/**
 * Today's routine card: the progress answer, the rest-day change and its confirmation.
 * #732: the answer is a query, so every write that changes it (`changed.workouts`, cardio, routines, restore)
 * refetches it. It loads only while `enabled`: on the day log and while the workout editor is open.
 */
export function useRoutineProgress(enabled: boolean) {
  const client = useQueryClient();
  const query = useQuery({ ...progressQuery, enabled });
  const progress = query.data ?? null;
  const [restError, setRestError] = useState('');
  const [restConfirm, setRestConfirm] = useState(false);
  const [restBusy, setRestBusy] = useState(false);
  const restPending = useRef(false);
  const loadProgress = async () => {
    setRestError('');
    await query.refetch();
  };
  /** Whether the loaded answer is today's. Asked at the click: a page left open may have rendered yesterday. */
  const isToday = () => progress?.today === today();
  /** The answer for today: the loaded one, or a new one when it is missing or from an earlier day; null when that fails. */
  const freshProgress = async (): Promise<Progress | null> => {
    if (isToday()) return progress;
    try {
      return await client.fetchQuery({ ...progressQuery, staleTime: 0 });
    } catch {
      return null;
    }
  };
  // Rest changes only the plan. A pending request blocks repeated clicks and the
  // server applies the same day's rest at most once.
  async function changeRest(method: 'POST' | 'DELETE') {
    const routine = progress?.routine;
    if (!progress || !routine || restPending.current) return;
    restPending.current = true;
    setRestBusy(true);
    try {
      const path =
        `/routines/${routine.id}/rests` + (method === 'DELETE' ? '/' + progress.today : '');
      const next = await api<Progress>(
        path,
        method,
        method === 'POST' ? { date: progress.today } : undefined,
      );
      // A read that started before the change must not put the old plan back.
      await client.cancelQueries({ queryKey: progressQuery.queryKey });
      client.setQueryData<Progress>(progressQuery.queryKey, next);
      setRestConfirm(false);
      setRestError('');
    } catch (e) {
      setRestError((e as Error).message);
    } finally {
      restPending.current = false;
      setRestBusy(false);
    }
  }
  return {
    progress,
    progressError: restError || (query.error?.message ?? ''),
    isToday,
    freshProgress,
    restConfirm,
    setRestConfirm,
    restBusy,
    loadProgress,
    changeRest,
  };
}
