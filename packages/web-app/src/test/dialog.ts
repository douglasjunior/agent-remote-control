import { screen, waitFor } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';


/** Closes the open dialog with Escape, which reaches it once it has taken the focus. */
export async function closeDialogWithEscape(user: UserEvent): Promise<void> {
  const dialog = screen.getByRole('dialog');
  await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}
