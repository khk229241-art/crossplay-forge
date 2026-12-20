const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let serverProcess;
function createWindow() {
  const win = new BrowserWindow({ width: 1100, height: 760, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.loadFile('index.html');
}
ipcMain.handle('server:start', () => {
  if (serverProcess) return { running: true };
  const pack = path.resolve(__dirname, '../../server-pack');
  serverProcess = spawn('cmd.exe', ['/c', 'start-server.bat'], { cwd: pack, windowsHide: true });
  serverProcess.once('exit', () => { serverProcess = undefined; });
  return { running: true };
});
ipcMain.handle('server:stop', () => { if (serverProcess) { serverProcess.kill(); serverProcess = undefined; } return { running: false }; });
ipcMain.handle('server:status', () => ({ running: Boolean(serverProcess) }));
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
