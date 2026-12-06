// The renderer's only bridge to the app. A sandboxed preload loads no module of the app, so the channel names of
// `@agent-remote-control/protocol/desktop-api` are repeated here; `IArcDesktopApi` there describes what is exposed.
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
    version: init.version,
    address: () => address,
    onAddressChange: listener => subscribe('desktop:address', listener),
    onNavigate: listener => subscribe('desktop:navigate', listener),
    updateState: () => update,
    onUpdateState: listener => subscribe('desktop:update', listener),
    startupState: () => startup,
    onStartupState: listener => subscribe('desktop:startup', listener),
    startupAction: action => ipcRenderer.send('desktop:startup-action', action),
    restartToUpdate: () => ipcRenderer.send('desktop:restart-to-update'),
    openExternal: url => ipcRenderer.send('desktop:open-external', url),
    chooseFolder: startAt => ipcRenderer.invoke('desktop:choose-folder', startAt),
    reportConnected: () => ipcRenderer.send('desktop:connected'),
    language: () => language,
    setLanguage: (next) => {
      language = next;
      ipcRenderer.send('desktop:language', next);
    },
  });
}
