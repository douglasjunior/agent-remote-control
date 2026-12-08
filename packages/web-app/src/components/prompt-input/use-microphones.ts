import { useCallback, useEffect, useState } from 'react';

import { i18n } from '../../i18n/i18n.js';


export const MICROPHONE_STORAGE_KEY = 'arc.microphone';
export const DEFAULT_MICROPHONE_ID = '';

export type Microphone = {
  readonly id: string;
  readonly label: string;
};

const VIRTUAL_IDS = new Set(['default', 'communications']);

function readStoredId(): string {
  try {
    return localStorage.getItem(MICROPHONE_STORAGE_KEY) ?? DEFAULT_MICROPHONE_ID;
  } catch {
    return DEFAULT_MICROPHONE_ID;
  }
}

function storeId(id: string): void {
  try {
    localStorage.setItem(MICROPHONE_STORAGE_KEY, id);
  } catch {
    // Storage can be blocked; the choice then lasts until reload.
  }
}

/**
 * The audio inputs of the machine and the one chosen for recording (the system default until the user picks
 * another). The list is read only once the menu opens (`load`), never on render: listing the devices lists the cameras
 * too, which a Windows Store app reports as camera access. Browsers hide device names until the microphone has been
 * allowed once, so `load` asks for access when it finds unnamed devices, and the list then follows devices being
 * plugged in. The chosen id is remembered and recording prefers it (`preferredId`); the menu checks the system default
 * while the remembered device is not plugged in, without forgetting the choice.
 */
export function useMicrophones() {
  const [devices, setDevices] = useState<readonly Microphone[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [storedId, setStoredId] = useState(readStoredId);

  const refresh = useCallback(async () => {
    const all = await navigator.mediaDevices.enumerateDevices();
    const inputs = all.filter(device => device.kind === 'audioinput' && !VIRTUAL_IDS.has(device.deviceId));
    setDevices(inputs.map((device, index) => ({ id: device.deviceId, label: device.label || i18n.t('microphones.fallback', { ns: 'composer', number: index + 1 }) })));
    return inputs.some(device => device.label === '');
  }, []);

  const load = useCallback(async () => {
    setLoaded(true);
    try {
      if (await refresh()) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach(track => track.stop());
        await refresh();
      }
    } catch {
      // Without access the list keeps its generic names.
    }
  }, [refresh]);

  useEffect(() => {
    // An insecure page has no media devices.
    const media = navigator.mediaDevices as MediaDevices | undefined;
    if (!loaded || !media) {
      return;
    }
    const update = () => void refresh().catch(() => undefined);
    media.addEventListener('devicechange', update);
    return () => media.removeEventListener('devicechange', update);
  }, [loaded, refresh]);

  const select = useCallback((id: string) => {
    storeId(id);
    setStoredId(id);
  }, []);

  const selectedId = devices.some(device => device.id === storedId) ? storedId : DEFAULT_MICROPHONE_ID;

  return { devices, selectedId, preferredId: storedId, select, load };
}
