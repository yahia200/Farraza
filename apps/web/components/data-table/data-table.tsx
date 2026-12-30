'use client';

import type { ReactNode } from 'react';
import type { Column, ReactTable, RowData, TableFeatures } from '@tanstack/react-table';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react';
import { AnimatePresence, useIsPresent } from 'motion/react';
import { FLUSH_FRAME, FRAME } from '@/components/data-table/frame';
import { RowHeight } from '@/components/row-height';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

/**
 * The reusable part of shadcn's data-table guide
 * (https://ui.shadcn.com/docs/components/base/data-table): renders any
 * TanStack Table v9 instance with shadcn's <Table>. Each feature keeps its own
 * useTable() call and features (sorting, filtering, ...), and passes the table in.
 */

/**
 * Column extras every data table understands. Declare them in your features
 * with `columnMeta: {} as DataTableColumnMeta` and set them on a column's `meta`.
 */
export interface DataTableColumnMeta {
  /** Classes for the column's header and cells, e.g. `w-px whitespace-nowrap` to fit the content. */
  className?: string;
}

const metaOf = (column: { columnDef: { meta?: unknown } }) =>
  column.columnDef.meta as DataTableColumnMeta | undefined;

/** Only tables that register rowSortingFeature give columns these methods. */
type SortableColumn = { getIsSorted?: () => false | 'asc' | 'desc'; toggleSorting?: (desc?: boolean) => void };
const sortStateOf = (column: unknown) => (column as SortableColumn).getIsSorted?.() ?? false;

/** A row that opens when it joins and closes when it leaves; its cells hold their content in `RowHeight`. */
function AnimatedTableRow({ className, children }: { className?: string; children: ReactNode }) {
  const isPresent = useIsPresent();
  return (
    <Fade asChild>
      {/* A leaving row gives up its line while it is still closing. Kept until the end, the lines of ten
          rows that leave together would make the table drop by 10px. */}
      <TableRow className={cn(className, !isPresent && 'border-b-0 transition-[border-width] delay-100 duration-0')}>
        {children}
      </TableRow>
    </Fade>
  );
}

export function DataTable<TFeatures extends TableFeatures, TData extends RowData>({
  table,
  emptyMessage = 'No results.',
  rowClassName,
  animateRows = false,
  flush = false,
}: {
  table: ReactTable<TFeatures, TData, unknown>;
  emptyMessage?: ReactNode;
  /** Extra classes for one row, from its data, e.g. a tint for a status. */
  rowClassName?: (row: TData) => string | undefined;
  /**
   * Rows open and close as they are added and removed, but not on the first load. Needs a stable
   * `getRowId` on the table.
   */
  animateRows?: boolean;
  /** Fills a card edge to edge, with no border of its own. The card drops its side and bottom padding. */
  flush?: boolean;
}) {
  const rows = table.getRowModel().rows;
  const columnCount = table.getAllLeafColumns().length;

  const BodyRow = animateRows ? AnimatedTableRow : TableRow;
  const bodyRows = rows.map((row) => (
    <BodyRow key={row.id} className={rowClassName?.(row.original)}>
      {row.getAllCells().map((cell) => (
        <TableCell key={cell.id} className={cn(metaOf(cell.column)?.className, animateRows && 'py-0')}>
          {animateRows ? (
            <RowHeight>
              {/* The cell's own vertical padding (`p-3`), which has to close with the row. */}
              <div className="py-3">
                <table.FlexRender cell={cell} />
              </div>
            </RowHeight>
          ) : (
            <table.FlexRender cell={cell} />
          )}
        </TableCell>
      ))}
    </BodyRow>
  ));

  if (rows.length === 0) {
    bodyRows.push(
      animateRows ? (
        <AnimatedTableRow key="empty">
          <TableCell colSpan={columnCount} className="py-0 text-center text-muted-foreground">
            <RowHeight>
              <div className="flex h-24 items-center justify-center">{emptyMessage}</div>
            </RowHeight>
          </TableCell>
        </AnimatedTableRow>
      ) : (
        <TableRow key="empty">
          <TableCell colSpan={columnCount} className="h-24 text-center text-muted-foreground">
            {emptyMessage}
          </TableCell>
        </TableRow>
      ),
    );
  }

  return (
    <div className={flush ? FLUSH_FRAME : FRAME}>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const sorted = sortStateOf(header.column);
                return (
                  <TableHead
                    key={header.id}
                    className={metaOf(header.column)?.className}
                    // Tells screen readers which column the table is sorted by.
                    aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                  >
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {animateRows ? <AnimatePresence initial={false}>{bodyRows}</AnimatePresence> : bodyRows}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * A sortable column header, as in the guide's "Sorting" section. Generic over
 * the features, row and value types: v9's Column<Features, Row, Value> needs all three.
 */
export function DataTableSortButton<TFeatures extends TableFeatures, TData extends RowData, TValue>({
  column,
  children,
  'aria-describedby': describedBy,
}: {
  column: Column<TFeatures, TData, TValue>;
  children: ReactNode;
  'aria-describedby'?: string;
}) {
  const sorted = sortStateOf(column);
  const Icon = sorted === 'asc' ? ArrowUpIcon : sorted === 'desc' ? ArrowDownIcon : ArrowUpDownIcon;
  return (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-2"
      aria-describedby={describedBy}
      onClick={() => (column as SortableColumn).toggleSorting?.(sorted === 'asc')}
    >
      {children}
      <Icon data-icon="inline-end" />
    </Button>
  );
}
