/**
 * main.js — Electron 主进程
 * 窗口生命周期 · IPC 通信 · 系统托盘 · 原生通知 · 设置持久化
 */
const {
  app, BrowserWindow, Tray, Menu, ipcMain,
  Notification, nativeTheme, screen, nativeImage,
} = require('electron');
const path = require('path');
const fs = require('fs');

// ── 全局状态 ──────────────────────────────────────────────
let mainWindow = null;
let tray = null;
let isQuitting = false;

const settingsPath = path.join(app.getPath('userData'), 'clock-settings.json');

// ── 设置读写 ──────────────────────────────────────────────
function loadSettings() {
  try {
    if (fs.existsSync(settingsPath)) {
      return JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
    }
  } catch (e) { /* ignore */ }
  return { theme: 'dark', alwaysOnTop: false, alarms: [] };
}

function saveSettings(settings) {
  try {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2), 'utf-8');
  } catch (e) { /* ignore */ }
}

let appSettings = loadSettings();

// ── 创建主窗口 ────────────────────────────────────────────
function createWindow() {
  const { width: screenW, height: screenH } = screen.getPrimaryDisplay().workAreaSize;
  const winW = 420;
  const winH = 700;

  mainWindow = new BrowserWindow({
    width: winW,
    height: winH,
    x: Math.round(screenW - winW - 40),
    y: Math.round((screenH - winH) / 2),
    frame: false,
    transparent: true,
    resizable: true,
    minWidth: 340,
    minHeight: 540,
    alwaysOnTop: appSettings.alwaysOnTop,
    skipTaskbar: false,
    backgroundColor: '#00000000',
    roundedCorners: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  mainWindow.loadFile('index.html');

  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow.webContents.send('apply-theme', appSettings.theme);
    mainWindow.webContents.send('apply-always-on-top', appSettings.alwaysOnTop);
    mainWindow.webContents.send('load-alarms', appSettings.alarms);
  });

  // 关闭 → 隐藏到托盘
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

// ── 系统托盘 ──────────────────────────────────────────────
function createTray() {
  // 16×16 托盘图标 — 使用原生空图标 + 绘制
  const icon = nativeImage.createEmpty();
  // 如果应用目录有 icon.png 则使用之
  const iconPath = path.join(__dirname, 'icon.png');
  let trayIcon;
  try {
    if (require('fs').existsSync(iconPath)) {
      trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    } else {
      trayIcon = nativeImage.createEmpty();
    }
  } catch (_) {
    trayIcon = nativeImage.createEmpty();
  }
  tray = new Tray(trayIcon);
  tray.setToolTip('桌面时钟');

  const buildMenu = () => {
    const themeLabel = appSettings.theme === 'dark' ? '☀️ 浅色主题' : '🌙 深色主题';
    const topLabel = appSettings.alwaysOnTop ? '📌 取消置顶' : '📌 窗口置顶';
    return Menu.buildFromTemplate([
      { label: '🕐 显示时钟', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
      { type: 'separator' },
      { label: themeLabel, click: () => {
        appSettings.theme = appSettings.theme === 'dark' ? 'light' : 'dark';
        saveSettings(appSettings);
        mainWindow?.webContents.send('apply-theme', appSettings.theme);
        tray.setContextMenu(buildMenu());
      }},
      { label: topLabel, click: () => {
        appSettings.alwaysOnTop = !appSettings.alwaysOnTop;
        saveSettings(appSettings);
        mainWindow?.setAlwaysOnTop(appSettings.alwaysOnTop);
        mainWindow?.webContents.send('apply-always-on-top', appSettings.alwaysOnTop);
        tray.setContextMenu(buildMenu());
      }},
      { type: 'separator' },
      { label: '❌ 退出', click: () => { isQuitting = true; app.quit(); } },
    ]);
  };

  tray.setContextMenu(buildMenu());
  tray.on('click', () => {
    if (!mainWindow) return;
    mainWindow.isVisible() ? mainWindow.hide() : (mainWindow.show(), mainWindow.focus());
  });
}

// ── IPC 注册 ──────────────────────────────────────────────
function registerIPC() {
  ipcMain.handle('win:minimize', () => mainWindow?.minimize());
  ipcMain.handle('win:maximize', () => {
    if (!mainWindow) return;
    mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
  });
  ipcMain.handle('win:close', () => mainWindow?.close());
  ipcMain.handle('win:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle('win:toggleFullscreen', () => {
    if (!mainWindow) return false;
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
    return mainWindow.isFullScreen();
  });
  ipcMain.handle('win:toggleAlwaysOnTop', () => {
    if (!mainWindow) return false;
    appSettings.alwaysOnTop = !appSettings.alwaysOnTop;
    mainWindow.setAlwaysOnTop(appSettings.alwaysOnTop);
    saveSettings(appSettings);
    return appSettings.alwaysOnTop;
  });
  ipcMain.handle('win:getAlwaysOnTop', () => appSettings.alwaysOnTop);

  ipcMain.handle('settings:get', () => appSettings);
  ipcMain.handle('settings:setTheme', (_e, theme) => {
    appSettings.theme = theme;
    saveSettings(appSettings);
    return theme;
  });
  ipcMain.handle('settings:save', (_e, s) => {
    appSettings = { ...appSettings, ...s };
    saveSettings(appSettings);
    return appSettings;
  });

  ipcMain.handle('notify:show', (_e, { title, body }) => {
    if (Notification.isSupported()) {
      new Notification({ title, body, silent: false }).show();
      return true;
    }
    return false;
  });

  ipcMain.handle('alarms:save', (_e, alarms) => {
    appSettings.alarms = alarms;
    saveSettings(appSettings);
    return true;
  });
  ipcMain.handle('alarms:load', () => appSettings.alarms || []);
}

// ── 生命周期 ──────────────────────────────────────────────
app.whenReady().then(() => {
  registerIPC();
  createWindow();
  createTray();

  app.on('activate', () => {
    if (!mainWindow) createWindow();
    else { mainWindow.show(); mainWindow.focus(); }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => { isQuitting = true; });
