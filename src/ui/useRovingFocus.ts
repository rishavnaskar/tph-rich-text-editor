import { useCallback, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

/**
 * A toolbar is one tab stop, not N. Arrow keys move between its controls,
 * Home and End jump to the ends.
 */
export function useRovingFocus(count: number) {
  const [index, setIndex] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const focusAt = useCallback((next: number) => {
    setIndex(next);
    refs.current[next]?.focus();
  }, []);

  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (step !== undefined) {
        event.preventDefault();
        focusAt((index + step + count) % count);
        return;
      }
      if (event.key === 'Home') {
        event.preventDefault();
        focusAt(0);
      }
      if (event.key === 'End') {
        event.preventDefault();
        focusAt(count - 1);
      }
    },
    [count, focusAt, index],
  );

  const register = useCallback(
    (position: number) => (element: HTMLButtonElement | null) => {
      refs.current[position] = element;
    },
    [],
  );

  return {
    onKeyDown,
    register,
    tabIndexFor: (position: number) => (position === Math.min(index, count - 1) ? 0 : -1),
  };
}
