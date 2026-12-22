const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');

let serverProcess;
let window;
const log = (message) => window?.webContents.send('server:log', String(message));
function createWindow() {
  const win = new BrowserWindow({ width: 1100, height: 760, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  window = win;
  win.on('closed', () => { window = undefined; });
  win.loadFile(path.join(__dirname, 'index.html'));
}
ipcMain.handle('server:start', () => {
  if (serverProcess) return { running: true };
  const source = app.isPackaged ? path.join(process.resourcesPath, 'server-pack') : path.resolve(__dirname, '../../legacy/crossplay-forge-server-pack');
  const pack = path.join(app.getPath('userData'), 'server');
  if (!fs.existsSync(pack)) fs.cpSync(source, pack, { recursive: true });
  serverProcess = spawn('cmd.exe', ['/c', 'start-server.bat'], { cwd: pack, windowsHide: true });
  serverProcess.stdout.on('data', log);
  serverProcess.stderr.on('data', log);
  serverProcess.on('error', (error) => { log(error.message); serverProcess = undefined; });
  serverProcess.once('exit', () => { serverProcess = undefined; log('서버가 종료되었습니다.'); });
  return { running: true };
});
ipcMain.handle('server:stop', () => { if (serverProcess?.stdin.writable) serverProcess.stdin.write('stop\n'); return { running: Boolean(serverProcess) }; });
ipcMain.handle('server:status', () => ({ running: Boolean(serverProcess) }));
ipcMain.handle('mods:analyze', async () => {
  const picked = await dialog.showOpenDialog({ properties: ['openDirectory'] });
  if (picked.canceled) return [];
  return fs.readdirSync(picked.filePaths[0]).map((name) => {
    const ext = path.extname(name).toLowerCase();
    const convertible = ['.mcpack', '.mcaddon', '.zip'].includes(ext);
    return { name, status: convertible ? '변환 또는 설치 가능' : ext === '.jar' ? 'Java 전용 모드: 직접 실행 불가' : '지원되지 않는 형식' };
  });
});
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
