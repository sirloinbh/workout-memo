import { fireEvent, screen } from '@testing-library/react';

/** Submits the workout form; when it asks about sets not marked done (#755), they stay planned. */
export function submitAsIs(form: HTMLFormElement | null) {
  fireEvent.submit(form!);
  const asIs = screen.queryByText('Save as is');
  if (asIs) fireEvent.click(asIs);
}
