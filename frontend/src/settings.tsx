import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';

import { SettingsGroup, SettingsRow } from './components/settings/settings-list';
import { ThemeSwitcher } from './components/settings/theme-switcher';
import { PageHeader } from './components/ui/page-header';
import { DARK_ONLY } from './lib/theme-config';
import { pages } from './workspace/model';
import { WeeklySummaryToggle } from './workspace/weekly-summary-toggle';

const rowLink =
  'inline-flex min-h-9 items-center gap-1 text-foreground underline-offset-4 hover:underline pointer-coarse:min-h-11';

/**
 * #508, #589: every preference in one place, as grouped rows (Atlas settings-list): Data (links to
 * Backup & Export and the Machine Library), Notifications (the weekly summary push) and Appearance
 * (the theme, mirroring the header menu; a dark-only app has no theme choice, so no group).
 */
export function Settings() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" />
      <SettingsGroup title="Data">
        <SettingsRow label="Backup & Export" description="Download or restore your workouts.">
          <Link to={pages.backup} className={rowLink} aria-label="Open Backup & Export">
            Open <ArrowRight className="size-4" aria-hidden />
          </Link>
        </SettingsRow>
        <SettingsRow label="Machine Library" description="Base weights of the machines you use.">
          <Link to={pages.machines} className={rowLink} aria-label="Open Machine Library">
            Open <ArrowRight className="size-4" aria-hidden />
          </Link>
        </SettingsRow>
      </SettingsGroup>
      <WeeklySummaryToggle />
      {DARK_ONLY ? null : (
        <SettingsGroup title="Appearance">
          <SettingsRow label="Theme" description="Follows the header menu.">
            <ThemeSwitcher />
          </SettingsRow>
        </SettingsGroup>
      )}
    </div>
  );
}
