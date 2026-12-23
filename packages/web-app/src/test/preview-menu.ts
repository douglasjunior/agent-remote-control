import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';


/** Opens the menu of the preview bar found in `scope`. */
export async function openPreviewMenu(user: UserEvent, scope: HTMLElement): Promise<void> {
  await user.click(within(scope).getByRole('button', { name: /^More preview options/ }));
  await screen.findByRole('menu');
}

/** Opens the menu of the preview bar found in `scope` and picks one of its items. */
export async function chooseFromPreviewMenu(user: UserEvent, scope: HTMLElement, name: string | RegExp, role = 'menuitem'): Promise<void> {
  await openPreviewMenu(user, scope);
  await user.click(screen.getByRole(role, { name }));
}
