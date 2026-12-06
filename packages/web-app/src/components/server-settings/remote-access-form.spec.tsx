import { act, render } from '@testing-library/react';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';

import { RemoteAccessForm } from './remote-access-form.js';


function renderForm(onSavingChange: (saving: boolean) => void) {
  const connection = new FakeServerConnection();
  const view = render(
    <ConnectionProvider connection={connection}>
      <RemoteAccessForm id="form" typed="https://arc.example.com" onType={() => undefined} onSettled={() => undefined} onSavingChange={onSavingChange} />
    </ConnectionProvider>,
  );
  act(() => connection.emitStatus('open'));
  return view;
}

describe('RemoteAccessForm', () => {
  it('should report the save as ended when the form goes away while it is saving', () => {
    const onSavingChange = rs.fn();
    const { unmount, container } = renderForm(onSavingChange);
    act(() => container.querySelector('form')!.requestSubmit());
    expect(onSavingChange).toHaveBeenLastCalledWith(true);

    unmount();

    expect(onSavingChange).toHaveBeenLastCalledWith(false);
  });

  it('should report nothing on going away when no save is pending', () => {
    const onSavingChange = rs.fn();
    const { unmount } = renderForm(onSavingChange);

    unmount();

    expect(onSavingChange).not.toHaveBeenCalled();
  });
});
