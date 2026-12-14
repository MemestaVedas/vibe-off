import * as stylex from '@stylexjs/stylex';
import { useVirtualizer } from '@tanstack/react-virtual';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';

import Scrollable from '../elements/Scrollable';

type Props<T> = {
  items: readonly T[];
  getKey: (item: T) => string;
  minColumnWidth: number;
  columnGap: number;
  rowGap: number;
  estimateRowHeight: (colWidth: number) => number;
  paddingInline?: number;
  paddingTop?: number;
  paddingBottom?: number;
  renderItem: (item: T) => React.ReactNode;
};

/**
 * Virtualized responsive CSS-grid container that renders only visible rows
 * inside `Scrollable`, keeping multi-thousand-item collection grids smooth.
 */
export default function VirtualizedGrid<T>({
  items,
  getKey,
  minColumnWidth,
  columnGap,
  rowGap,
  estimateRowHeight,
  paddingInline = 24,
  paddingTop = 4,
  paddingBottom = 28,
  renderItem,
}: Props<T>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(960);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = el.clientWidth;
      if (next > 0) {
        setContainerWidth(next);
      }
    };

    updateWidth();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { columns, colWidth, rowHeight, rowCount } = useMemo(() => {
    const innerWidth = Math.max(
      minColumnWidth,
      containerWidth - paddingInline * 2,
    );
    const cols = Math.max(
      1,
      Math.floor((innerWidth + columnGap) / (minColumnWidth + columnGap)),
    );
    const width = Math.max(
      minColumnWidth,
      (innerWidth - columnGap * (cols - 1)) / cols,
    );
    const itemHeight = Math.max(40, Math.round(estimateRowHeight(width)));
    const count = Math.ceil(items.length / cols);
    return {
      columns: cols,
      colWidth: width,
      rowHeight: itemHeight + rowGap,
      rowCount: count,
    };
  }, [
    containerWidth,
    paddingInline,
    minColumnWidth,
    columnGap,
    rowGap,
    estimateRowHeight,
    items.length,
  ]);

  const virtualizer = useVirtualizer({
    count: rowCount,
    overscan: 3,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    paddingStart: paddingTop,
    paddingEnd: paddingBottom,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [virtualizer, rowHeight, columns]);

  const virtualRows = virtualizer.getVirtualItems();

  return (
    <Scrollable ref={scrollRef}>
      <div
        {...stylex.props(styles.canvas)}
        style={{
          height: `${virtualizer.getTotalSize()}px`,
        }}
      >
        {virtualRows.map((vRow) => {
          const start = vRow.index * columns;
          const rowItems = items.slice(start, start + columns);
          return (
            <div
              key={vRow.key}
              {...stylex.props(styles.row)}
              style={{
                top: `${vRow.start}px`,
                left: `${paddingInline}px`,
                right: `${paddingInline}px`,
                height: `${rowHeight - rowGap}px`,
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                columnGap: `${columnGap}px`,
              }}
            >
              {rowItems.map((item) => (
                <div
                  key={getKey(item)}
                  {...stylex.props(styles.cell)}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    maxWidth: `${Math.ceil(colWidth + 4)}px`,
                  }}
                >
                  {renderItem(item)}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </Scrollable>
  );
}

const styles = stylex.create({
  canvas: {
    position: 'relative',
    width: '100%',
  },
  row: {
    position: 'absolute',
    display: 'grid',
    alignItems: 'stretch',
  },
  cell: {
    minWidth: 0,
  },
});
