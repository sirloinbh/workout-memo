import { useEffect, useState } from 'react';

import { PermissionPriming } from '../components/permission/permission-priming';
import { PermissionRecovery } from '../components/permission/permission-recovery';
import { NotificationSettings } from '../components/settings/notification-settings';
import { requestJson } from '../lib/api';
import { enablePush, loadPushStatus, type PushStatus } from '../push';

const path = '/api/push/weekly-summary';
const category = 'weekly-summary';

/**
 * #485, #589: the Notifications group of Settings (Atlas notification-settings) with the switch for the
 * Sunday 21:00 weekly summary push (off until turned on). It needs Web Push, so it is hidden where push is
 * unsupported or not set up on the server. Before the browser's permission prompt a priming message says
 * what the push is for (permission-priming); after a "Block" a recovery card lists the steps back
 * (permission-recovery). Turning it on also subscribes this browser.
 */
export function WeeklySummaryToggle() {
  const [state, setState] = useState<{
    status: PushStatus;
    publicKey: string | null;
    enabled: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [priming, setPriming] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let current = true;
    (async () => {
      const push = await loadPushStatus();
      if (push.status === 'unsupported' || push.status === 'unavailable') return;
      const { enabled } = await requestJson<{ enabled: boolean }>(path);
      if (current) setState({ ...push, enabled });
    })().catch(() => undefined); // Not knowing means no switch.
    return () => {
      current = false;
    };
  }, []);
  if (!state || state.status === 'checking') return null;
  async function change(on: boolean) {
    if (!state || busy) return;
    setBusy(true);
    setPriming(false);
    setMessage('');
    try {
      let status = state.status;
      // The summary arrives as a push, so this browser must be subscribed first.
      if (on && status !== 'on' && state.publicKey) status = await enablePush(state.publicKey);
      if (on && status !== 'on') {
        setState({ ...state, status });
        if (status !== 'denied') setMessage('Notifications were not allowed.');
        return;
      }
      const { enabled } = await requestJson<{ enabled: boolean }>(path, {
        method: 'PUT',
        body: { enabled: on },
      });
      setState({ ...state, status, enabled });
    } catch (error) {
      setMessage(
        error instanceof Error && error.message
          ? error.message
          : 'Could not change the weekly summary setting.',
      );
    } finally {
      setBusy(false);
    }
  }
  function toggle(on: boolean) {
    // The browser asks only once and a "No" is hard to undo, so say why first (the browser's own prompt
    // follows the "Turn on" button).
    if (
      on &&
      state?.status !== 'on' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default'
    ) {
      setMessage('');
      setPriming(true);
      return;
    }
    void change(on);
  }
  async function checkAgain() {
    setBusy(true);
    try {
      const push = await loadPushStatus();
      setState((previous) => (previous ? { ...previous, status: push.status } : previous));
    } catch {
      setMessage('Could not check the notification permission.');
    } finally {
      setBusy(false);
    }
  }
  const denied = state.status === 'denied';
  return (
    <div className="flex flex-col gap-3">
      <NotificationSettings
        categories={[
          {
            id: category,
            label: 'Weekly summary',
            description:
              'Sent on Sunday at 21:00: volume, new records and goal progress. Skipped in a week with no workouts.',
            enabled: state.enabled,
          },
        ]}
        permission={denied ? 'denied' : 'granted'}
        pending={busy || priming ? [category] : []}
        onChange={(_id, on) => toggle(on)}
      />
      {message ? (
        <p className="px-1 text-caption text-muted-foreground" role="status">
          {message}
        </p>
      ) : null}
      {priming ? (
        <PermissionPriming
          title="Turn on the weekly summary?"
          reason="FORM can send you one notification a week with your training summary."
          benefits={[
            'Sunday at 21:00',
            'Volume, new records and goal progress',
            'Nothing in a week with no workouts',
          ]}
          onAllow={() => void change(true)}
          onDismiss={() => setPriming(false)}
          busy={busy}
        />
      ) : null}
      {denied ? (
        <PermissionRecovery
          consequence="Notifications are blocked for this site, so the weekly summary cannot be sent."
          onCheckAgain={() => void checkAgain()}
          checking={busy}
        />
      ) : null}
    </div>
  );
}
