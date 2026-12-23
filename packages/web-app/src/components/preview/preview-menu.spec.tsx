import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';
import { chooseFromPreviewMenu, openPreviewMenu } from '../../test/preview-menu.js';

import { PreviewMenu } from './preview-menu.js';


function setup() {
  const user = userEvent.setup();
  const connection = new FakeServerConnection();
  render(
    <ConnectionProvider connection={connection}>
      <PreviewMenu project="shop" configured />
    </ConnectionProvider>,
  );
  act(() => connection.emitStatus('open'));
  return { user, connection };
}

describe('PreviewMenu', () => {
  it.each([
    ['Preview commands', 'project.preview.get'],
    ['Variables', 'project.variables.get'],
  ])('should open the %s of the project and close them', async (name, command) => {
    const { user, connection } = setup();

    await chooseFromPreviewMenu(user, document.body, name);

    expect(screen.getByRole('dialog', { name })).toBeInTheDocument();
    expect(connection.sent).toContainEqual(expect.objectContaining({ type: command, project: 'shop' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should say on the trigger and on the item that a variable has no value', async () => {
    const { user, connection } = setup();
    expect(screen.getByRole('button', { name: 'More preview options' })).toBeInTheDocument();

    act(() => connection.emitEvent({ type: 'project.variables.changed', project: 'shop', missing: true }));
    expect(screen.getByRole('button', { name: 'More preview options (a variable has no value)' })).toBeInTheDocument();
    await openPreviewMenu(user, document.body);

    expect(screen.getByRole('menuitem', { name: 'Variables (a key has no value)' })).toBeInTheDocument();
  });
});
