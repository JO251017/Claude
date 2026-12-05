'use strict';
// 서버를 앱 안에서 직접 실행하고, 창은 그 서버(127.0.0.1)를 보여줍니다. 데이터는 앱 사용자 폴더에 저장됩니다.
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');

process.env.DATA_DIR = path.join(app.getPath('userData'), 'data');
process.env.HOST = '127.0.0.1';
const { server } = require('./app/server.js');

function listen(port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server.address().port));
  });
}
async function start() {
  let port;
  try { port = await listen(3000); } catch (e) { port = await listen(0); } // 3000번이 사용 중이면 빈 포트 사용
  const origin = `http://127.0.0.1:${port}`;
  const win = new BrowserWindow({ width: 1280, height: 860, minWidth: 900, minHeight: 600, title: 'ANOR STUDIO.', webPreferences: { contextIsolation: true, sandbox: true } });
  win.loadURL(origin);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(origin)) return { action: 'allow' };
    shell.openExternal(url); return { action: 'deny' };
  });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) win.loadURL(origin); });
}
app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
  start().catch(e => { dialog.showErrorBox('시작하지 못했어요', String(e && e.message || e)); app.quit(); });
});
app.on('window-all-closed', () => app.quit());
