import { useState } from 'react';
import { type Location } from 'react-router';

/**
 * #754: following a link while the workout editor is open parks it: the requested page shows, also when it is the page
 * the editor opened on, and a bar resumes the editor. The editor stays mounted, so its input is as it was left.
 * Opening an editor always shows it.
 */
export function useParkedEditor(open: boolean, location: Location) {
  const { key, pathname, hash } = location;
  const [seen, setSeen] = useState({ open, key, pathname, parked: false });
  let now = seen;
  if (open !== seen.open) now = { open, key, pathname, parked: false };
  else if (key !== seen.key) {
    // A jump inside the page ("Skip to main content") asks for no other page.
    const jump = hash !== '' && pathname === seen.pathname;
    now = { open, key, pathname, parked: open && (seen.parked || !jump) };
  }
  // Adjusted while rendering, so the page of a new address never shows behind the editor first.
  if (now !== seen) setSeen(now);
  return { parked: now.parked, resume: () => setSeen({ open, key, pathname, parked: false }) };
}
