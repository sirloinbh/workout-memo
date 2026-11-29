import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';

import { App } from './app';
import { fixClock, mockApi } from './test/api';

// #550: the top bar search finds this app's records and opens the screen of the one the owner picks.
test('a word from a saved record shows the record in the search and opens its screen', async () => {
  fixClock();
  window.history.replaceState(null, '', '/dashboard');
  const api = mockApi(({ url }) => {
    if (url.pathname === '/api/search') {
      return {
        results: [
          {
            title: 'Bench press',
            href: '/goals',
            kind: 'content',
            snippet: 'Goal · by 2026-12-31',
          },
        ],
      };
    }
    if (url.pathname === '/api/routine-progress') return { today: '2026-10-15', routine: null };
    return [];
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Search this app' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Search this app' }), {
    target: { value: 'bench' },
  });
  const option = await screen.findByRole('option', { name: /Bench press/ }, { timeout: 2000 });
  expect(api.requests.map((r) => r.path)).toContain('/api/search?q=bench');
  expect(option).toHaveTextContent('Goal · by 2026-12-31');
  expect(screen.getByRole('group', { name: 'Content' })).toBeInTheDocument();
  fireEvent.click(option);
  expect(window.location.pathname).toBe('/goals');
});
