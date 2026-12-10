import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderApp } from '../../test/render-app.js';
import { stubWideHub } from '../../test/wide-hub.js';


stubWideHub();

describe('ThemeField', () => {
  it('should change the theme of the interface from General and keep it on the device', async () => {
    const user = userEvent.setup();
    const app = renderApp('/settings/general');
    act(() => app.connection.emitEvent({ type: 'settings', settings: [] }));

    await user.click(screen.getByRole('combobox', { name: 'Theme' }));
    await user.click(await screen.findByRole('option', { name: 'Dark' }));

    expect(screen.getByRole('combobox', { name: 'Theme' })).toHaveTextContent('Dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem('arc.theme')).toBe('dark');
  });
});
