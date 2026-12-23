import type { SettingView } from '@agent-remote-control/protocol/settings';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { LANGUAGE_STORAGE_KEY } from '../../i18n/language.js';
import { renderApp } from '../../test/render-app.js';
import { stubWideHub } from '../../test/wide-hub.js';


const agentLanguage = (value: string): SettingView => (
  { key: 'USER_LANGUAGE', group: 'general', apply: 'live', envOnly: false, source: 'default', kind: 'text', value, defaultValue: 'English' }
);

function openGeneral(settings: SettingView[] = [agentLanguage('English')]) {
  const app = renderApp('/settings/general');
  act(() => app.connection.emitEvent({ type: 'settings', settings }));
  return app;
}

stubWideHub();

describe('UiLanguageField', () => {
  it('should switch the interface to the chosen language and keep the choice on the device', async () => {
    const user = userEvent.setup();
    openGeneral();

    await user.click(screen.getByRole('combobox', { name: 'Interface language' }));
    await user.click(await screen.findByRole('option', { name: 'Português (Brasil)' }));

    expect(screen.getByRole('combobox', { name: 'Idioma da interface' })).toHaveTextContent('Português (Brasil)');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('pt');
    expect(document.documentElement.lang).toBe('pt');
  });

  it('should offer to write to the person in the chosen language and leave the setting to the save bar', async () => {
    const user = userEvent.setup();
    openGeneral([agentLanguage('English')]);

    await user.click(screen.getByRole('combobox', { name: 'Interface language' }));
    await user.click(await screen.findByRole('option', { name: 'Español' }));
    expect(screen.getByText('Ahora los agentes te escriben en inglés.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Que me escriban también en español' }));

    expect(screen.queryByRole('button', { name: 'Que me escriban también en español' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /agente/i })).toHaveValue('Español');
  });

  it('should not offer it when the agents already write in that language', () => {
    openGeneral([agentLanguage('English')]);
    expect(screen.queryByRole('button', { name: /Write to me in/ })).not.toBeInTheDocument();
  });

  it.each(['Brazilian Portuguese', 'Portuguese', 'pt', 'português'])('should not offer it when the agents write in %s under a Portuguese interface', async (name) => {
    const user = userEvent.setup();
    openGeneral([agentLanguage(name)]);

    await user.click(screen.getByRole('combobox', { name: 'Interface language' }));
    await user.click(await screen.findByRole('option', { name: 'Português (Brasil)' }));

    expect(screen.getByRole('combobox', { name: 'Idioma da interface' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /português/i })).not.toBeInTheDocument();
  });

  it('should offer it without a hint while the agent language is empty', () => {
    openGeneral([agentLanguage('')]);
    expect(screen.getByRole('button', { name: 'Write to me in English too' })).toBeInTheDocument();
    expect(screen.queryByText(/Agents currently write/)).not.toBeInTheDocument();
  });

  it('should show only the choice while the settings load', () => {
    renderApp('/settings/general');
    expect(screen.getByRole('combobox', { name: 'Interface language' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Write to me in/ })).not.toBeInTheDocument();
  });
});
