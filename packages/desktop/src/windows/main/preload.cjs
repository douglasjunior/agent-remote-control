// The renderer's only bridge to the app. A sandboxed preload loads no module of the app, so the channel names of
// `@agent-remote-control/protocol/desktop-api` are repeated here (`preload.spec.ts` checks they match); `IArcDesktopApi`
// there describes what is exposed.
const { contextBridge, ipcRenderer } = require('electron');


const init = ipcRenderer.sendSync('desktop:init');

function subscribe(channel, listener) {
  const handler = (_event, value) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

if (init) {
  let address = init.address;
  let update = init.update;
  let startup = init.startup;
  let language = init.language;
  subscribe('desktop:address', (value) => {
    address = value;
  });
  subscribe('desktop:update', (value) => {
    update = value;
  });
  subscribe('desktop:startup', (value) => {
    startup = value;
  });
  // The development menu's "Toggle React Grab": the renderer reads the flag when it starts.
  subscribe('desktop:toggle-react-grab', () => {
    const key = 'arc:react-grab-disabled';
    if (localStorage.getItem(key) === '1') {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, '1');
    }
    location.reload();
  });

  contextBridge.exposeInMainWorld('arcDesktop', {
    address: () => address,
    onAddressChange: listener => subscribe('desktop:address', listener),
    onNavigate: listener => subscribe('desktop:navigate', listener),
    onShare: listener => subscribe('desktop:share', listener),
    updateState: () => update,
    onUpdateState: listener => subscribe('desktop:update', listener),
    startupState: () => startup,
    onStartupState: listener => subscribe('desktop:startup', listener),
    startupAction: action => ipcRenderer.send('desktop:startup-action', action),
    installUpdate: () => ipcRenderer.send('desktop:install-update'),
    changeSetting: key => ipcRenderer.send('desktop:change-setting', key),
    reportConnected: () => ipcRenderer.send('desktop:connected'),
    language: () => language,
    setLanguage: (next) => {
      language = next;
      ipcRenderer.send('desktop:language', next);
    },
    platform: () => init.platform,
    microphone: () => ipcRenderer.invoke('desktop:microphone'),
    openMicrophoneSettings: () => ipcRenderer.send('desktop:microphone-settings'),
  });
}
