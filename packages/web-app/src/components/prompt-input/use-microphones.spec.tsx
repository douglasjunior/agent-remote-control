import { act, renderHook, waitFor } from '@testing-library/react';

import { audioInput, FakeMediaDevices } from '../../test/fake-media-devices.js';

import { MICROPHONE_STORAGE_KEY, useMicrophones } from './use-microphones.js';


let media: FakeMediaDevices;

beforeEach(() => {
  media = new FakeMediaDevices();
  media.devices = [
    audioInput('default', 'Default - Headset'),
    audioInput('communications', 'Communications - Headset'),
    audioInput('a', 'Headset'),
    audioInput('b', 'Desk mic'),
  ];
  media.install();
  localStorage.clear();
});

afterEach(() => {
  FakeMediaDevices.uninstall();
  rs.restoreAllMocks();
});

/** Renders the hook and opens its menu, which reads the device list. */
async function loaded() {
  const hook = renderHook(() => useMicrophones());
  await act(() => hook.result.current.load());
  return hook;
}

describe('useMicrophones', () => {
  it('should not touch the media devices before the menu opens', () => {
    localStorage.setItem(MICROPHONE_STORAGE_KEY, 'b');
    const listen = rs.spyOn(media, 'addEventListener');

    const { result } = renderHook(() => useMicrophones());

    expect(media.enumerateDevices).not.toHaveBeenCalled();
    expect(listen).not.toHaveBeenCalled();
    expect(result.current.devices).toEqual([]);
    expect(result.current.preferredId).toBe('b');
  });

  it('should list the audio inputs without the browser virtual entries', async () => {
    media.devices.push({ deviceId: 'cam', kind: 'videoinput', label: 'Camera' });

    const { result } = await loaded();

    expect(result.current.devices).toEqual([
      { id: 'a', label: 'Headset' },
      { id: 'b', label: 'Desk mic' },
    ]);
    expect(result.current.selectedId).toBe('');
  });

  it('should remember the chosen microphone', async () => {
    const { result, unmount } = await loaded();

    act(() => result.current.select('b'));
    expect(result.current.selectedId).toBe('b');
    expect(result.current.preferredId).toBe('b');
    expect(localStorage.getItem(MICROPHONE_STORAGE_KEY)).toBe('b');

    unmount();
    const again = await loaded();
    expect(again.result.current.selectedId).toBe('b');
  });

  it('should check the default when the remembered microphone is gone, keeping the choice', async () => {
    localStorage.setItem(MICROPHONE_STORAGE_KEY, 'unplugged');

    const { result } = await loaded();

    expect(result.current.selectedId).toBe('');
    expect(result.current.preferredId).toBe('unplugged');
    expect(localStorage.getItem(MICROPHONE_STORAGE_KEY)).toBe('unplugged');
  });

  it('should ask for access to read the names of unnamed devices', async () => {
    media.devices = [audioInput('a', ''), audioInput('b', '')];
    media.getUserMedia.mockImplementationOnce(() => {
      media.grantAccess();
      return Promise.resolve({ getTracks: () => [{ stop: media.stoppedTracks }] });
    });

    const { result } = await loaded();

    expect(result.current.devices.map(device => device.label)).toEqual(['Mic a', 'Mic b']);
    expect(media.stoppedTracks).toHaveBeenCalled();
  });

  it('should not ask for access when every device is already named', async () => {
    await loaded();

    expect(media.getUserMedia).not.toHaveBeenCalled();
  });

  it('should keep generic names when access is denied', async () => {
    media.devices = [audioInput('a', '')];
    media.getUserMedia.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));

    const { result } = await loaded();

    expect(result.current.devices).toEqual([{ id: 'a', label: 'Microphone 1' }]);
  });

  it('should follow devices being plugged in once the list was read', async () => {
    const { result } = await loaded();

    act(() => media.plug(audioInput('c', 'USB mic')));

    await waitFor(() => expect(result.current.devices.map(device => device.id)).toEqual(['a', 'b', 'c']));
  });

  it('should keep the last list when a device change cannot be read', async () => {
    const { result } = await loaded();
    media.enumerateDevices.mockRejectedValueOnce(new Error('denied'));

    act(() => media.plug(audioInput('c', 'USB mic')));

    await waitFor(() => expect(media.enumerateDevices).toHaveBeenCalledTimes(2));
    expect(result.current.devices).toHaveLength(2);
  });

  it('should stop following devices after unmount', async () => {
    const remove = rs.spyOn(media, 'removeEventListener');
    const { unmount } = await loaded();

    unmount();

    expect(remove).toHaveBeenCalledWith('devicechange', expect.any(Function));
  });

  it('should survive an unreadable device list', async () => {
    media.enumerateDevices.mockRejectedValue(new Error('denied'));

    const { result } = await loaded();

    expect(result.current.devices).toEqual([]);
  });

  it('should work without media devices (insecure page)', async () => {
    FakeMediaDevices.uninstall();

    const { result } = await loaded();

    expect(result.current.devices).toEqual([]);
  });

  it('should still select when the storage is blocked', async () => {
    rs.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    rs.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = await loaded();

    act(() => result.current.select('b'));

    expect(result.current.selectedId).toBe('b');
  });
});
