import React, { useState, useMemo, useRef, useEffect } from 'react';
import { ChevronUp, ChevronDown, ChevronsUpDown } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { Skeleton } from './Skeleton';

export interface Column<T> {
  key: string;
  header: string;
  accessor: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number | Date | null | undefined;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  width?: string;
  sticky?: boolean;
  className?: string;
}

type Sort = { key: string; direction: 'asc' | 'desc' } | null;

export interface TableProps<T> {
  columns: Column<T>[];
  data: T[];
  keyAccessor: (row: T) => string;
  striped?: boolean;
  hoverable?: boolean;
  selectable?: boolean;
  onSelectionChange?: (selectedIds: string[]) => void;
  emptyState?: {
    title: string;
    message: string;
    action?: { label: string; onClick: () => void };
  };
  loading?: boolean;
  loadingRows?: number;
  className?: string;
  /** Rows per page; leave out to show everything. */
  pageSize?: number;
  onRowClick?: (row: T) => void;
}

function compareValues(a: unknown, b: unknown): number {
  const x = a instanceof Date ? a.getTime() : a;
  const y = b instanceof Date ? b.getTime() : b;
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  return String(x).localeCompare(String(y), undefined, { numeric: true });
}

const alignClass = (align?: string) =>
  align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';

export function Table<T>({
  columns,
  data,
  keyAccessor,
  striped = false,
  hoverable = true,
  selectable = false,
  onSelectionChange,
  emptyState,
  loading = false,
  loadingRows = 5,
  className = '',
  pageSize,
  onRowClick,
}: TableProps<T>) {
  const [sort, setSort] = useState<Sort>(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const toggleSort = (key: string) => {
    setSort(prev => {
      if (prev?.key !== key) return { key, direction: 'asc' };
      return prev.direction === 'asc' ? { key, direction: 'desc' } : null;
    });
    setPage(0);
  };

  const sorted = useMemo(() => {
    const column = sort && columns.find(c => c.key === sort.key);
    if (!sort || !column) return data;
    const value = column.sortValue ?? ((row: T) => {
      const cell = column.accessor(row);
      return typeof cell === 'string' || typeof cell === 'number' ? cell : null;
    });
    return [...data].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      // Blanks stay at the bottom in both directions.
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return sort.direction === 'asc' ? compareValues(x, y) : -compareValues(x, y);
    });
  }, [data, sort, columns]);

  const pages = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  // Filtering can leave the remembered page past the end.
  const current = Math.min(page, pages - 1);
  const rows = pageSize ? sorted.slice(current * pageSize, (current + 1) * pageSize) : sorted;

  // Selection only ever refers to rows that still exist.
  const ids = data.map(keyAccessor);
  const chosen = ids.filter(id => selected.has(id));
  const select = (next: string[]) => {
    setSelected(new Set(next));
    onSelectionChange?.(next);
  };
  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = chosen.length > 0 && chosen.length < ids.length;
    }
  }, [chosen.length, ids.length]);

  const checkbox = 'h-5 w-5';

  return (
    <div className={className}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse" aria-label="Data table" aria-busy={loading}>
          <thead>
            <tr>
              {selectable && (
                <th className="px-3 py-3 w-12">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={ids.length > 0 && chosen.length === ids.length}
                    onChange={e => select(e.target.checked ? ids : [])}
                    className={checkbox}
                    aria-label="Select all rows"
                  />
                </th>
              )}
              {columns.map(col => (
                <th
                  key={col.key}
                  scope="col"
                  style={{ width: col.width }}
                  aria-sort={sort?.key === col.key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={`border-b-[1.5px] border-ink/70 px-3 pb-3 pt-1 text-sm font-semibold text-muted ${alignClass(col.align)} ${col.className || ''}`}
                >
                  {col.sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-ink rounded"
                    >
                      {col.header}
                      <span aria-hidden="true">
                        {sort?.key !== col.key ? <ChevronsUpDown size={14} className="text-muted" />
                          : sort.direction === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </span>
                    </button>
                  ) : col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading
              ? Array.from({ length: loadingRows }).map((_, i) => (
                <tr key={i}>
                  {selectable && <td />}
                  {columns.map(col => (
                    <td key={col.key} className="px-3 py-3"><Skeleton className="h-4 w-3/4" /></td>
                  ))}
                </tr>
              ))
              : rows.map((row, index) => {
                const id = keyAccessor(row);
                const isSelected = selected.has(id);
                return (
                  <tr
                    key={id}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`${isSelected ? 'bg-sage/30' : striped && index % 2 === 1 ? 'bg-sage/20' : ''} ${hoverable && !isSelected ? 'hover:bg-sage/20' : ''} ${onRowClick ? 'cursor-pointer' : ''}`}
                  >
                    {selectable && (
                      <td className="px-3 py-3" onClick={e => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={e => select(e.target.checked ? [...chosen, id] : chosen.filter(c => c !== id))}
                          className={checkbox}
                          aria-label={`Select row ${index + 1}`}
                        />
                      </td>
                    )}
                    {columns.map(col => (
                      <td
                        key={col.key}
                        className={`px-3 py-3.5 align-middle ${alignClass(col.align)} ${col.sticky ? 'sticky left-0 z-10 bg-paper' : ''} ${col.className || ''}`}
                      >
                        {col.accessor(row)}
                      </td>
                    ))}
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      {!loading && data.length === 0 && (
        <EmptyState
          title={emptyState?.title || 'No data available'}
          message={emptyState?.message || 'There are no items to display.'}
          action={emptyState?.action}
        />
      )}
      {!loading && pageSize && data.length > 0 && (
        <div className="flex items-center justify-between gap-3 px-3 py-3 border-t border-line text-sm text-muted">
          <span>
            {current * pageSize + 1}–{current * pageSize + rows.length} of {sorted.length}
          </span>
          {pages > 1 && (
            <span className="flex items-center gap-2">
              <button type="button" onClick={() => setPage(current - 1)} disabled={current === 0}
                className="btn btn-sm">Previous</button>
              <span>Page {current + 1} of {pages}</span>
              <button type="button" onClick={() => setPage(current + 1)} disabled={current === pages - 1}
                className="btn btn-sm">Next</button>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
