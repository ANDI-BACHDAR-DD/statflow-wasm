"use client";

import { elementScroll, observeElementOffset, observeElementRect, useVirtualizer, type Virtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spark } from "@/components/workspace/spark";
import { SCALE_TEXT } from "@/components/workspace/variable-table";
import { startEngine } from "@/lib/engine/client";
import type { Cleaned } from "@/lib/engine/run";
import type { Row } from "@/lib/engine/sql";
import { cn, formatCount } from "@/lib/utils";

const [ROW, HEAD, NUMBER, PAGE] = [32, 104, 68, 100];
/** Browsers stop at an element of roughly 17 million pixels (Firefox). A million rows would need 32 million. */
const TALLEST = 12_000_000;

/** The pages of rows that were read, for one run of the recipe. */
type Pages = { version: number; rows: Map<number, Row[]> };

/**
 * The cleaned data. Only the cells in view exist, and only their rows are read from the database, so a million rows scroll
 * like a hundred. Above TALLEST the scroll bar covers more than one row for each pixel.
 */
export function DataGrid({ cleaned, version }: { cleaned: Cleaned; version: number }) {
  const { variables, rowCount } = cleaned;
  const scroller = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<Pages>({ version, rows: new Map() });
  const full = rowCount * ROW;
  const tall = Math.min(full, TALLEST);
  /** Pixels of data for one pixel of scrolling. */
  const ratio = useCallback((element: Element) => {
    const view = element.clientHeight - HEAD;
    return full > TALLEST ? (full - view) / (tall - view) : 1;
  }, [full, tall]);

  // eslint-disable-next-line react-hooks/incompatible-library -- the grid is not memoized, which is what the rule asks for
  const down = useVirtualizer({
    count: rowCount, estimateSize: () => ROW, overscan: 8, getScrollElement: () => scroller.current,
    observeElementRect: (v: Virtualizer<HTMLDivElement, Element>, tell) => observeElementRect(v, (rect) => tell({ ...rect, height: Math.max(rect.height - HEAD, ROW) })),
    observeElementOffset: (v: Virtualizer<HTMLDivElement, Element>, tell) => observeElementOffset(v, (offset, moving) => tell(offset * (v.scrollElement ? ratio(v.scrollElement) : 1), moving)),
    scrollToFn: (offset, options, v: Virtualizer<HTMLDivElement, Element>) => elementScroll(offset / (v.scrollElement ? ratio(v.scrollElement) : 1), options, v),
  });
  const across = useVirtualizer({ horizontal: true, count: variables.length, estimateSize: (i) => widthOf(variables[i]!), overscan: 3, getScrollElement: () => scroller.current });
  // The widths change with the variables, and the virtualizer remembers the old ones.
  const names = variables.map((v) => v.name).join("\u0000");
  useEffect(() => across.measure(), [across, names]);

  const rows = down.getVirtualItems();
  const columns = across.getVirtualItems();
  const [first, last] = [Math.floor((rows[0]?.index ?? 0) / PAGE), Math.floor((rows.at(-1)?.index ?? 0) / PAGE)];
  const wanted = useRef({ first, last, version });
  const reading = useRef(false);

  useEffect(() => {
    wanted.current = { first, last, version };
    if (reading.current || !rowCount) return;
    reading.current = true;
    // One page after the other, and always one that is in view now: whoever drags the bar does not wait for what flew past.
    void (async () => {
      try {
        const db = await startEngine();
        let have: Pages = pages.version === version ? pages : { version, rows: new Map() };
        for (;;) {
          const now = wanted.current;
          if (have.version !== now.version) have = { version: now.version, rows: new Map() };
          const next = Array.from({ length: now.last - now.first + 1 }, (_, i) => now.first + i).find((p) => !have.rows.has(p));
          if (next === undefined) break;
          const found = await db.rows(`select * exclude (_at) from cleaned where _at between ${next * PAGE} and ${next * PAGE + PAGE - 1} order by _at`);
          const kept = [...have.rows].filter(([p]) => Math.abs(p - next) < 40);
          have = { version: have.version, rows: new Map([...kept, [next, found]]) };
          setPages(have);
        }
      } finally {
        reading.current = false;
      }
    })();
  }, [first, last, version, rowCount, pages]);

  const offset = down.scrollOffset ?? 0;
  const shift = full > TALLEST && scroller.current ? offset / ratio(scroller.current) - offset : 0;
  const width = NUMBER + across.getTotalSize();
  return (
    <div ref={scroller} role="table" aria-label="Data after cleaning" aria-rowcount={rowCount + 1} aria-colcount={variables.length + 1} tabIndex={0} style={{ height: `min(70vh, 46rem, ${HEAD + rowCount * ROW + 18}px)` }} className="relative min-h-56 overflow-auto rounded border bg-paper text-sm">
      <div role="row" aria-rowindex={1} className="sticky top-0 z-20 border-b-2 border-ink bg-paper" style={{ width, height: HEAD }}>
        <div role="columnheader" className="sticky left-0 z-10 flex h-full items-end border-r bg-paper px-2 pb-2 text-muted" style={{ width: NUMBER }}>Row</div>
        {columns.map(({ index, start, size }) => {
          const v = variables[index]!;
          return (
            <div key={v.name} role="columnheader" aria-colindex={index + 2} title={v.label} className="absolute top-0 flex h-full flex-col justify-end border-r px-3 pb-2" style={{ left: NUMBER + start, width: size }}>
              {v.role !== "ID" && <Spark summary={v.summary} className="mb-1.5 h-7 w-full" />}
              <span className="truncate text-base font-semibold">{v.name}</span>
              <span className="truncate text-muted">{v.role === "ID" ? "Identifier" : SCALE_TEXT[v.scale]}{v.summary.missing > 0 && `, ${formatCount(v.summary.missing)} missing`}</span>
            </div>
          );
        })}
      </div>
      <div className="relative" style={{ width, height: tall }}>
        {rows.map(({ index, start }) => {
          const row = pages.version === version ? pages.rows.get(Math.floor(index / PAGE))?.[index % PAGE] : undefined;
          return (
            <div key={index} role="row" aria-rowindex={index + 2} className="absolute top-0 left-0 border-b" style={{ width, height: ROW, transform: `translateY(${start + shift}px)` }}>
              <div role="rowheader" className="num sticky left-0 z-10 flex h-full items-center border-r bg-paper px-2 text-muted" style={{ width: NUMBER }}>{row ? formatCount(Number(row._row) + 1) : ""}</div>
              {columns.map(({ index: c, start: left, size }) => {
                const v = variables[c]!;
                const value = row?.[v.name];
                return (
                  <div key={v.name} role="cell" aria-colindex={c + 2} className={cn("num absolute top-0 flex h-full items-center border-r px-3", v.type !== "VARCHAR" && "justify-end")} style={{ left: NUMBER + left, width: size }}>
                    {row && (value === null || value === undefined ? <span className="rounded-sm bg-warn-soft px-1.5 text-xs leading-5 text-warn">missing</span> : <span className="truncate">{typeof value === "number" ? show(value, v.type === "INTEGER") : value}</span>)}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const widthOf = (v: Cleaned["variables"][number]) => {
  const longest = Math.max(0, ...(v.summary.counts ?? []).map(([name]) => name.length));
  return Math.round(Math.min(260, Math.max(v.summary.missing ? 186 : 124, v.name.length * 9 + 26, longest * 7.5 + 28)));
};

/** Numbers as they are stored: a data view does not round. Long results of a calculation stop at six digits. */
const show = (n: number, whole: boolean) => (whole || Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(7)))).replace("-", "−");
