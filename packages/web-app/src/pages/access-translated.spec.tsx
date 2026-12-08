import { cleanup, render, screen } from '@testing-library/react';

import { DesktopStartupScreen } from '../components/desktop/desktop-startup-screen.js';
import { hostState } from '../components/hosts/host-state.js';
import { ConnectionProvider } from '../connection/connection-context.js';
import { initializeI18n } from '../i18n/i18n.js';
import { FakeServerConnection } from '../test/fake-server-connection.js';

import { MissingTokenPage } from './missing-token-page.js';
import { RemoteLinkMissingPage } from './remote-link-missing-page.js';


describe('access screens in other languages', () => {
  it('should show the startup screen in Brazilian Portuguese', () => {
    initializeI18n('pt');
    render(<DesktopStartupScreen state={{ kind: 'error', lines: [] }} connecting={false} onAction={() => undefined} />);

    expect(screen.getByRole('heading', { name: 'O ARC não conseguiu iniciar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('should say how a host is doing in Spanish', () => {
    initializeI18n('es');

    expect(hostState({ hasToken: true }, undefined).label).toBe('Conectando…');
    expect(hostState({ hasToken: false }, undefined).label).toBe('Requiere iniciar sesión');
  });

  it('should keep the product name and the banner title of the token pages untranslated', () => {
    initializeI18n('pt');
    render(<RemoteLinkMissingPage />);
    expect(screen.getByText(/Agent Remote Control/)).toBeInTheDocument();
    cleanup();

    render(<ConnectionProvider connection={new FakeServerConnection()}><MissingTokenPage /></ConnectionProvider>);
    expect(screen.getByText(/"Access token"/)).toBeInTheDocument();
  });

  it('should ask for the access token in Spanish', () => {
    initializeI18n('es');
    render(<ConnectionProvider connection={new FakeServerConnection()}><MissingTokenPage /></ConnectionProvider>);

    expect(screen.getByLabelText('Token de acceso')).toBeInTheDocument();
  });
});
