import { type CardioKind, cardioKinds } from '../../../shared/contract';
import { selectField, touchText } from '../components/form-styles';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/table/table';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import { Input } from '../components/ui/input';
import { cn } from '../lib/utils';
import { type CardioBody } from './api';
import { cardioKindLabels } from './format';
import { canSave } from './import-check';
import { pageSize, type Row, summaryOf } from './import-rows';

// #578: the import's preview table and its page buttons, split out of cardio-import.tsx.
export function ImportPreview({
  rows,
  first,
  shownPage,
  pages,
  today,
  busy,
  onChoose,
  onChange,
  onEdit,
  onPage,
}: {
  rows: readonly Row[];
  first: number;
  shownPage: number;
  pages: number;
  today: string;
  busy: boolean;
  onChoose: (key: number, selected: boolean) => void;
  onChange: (key: number, change: Partial<CardioBody>) => void;
  onEdit: (key: number) => void;
  onPage: (page: number) => void;
}) {
  return (
    <>
      <Table label="Import preview">
        <TableCaption className="sr-only">Import preview</TableCaption>
        <TableHeader>
          <TableRow>
            {['Save', 'Type', 'Date', 'Start', 'Record', 'Check', 'Edit'].map((h) => (
              <TableHead scope="col" key={h}>
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.slice(first, first + pageSize).map((row, offset) => {
            const check = row.check;
            const n = first + offset + 1;
            return (
              <TableRow key={row.key}>
                <TableCell>
                  <Checkbox
                    aria-label={`Save row ${n}`}
                    // As in the InBody import: the box stays 16px with the common 44px
                    // ::after touch area (#271).
                    className="pointer-coarse:min-h-4 pointer-coarse:min-w-4"
                    checked={row.selected && canSave(check)}
                    disabled={busy || !canSave(check)}
                    onCheckedChange={(checked) => onChoose(row.key, checked === true)}
                  />
                </TableCell>
                <TableCell>
                  <select
                    aria-label={`Row ${n} type`}
                    className={cn(selectField, 'min-w-28')}
                    disabled={busy}
                    value={row.body.kind}
                    onChange={(e) => onChange(row.key, { kind: e.target.value as CardioKind })}
                  >
                    {cardioKinds.map((kind) => (
                      <option key={kind} value={kind}>
                        {cardioKindLabels[kind]}
                      </option>
                    ))}
                  </select>
                </TableCell>
                <TableCell>
                  <Input
                    aria-label={`Row ${n} date`}
                    className={cn(touchText, 'min-w-36')}
                    type="date"
                    max={today}
                    disabled={busy}
                    value={row.body.date}
                    onChange={(e) => onChange(row.key, { date: e.target.value })}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    aria-label={`Row ${n} start time`}
                    className={cn(touchText, 'min-w-28')}
                    type="time"
                    disabled={busy}
                    value={row.body.start_time ?? ''}
                    onChange={(e) => onChange(row.key, { start_time: e.target.value || null })}
                  />
                </TableCell>
                <TableCell className="min-w-40">
                  <span className="block">{summaryOf(row.body)}</span>
                  <span className="block text-meta text-muted-foreground">{row.file}</span>
                </TableCell>
                <TableCell>{row.result ?? check.text}</TableCell>
                <TableCell>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Edit row ${n}`}
                    disabled={busy}
                    onClick={() => onEdit(row.key)}
                  >
                    Edit
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {rows.length > pageSize && (
        <nav aria-label="Preview pages" className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={shownPage === 0}
            onClick={() => onPage(shownPage - 1)}
          >
            Previous rows
          </Button>
          <span className="text-body-sm text-muted-foreground">
            Rows {first + 1}–{Math.min(rows.length, first + pageSize)} of {rows.length}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={shownPage >= pages - 1}
            onClick={() => onPage(shownPage + 1)}
          >
            Next rows
          </Button>
        </nav>
      )}
    </>
  );
}
