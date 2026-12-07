import { type ComponentProps, useState } from 'react';

import { BrushChart, type BrushRange } from './components/chart/brush-chart';
import { LineChart } from './components/chart/chart';
import { type ChartPoint } from './components/chart/chart-data';

type LineProps = ComponentProps<typeof LineChart>;

// #643: a line chart you can narrow by dragging. The shared brush chart is the overview strip (drag across it, click a
// point, Shift+arrow keys, Escape or "Clear"); the shared line chart below it draws only the selected points with its
// own axis, tooltip and table, so a narrowed range zooms in. `overview` is the same data on a scale the strip can draw
// (it starts at 0 and has no negative values) and `overviewFormat` reads those values back as the real ones.
export function RangeLineChart({
  title,
  data,
  overview,
  overviewFormat,
  ...line
}: Omit<LineProps, 'series' | 'data'> & {
  data: ChartPoint[];
  overview?: ChartPoint[] | undefined;
  overviewFormat?: ((value: number) => string) | undefined;
}) {
  const [picked, setPicked] = useState<BrushRange | null>(null);
  // A new period can bring fewer points than the old range reached: keep what still fits, else show everything.
  const range =
    picked && picked.start < data.length
      ? { start: picked.start, end: Math.min(picked.end, data.length - 1) }
      : null;
  const shown = range ? data.slice(range.start, range.end + 1) : data;
  return (
    <div data-slot="range-line-chart" className="flex flex-col gap-3">
      {/* Each point stays a 44px tap target (#104): a long series scrolls sideways, and the title and the
          status line stay in view (sticky, one container wide). */}
      <div className="@container overflow-x-auto">
        <BrushChart
          title={`Pick a period: ${typeof title === 'string' ? title : 'chart'}`}
          data={overview ?? data}
          range={range}
          onRangeChange={setPicked}
          variant="line"
          showTotal={false}
          format={overviewFormat ?? line.format}
          className="w-max min-w-full [&_button]:min-w-11 [&>div:last-child]:sticky [&>div:last-child]:left-0 [&>div:last-child]:w-[100cqw] [&>div[aria-hidden=true]>span]:min-w-11 [&>figcaption]:sticky [&>figcaption]:left-0"
        />
      </div>
      <LineChart title={title} data={shown} {...line} />
    </div>
  );
}
