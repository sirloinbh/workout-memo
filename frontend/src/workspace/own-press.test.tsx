import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { SwipeToDelete } from '../components/touch-actions/swipe-to-delete';
import { ownPress } from './own-press';

// #584: the swipe row captures the pointer on a press; a press on a control inside must not reach it.
// jsdom has no PointerEvent, so testing-library builds a plain Event that drops clientX/clientY: set them by hand.
function pointer(
  type: 'pointerDown' | 'pointerMove',
  target: Element,
  init: { pointerId: number; clientX: number },
) {
  const event = createEvent[type](target, init);
  Object.defineProperties(event, {
    pointerId: { value: init.pointerId },
    clientX: { value: init.clientX },
    clientY: { value: 0 },
  });
  fireEvent(target, event);
}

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
  const plain = screen.getByText('Plain text');
  pointer('pointerDown', plain, { pointerId: 3, clientX: 200 });
  // design-system 1.9.1 captures only after the pointer moves past the swipe threshold; 1.9.0 captures on the press.
  pointer('pointerMove', plain, { pointerId: 3, clientX: 120 });
  expect(capture).toHaveBeenCalledWith(3);
});
