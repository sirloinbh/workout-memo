import type { ReadmeScreenshotConfig } from './readme-screenshots.spec.js';
import { openPage } from './support/ui-fixtures.js';

// #604: the README screenshots show the same fixed fake data as the visual tests (mocked API routes, fixed clock), never real
// workouts. The app renders dark only, so one color scheme is shot.
const config: ReadmeScreenshotConfig = {
  schemes: ['dark'],
  open: openPage,
  screens: [
    { name: 'journal', path: '/' },
    { name: 'dashboard', path: '/dashboard' },
    { name: 'goals', path: '/goals' },
    { name: 'analysis', path: '/analysis' },
    { name: 'routines', path: '/routines' },
  ],
};

export default config;
