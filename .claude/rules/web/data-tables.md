---
description: TanStack tables, the Members page
paths:
  - "apps/web/components/data-table/**"
  - "apps/web/components/dashboard/members/**"
  - "apps/web/app/**/members/**"
  - "apps/web/components/**/columns.tsx"
  - "apps/web/components/**/*-table.tsx"
---

# Data tables and Members

- **Members (`/dashboard/[companySlug]/members`):** a data table following shadcn's data-table guide (https://ui.shadcn.com/docs/components/base/data-table), built on **TanStack Table v9**. v9's API differs from v8:
  - `useTable` instead of `useReactTable`.
  - Features and row models are registered with `tableFeatures({...})`.
  - Columns use `createColumnHelper<Features, Row>()`, and cells render with `<table.FlexRender>`.
  - `Column<Features, Row, Value>` needs its value type.
  - Read the `.d.ts` files in `node_modules/@tanstack/table-core` before changing it.
  - The table's typed `meta` (the `tableMeta` slot) tells the cells who is viewing.
- **Data tables:** `components/data-table/data-table.tsx` (`DataTable`, `DataTableSortButton`, `DataTableColumnMeta`) only renders a table instance. Each feature keeps its own `data-table-features.ts` (v9 `tableFeatures`), `columns.tsx` and a `useTable` call; see members and jobs. `animateRows` opens and closes rows, the empty message included, but not on the first load: Animate UI's `Fade` on the `<tr>`, and `RowHeight` (`components/row-height.tsx`) inside each cell, because a `<tr>` is never lower than its content. The cell's vertical padding is inside `RowHeight` too; left on the `<td>` it would drop out at the end. Such a table needs `getRowId`, or rows are keyed by position, and set column widths if it can become empty. `flush` draws the table edge to edge inside a card (the overview's New applications): the card takes `pb-0` and its `CardContent` `px-0`. Both boxes are in `data-table/frame.ts`, which the skeleton shares.
