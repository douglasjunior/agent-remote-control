import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';

import { PreviewBar } from './preview-bar.js';
import type { PreviewPage } from './use-preview-page.js';


const CHOICE = { value: 'shop', label: 'shop', name: 'shop', group: 'project', target: { project: 'shop' } } as const;

function fakePage(overrides: Partial<PreviewPage> = {}): PreviewPage {
  return { frame: { current: null }, path: '/cart', canGoBack: true, loads: 0, goTo: rs.fn(), reload: rs.fn(), back: rs.fn(), ...overrides };
}

function setup(props: Partial<ComponentProps<typeof PreviewBar>> = {}) {
  const user = userEvent.setup();
  const connection = new FakeServerConnection();
  const page = fakePage();
  const bar = (changes: Partial<ComponentProps<typeof PreviewBar>>) => (
    <ConnectionProvider connection={connection}>
      <PreviewBar
        choices={[CHOICE]}
        choice={CHOICE}
        onSelect={() => undefined}
        previews={[{ name: 'web', bundled: true }]}
        service="web"
        onSelectService={() => undefined}
        page={page}
        running
        {...changes}
      />
    </ConnectionProvider>
  );
  const { rerender } = render(bar(props));
  return { user, page, rerender: (changes: Partial<ComponentProps<typeof PreviewBar>>) => rerender(bar({ ...props, ...changes })) };
}

const address = () => screen.getByRole('textbox', { name: 'Page address' });

describe('PreviewBar', () => {
  it('should offer the page controls only while the preview runs', () => {
    setup({ running: false });

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload the page' })).not.toBeInTheDocument();
  });

  it('should go back and reload the page', async () => {
    const { user, page } = setup();

    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(screen.getByRole('button', { name: 'Reload the page' }));

    expect(page.back).toHaveBeenCalledTimes(1);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it('should disable Back until the page has an earlier entry', () => {
    setup({ page: fakePage({ canGoBack: false }) });

    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  });

  it('should follow the address of the page', () => {
    const { rerender } = setup();
    expect(address()).toHaveValue('/cart');

    rerender({ page: fakePage({ path: '/pay' }) });

    expect(address()).toHaveValue('/pay');
  });

  it('should keep what is being typed while the page moves, and load its path on Enter', async () => {
    const { user, page, rerender } = setup();

    await user.clear(address());
    await user.type(address(), 'https://other.example/orders?q=1');
    rerender({ page: { ...page, path: '/moved' } });
    expect(address()).toHaveValue('https://other.example/orders?q=1');
    await user.keyboard('{Enter}');

    expect(page.goTo).toHaveBeenCalledWith('/orders?q=1');
    expect(address()).toHaveValue('/moved');
  });

  it('should load the address shown again on Enter', async () => {
    const { user, page } = setup();

    await user.type(address(), '{Enter}', { initialSelectionStart: 0, initialSelectionEnd: 5 });

    expect(page.goTo).toHaveBeenCalledWith('/cart');
  });

  it.each([
    ['Escape', async (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    ['leaving the field', async (user: ReturnType<typeof userEvent.setup>) => user.tab()],
  ])('should drop what was typed on %s', async (_name, drop) => {
    const { user, page } = setup();
    await user.clear(address());
    await user.type(address(), '/typed');

    await drop(user);

    expect(address()).toHaveValue('/cart');
    expect(page.goTo).not.toHaveBeenCalled();
  });

  it.each([
    ['the project has no recorded preview', { previews: [] }],
    ['nothing is chosen', { choice: null }],
  ])('should offer no menu when %s', (_name, props) => {
    setup(props);

    expect(screen.queryByRole('button', { name: 'More preview options' })).not.toBeInTheDocument();
  });

  it.each([
    ['marks', true, ['store', 'adminLive reload']],
    ['does not mark', false, ['store', 'admin']],
  ])('should list every app, and say which open with live reload when the panel %s them', async (_name, marksLive, options) => {
    const { user } = setup({ marksLive, service: 'store', previews: [{ name: 'store', bundled: true }, { name: 'admin', bundled: false }] });

    await user.click(screen.getByRole('combobox', { name: 'Preview app' }));

    expect((await screen.findAllByRole('option')).map(option => option.textContent)).toEqual(options);
  });

  it('should offer only the items it is given until the project has a recorded preview', async () => {
    const { user } = setup({ previews: [], menuItems: <div role="menuitem">Extra</div> });

    await user.click(screen.getByRole('button', { name: 'More preview options' }));

    expect((await screen.findAllByRole('menuitem')).map(item => item.textContent)).toEqual(['Extra']);
  });

  it('should end the menu with the items it is given', async () => {
    const { user } = setup({ menuItems: <div role="menuitem">Extra</div> });

    await user.click(screen.getByRole('button', { name: 'More preview options' }));

    expect((await screen.findAllByRole('menuitem')).map(item => item.textContent)).toEqual(['Preview commands', 'Variables', 'Extra']);
  });
});
