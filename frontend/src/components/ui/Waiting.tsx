import React from 'react';

/** Outlines in the places of what is coming, so nothing jumps when it arrives. */
const line = (width: string, height = 'h-4') => <div className={`skeleton ${height} ${width}`} />;
const many = (n: number, draw: (i: number) => React.ReactNode) => Array.from({ length: n }, (_, i) => <React.Fragment key={i}>{draw(i)}</React.Fragment>);
const WIDTHS = ['w-3/4', 'w-1/2', 'w-2/3'];

const figures = (n: number) => (
  <div className="grid grid-cols-2 gap-y-8 md:flex">
    {many(n, () => <div className="flex-1 border-l-[1.5px] border-sage/60 px-5">{line('w-16', 'h-12')}<div className="mt-2">{line('w-20', 'h-6')}</div></div>)}
  </div>
);
const bars = <div>{line('w-40', 'h-8')}<div className="mt-6 space-y-5">{many(5, i => <div>{line(WIDTHS[i % 3])}<div className="skeleton mt-2.5 h-2.5 !rounded-full" /></div>)}</div></div>;
const rows = (n: number, draw: (i: number) => React.ReactNode) => <div className="border-t-[1.5px] border-sage/60">{many(n, i => <div className="border-b border-line py-4">{draw(i)}</div>)}</div>;
const twoLines = (i: number) => <div className="space-y-2.5">{line(WIDTHS[i % 3], 'h-5')}{line('w-5/6')}</div>;

const SHAPES = {
  figures4: figures(4),
  figures5: figures(5),
  heading: line('w-52', 'h-9'),
  notice: <div className="skeleton h-[88px] !rounded-xl [.app_&]:!rounded-[28px]" />,
  field: <div className="h-12 rounded-xl border-[1.5px] border-line" />,
  tabs: <div className="skeleton h-11 w-64 !rounded-full" />,
  table: rows(8, i => (
    <div className="grid h-7 grid-cols-[2fr_1fr_1fr_1.4fr_1fr_64px] items-center gap-6">{many(5, k => line(WIDTHS[(i + k) % 3]))}<div className="skeleton h-7 !rounded-full" /></div>
  )),
  list: rows(6, i => <div className="grid grid-cols-[2fr_1.2fr_1fr] gap-10">{twoLines(i)}{twoLines(i + 1)}{twoLines(i + 2)}</div>),
  bars2: <div className="grid gap-x-16 gap-y-12 lg:grid-cols-2">{bars}{bars}</div>,
  bars3: <div className="grid gap-x-12 gap-y-12 lg:grid-cols-3">{bars}{bars}{bars}</div>,
  map: <div className="skeleton h-[70vh] min-h-[480px] !rounded-2xl" />,
  job: (
    <div className="grid gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      {rows(6, twoLines)}
      <div className="grid gap-8 md:grid-cols-2"><div className="skeleton aspect-[4/3] !rounded-2xl" /><div className="space-y-4">{line('w-3/4', 'h-9')}{line('w-1/2')}{line('w-full')}{line('w-5/6')}</div></div>
    </div>
  ),
  record: <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[2fr_1fr]">{rows(6, twoLines)}{rows(4, twoLines)}</div>,
  updates: <div className="space-y-3">{many(5, i => <div className="flex items-center gap-5 rounded-[28px] bg-sage/15 p-4"><div className="skeleton h-[72px] w-[72px] shrink-0 !rounded-[20px]" /><div className="flex-1">{twoLines(i)}</div></div>)}</div>,
  area: (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
      <div className="h-[290px] space-y-10 rounded-[36px] bg-sage/15 p-8">{line('w-40', 'h-7')}{line('w-32', 'h-24')}</div>
      <div className="h-[290px] space-y-7 rounded-[36px] bg-sage/15 p-8">{line('w-48', 'h-7')}{many(3, () => <div className="flex items-center gap-4"><div className="skeleton h-11 w-11" /><div className="skeleton h-3 flex-1 !rounded-full" /></div>)}</div>
    </div>
  ),
} as const;

export type Shape = keyof typeof SHAPES;

export const Outline: React.FC<{ shape: Shape[] }> = ({ shape }) => <>{shape.map((s, i) => <div key={i} aria-hidden="true">{SHAPES[s]}</div>)}</>;

/** The same for one part of a page, under a title that is already there. */
export const Waiting: React.FC<{ shape: Shape[] }> = ({ shape }) => <div role="status" aria-label="Loading" className="space-y-6"><Outline shape={shape} /></div>;
