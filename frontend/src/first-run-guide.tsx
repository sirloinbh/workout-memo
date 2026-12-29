import { type FormEvent, type ReactNode, useEffect, useState } from 'react';

import { WelcomeScreen } from './components/onboarding/welcome-screen';
import { Button } from './components/ui/button';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from './lib/user-settings';

// The first-run guide (#1327, #691): until a person has saved their settings, show what FORM does, then the units
// and time zone it counts in. The server says `saved: false` for a user who has chosen nothing.
// "Skip for now" is remembered in this browser only, so the person is not asked on every visit; the owner's
// defaults stay in force. A failed load never blocks the app: the guide only shows on a clear `saved: false`.
export const SKIPPED_KEY = 'workout-memo:first-run-skipped';

type Step = 'checking' | 'welcome' | 'form' | 'done';

function skipped(): boolean {
  try {
    return localStorage.getItem(SKIPPED_KEY) === '1';
  } catch {
    return false;
  }
}

export function FirstRunGuide({ children }: { children: ReactNode }) {
  const [step, setStep] = useState<Step>('checking');
  useEffect(() => {
    let live = true;
    getSettings()
      .then(({ saved }) => {
        if (live) setStep(saved || skipped() ? 'done' : 'welcome');
      })
      .catch(() => {
        if (live) setStep('done');
      });
    return () => {
      live = false;
    };
  }, []);

  // While the first answer is on its way the app shows as usual: most people have saved their settings, so they
  // never see a blank screen, and a new person sees the guide as soon as the server says `saved: false`.
  if (step === 'done' || step === 'checking') return children;
  if (step === 'welcome') {
    return (
      <WelcomeScreen
        title="Welcome to FORM"
        description="Log your workouts, track your body and cardio, and see your progress over time."
        highlights={[
          'Log sets, reps and weights for each workout',
          'Build routines and set goals',
          'Follow body measurements and cardio records',
        ]}
        onStart={() => setStep('form')}
        onSkip={() => {
          try {
            localStorage.setItem(SKIPPED_KEY, '1');
          } catch {
            // The guide may show again next visit.
          }
          setStep('done');
        }}
      />
    );
  }
  return <SettingsForm onSaved={() => setStep('done')} />;
}

// #740: every weight is entered and shown in kg and every day is counted in Asia/Seoul, whatever is stored here, so the
// form states both and offers no choice. It saves the values that are in force; a real choice comes with the screens
// that use it.
const fixed = [
  { term: 'Weight', value: 'Kilograms (kg)' },
  { term: 'Days', value: 'Korean time (Asia/Seoul), weeks start on Monday' },
];

function SettingsForm({ onSaved }: { onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await saveSettings(DEFAULT_SETTINGS);
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The settings could not be saved.');
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="mx-auto flex max-w-md flex-col gap-4 px-4 py-8"
    >
      <h1 className="text-title font-semibold">How FORM counts</h1>
      <dl className="flex flex-col gap-3 text-body-sm">
        {fixed.map(({ term, value }) => (
          <div key={term}>
            <dt className="text-muted-foreground">{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {error ? (
        <p role="alert" className="text-body-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={busy}>
        Continue
      </Button>
    </form>
  );
}
