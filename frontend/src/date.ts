// Names for a date's weekday (0 = Sunday) and month (0 = January), for screen text.
const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const monthNames = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

// Default journal title (#82): "Tue, Oct 20" for a YYYY-MM-DD date.
export function dateTitle(date: string): string {
  const [, month = NaN, day = NaN] = date.split('-').map(Number);
  const weekday = weekdayNames[new Date(date + 'T00:00:00Z').getUTCDay()];
  return `${weekday}, ${monthNames[month - 1]} ${day}`;
}
