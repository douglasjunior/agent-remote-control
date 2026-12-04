import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useAppOutlet } from './app-outlet-context.js';


/** Places its children at the end of the app top bar, which knows nothing of them. */
export function HeaderActions({ children }: { readonly children: ReactNode }) {
  const { headerActions } = useAppOutlet();
  return headerActions === null ? null : createPortal(children, headerActions);
}
