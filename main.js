/**
 * main.js — Electron 主进程
 * 负责无边框窗口、置顶、透明背景、圆角等桌面特性
 */

const { app, BrowserWindow, screen } = require('electron');
const path = require('path');

let mainWindow = null;

function createWindow() {
  const { width: screenWidth } = screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    // 窗口尺寸 — 宽屏时间展示，高度紧凑
    width: 520,
    height: 280,
    x: screenWidth - 560,   // 默认靠屏幕右侧
    y: 60,                  // 距顶部一定距离

    // 无边框 + 透明 + 置顶
    frame: false,
    transparent: true,
    alwaysOnTop: true,

    // 关闭任务栏显示，仅作为轻量悬浮窗
    skipTaskbar: true,

    // 禁用默认菜单
    autoHideMenuBar: true,

    // 圆角支持 (Windows 11 / macOS)
    roundedCorners: true,

    // 背景色设为透明
    backgroundColor: '#00000000',

    // 防止窗口被意外改变大小
    resizable: false,
    maximizable: false,
    fullscreenable: false,

    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  // 开发时可打开 DevTools
  // mainWindow.webContents.openDevTools({ mode: 'detach' });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ===== 应用生命周期 =====

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  app.quit();
});

app.on('activate', () => {
  // macOS: 点击 Dock 图标时重新创建窗口
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
