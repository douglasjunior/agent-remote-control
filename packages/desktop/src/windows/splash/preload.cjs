// The splash page can only receive the state to draw and report which button was pressed.
const { contextBridge, ipcRenderer } = require('electron');


contextBridge.exposeInMainWorld('arcSplash', {
  onState: listener => ipcRenderer.on('splash:state', (_event, state) => listener(state)),
  act: action => ipcRenderer.send('splash:action', action),
});
