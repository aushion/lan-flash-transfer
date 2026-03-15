const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const { startServer } = require('../server');

let mainWindow = null;
let httpServer = null;

async function createMainWindow() {
  const { server, port } = await startServer({ port: 0, host: '127.0.0.1', log: false });
  httpServer = server;

  mainWindow = new BrowserWindow({
    width: 1024,
    height: 760,
    minWidth: 720,
    minHeight: 560,
    backgroundColor: '#0a0a0a',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const appUrl = `http://127.0.0.1:${port}`;
  await mainWindow.loadURL(appUrl);

  if (!app.isPackaged) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }
}

app.whenReady().then(async () => {
  try {
    await createMainWindow();
  } catch (err) {
    dialog.showErrorBox('LAN Drop', `启动失败: ${err.message}`);
    app.quit();
    return;
  }

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (httpServer) {
    try {
      httpServer.close();
    } catch (_) {}
    httpServer = null;
  }
});
