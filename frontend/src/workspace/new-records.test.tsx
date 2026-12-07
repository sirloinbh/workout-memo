import { render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { NewRecords } from './new-records';

const record = {
  position: 0,
  exercise: 'Bench',
  weight: 105,
  reps: 5,
  estimated_1rm: 122.5,
  previous_best: 116.67,
};

// jsdom has no matchMedia that follows the setting; the test says what the device asks for.
function motion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => vi.unstubAllGlobals());

test('shows a completion stamp and the text for each record set after a save', () => {
  motion(false);
  render(<NewRecords records={[record]} />);
  expect(screen.getByText('New record')).toBeTruthy();
  expect(document.querySelector('[data-slot="completion-stamp"]')).toBeTruthy();
  expect(screen.getByText('Bench')).toBeTruthy();
  expect(screen.getByText(/est\. 1RM 122\.5 kg \(was 116\.67 kg\)/)).toBeTruthy();
});

test('the text is a live region, so the records are announced', () => {
  motion(false);
  render(<NewRecords records={[record]} />);
  expect(screen.getByRole('status', { name: 'New records' })).toHaveTextContent('Bench');
});

test('confetti plays for a saved record', () => {
  motion(false);
  render(<NewRecords records={[record]} />);
  expect(document.querySelector('[data-slot="confetti"]')).toBeTruthy();
});

test('with reduced motion no confetti plays and the text still appears', () => {
  motion(true);
  render(<NewRecords records={[record]} />);
  expect(document.querySelector('[data-slot="confetti"]')).toBeNull();
  expect(screen.getByText('New record')).toBeTruthy();
  expect(screen.getByText('Bench')).toBeTruthy();
});

test('a saved non-record renders nothing, not even confetti', () => {
  motion(false);
  const { container } = render(<NewRecords records={[]} />);
  expect(container.innerHTML).toBe('');
});
