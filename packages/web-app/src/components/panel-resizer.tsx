import { type KeyboardEvent, type PointerEvent, useRef } from 'react';

import type { PanelWidth } from '../lib/side-panel-room.js';
import { cn } from '../lib/utils.js';


const KEY_STEP = 16;

/**
 * The divider on the `edge` of a panel that faces the page, to drag or to move with the left and right arrow keys; a
 * double click asks for the default width (`null`). The divider captures the pointer, because an iframe under it, such
 * as the preview, would otherwise take the events of the drag.
 */
export function PanelResizer({ edge, label, controls, placement, onResize }: {
  readonly edge: 'left' | 'right';
  readonly label: string;
  /** The id of the panel. */
  readonly controls: string;
  readonly placement: PanelWidth;
  readonly onResize: (width: number | null) => void;
}) {
  const drag = useRef<{ readonly x: number; readonly width: number } | null>(null);
  const { width, min, max } = placement;
  /** Moves the divider `distance` px to the right of where it was with the panel at `from`. */
  const move = (from: number, distance: number) => {
    const next = edge === 'right' ? from + distance : from - distance;
    onResize(Math.round(Math.min(Math.max(next, min), max)));
  };

  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button === 0) {
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { x: event.clientX, width };
    }
  };
  const step = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      move(width, event.key === 'ArrowLeft' ? -KEY_STEP : KEY_STEP);
    }
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-controls={controls}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      onPointerDown={start}
      onPointerMove={event => drag.current !== null && move(drag.current.width, event.clientX - drag.current.x)}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onDoubleClick={() => onResize(null)}
      onKeyDown={step}
      className={cn(
        'absolute inset-y-0 z-20 w-2 cursor-col-resize touch-none outline-none select-none pointer-coarse:w-5',
        'after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:transition-colors hover:after:bg-ring focus-visible:after:bg-ring active:after:bg-ring',
        edge === 'left' ? 'left-0 -translate-x-1/2' : 'right-0 translate-x-1/2',
      )}
    />
  );
}
