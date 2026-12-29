import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { FirstRunGuide, SKIPPED_KEY } from './first-run-guide';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const answer = (saved: boolean, status = 200) =>
  new Response(
    JSON.stringify({
      settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' },
      saved,
    }),
    { status },
  );

test('a user with saved settings keeps the app, with no guide', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(true)));
  render(<FirstRunGuide>the app</FirstRunGuide>);
  expect(screen.getByText('the app')).toBeInTheDocument();
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(screen.getByText('the app')).toBeInTheDocument();
});

test('a user with nothing saved sees the guide, then the form, and saving opens the app', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(answer(false))
    .mockResolvedValueOnce(answer(true));
  vi.stubGlobal('fetch', fetchMock);
  render(<FirstRunGuide>the app</FirstRunGuide>);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Welcome to FORM' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Get started' }));
  // #740: nothing to choose, because no screen uses another unit, currency or time zone.
  expect(screen.getByText('Kilograms (kg)')).toBeInTheDocument();
  expect(screen.getByText(/Asia\/Seoul/)).toBeInTheDocument();
  for (const role of ['textbox', 'combobox', 'radio'])
    expect(screen.queryByRole(role)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByText('the app')).toBeInTheDocument();
  const put = fetchMock.mock.calls[1]?.[1] as RequestInit;
  expect(put.method).toBe('PUT');
  expect(JSON.parse(String(put.body))).toEqual({
    timeZone: 'Asia/Seoul',
    weightUnit: 'kg',
    currency: 'KRW',
  });
});

test('a failed save stays on the page and can be tried again', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(answer(false))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(answer(true));
  vi.stubGlobal('fetch', fetchMock);
  render(<FirstRunGuide>the app</FirstRunGuide>);
  fireEvent.click(await screen.findByRole('button', { name: 'Get started' }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server');
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByText('the app')).toBeInTheDocument();
});

test('skipping is remembered in this browser', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(false)));
  render(<FirstRunGuide>the app</FirstRunGuide>);
  fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
  expect(await screen.findByText('the app')).toBeInTheDocument();
  expect(localStorage.getItem(SKIPPED_KEY)).toBe('1');
});

test('a failed load never blocks the app', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(false, 500)));
  render(<FirstRunGuide>the app</FirstRunGuide>);
  await waitFor(() => expect(screen.getByText('the app')).toBeInTheDocument());
});
