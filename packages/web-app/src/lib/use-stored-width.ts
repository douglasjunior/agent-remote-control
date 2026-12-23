import { useCallback, useState } from 'react';


function readWidth(key: string): number | null {
  try {
    const width = Number(localStorage.getItem(key));
    return Number.isFinite(width) && width > 0 ? width : null;
  } catch {
    return null;
  }
}

/** The width in px a person gave a panel, kept in `localStorage`; `null` is the panel's default width. */
export function useStoredWidth(key: string): readonly [number | null, (width: number | null) => void] {
  const [width, setWidth] = useState(() => readWidth(key));
  const update = useCallback((next: number | null) => {
    setWidth(next);
    try {
      if (next === null) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, String(next));
      }
    } catch {
      // Storage can be blocked (private windows); the width then lasts until reload.
    }
  }, [key]);
  return [width, update];
}
