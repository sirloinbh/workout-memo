// #581: test reads that the strictest flags type as `T | undefined`. A miss is a test bug, so these throw.

/** The item at `index` (negative counts from the end); throws when there is none. */
export function at<T>(list: ArrayLike<T>, index: number): T {
  const item = list[index < 0 ? list.length + index : index];
  if (item === undefined) throw new RangeError(`No item at ${index} in a list of ${list.length}`);
  return item;
}

/** The value itself; throws when it is `undefined` or `null` (a failed `find`, a missing match group). */
export function defined<T>(value: T | null | undefined, what = 'value'): T {
  if (value === undefined || value === null) throw new TypeError(`Expected ${what} to be defined`);
  return value;
}
