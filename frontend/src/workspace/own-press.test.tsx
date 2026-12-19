import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { SwipeToDelete } from '../components/touch-actions/swipe-to-delete';
import { ownPress } from './own-press';

// #584: the swipe row captures the pointer on a press; a press on a control inside must not reach it.
function setup() {
  render(
    <SwipeToDelete itemLabel="Set 1" onDelete={() => {}}>
      <div data-testid="card" onPointerDown={ownPress}>
        <p>Plain text</p>
        <button type="button">Done</button>
        <details>
          <summary>View set records</summary>
        </details>
      </div>
    </SwipeToDelete>,
  );
  const row = screen.getByTestId('card').parentElement as HTMLElement;
  const capture = vi.fn();
  row.setPointerCapture = capture;
  return capture;
}

test('a press on a button or a summary stays with the control', () => {
  const capture = setup();
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Done' }), { pointerId: 1 });
  fireEvent.pointerDown(screen.getByText('View set records'), { pointerId: 1 });
  expect(capture).not.toHaveBeenCalled();
});

test('a press on plain card area still starts a swipe', () => {
  const capture = setup();
  fireEvent.pointerDown(screen.getByText('Plain text'), { pointerId: 3 });
  expect(capture).toHaveBeenCalledWith(3);
});
