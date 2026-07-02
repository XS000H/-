/**
 * preload.js — 安全 IPC 桥梁
 * 通过 contextBridge 暴露有限 API 给渲染进程
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // ── 窗口控制 ──────────────────────────────────────────
  minimize: () => ipcRenderer.invoke('win:minimize'),
  maximize: () => ipcRenderer.invoke('win:maximize'),
  close: () => ipcRenderer.invoke('win:close'),
  isMaximized: () => ipcRenderer.invoke('win:isMaximized'),
  toggleFullscreen: () => ipcRenderer.invoke('win:toggleFullscreen'),
  toggleAlwaysOnTop: () => ipcRenderer.invoke('win:toggleAlwaysOnTop'),
  getAlwaysOnTop: () => ipcRenderer.invoke('win:getAlwaysOnTop'),

  // ── 设置 ──────────────────────────────────────────────
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setTheme: (theme) => ipcRenderer.invoke('settings:setTheme', theme),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),

  // ── 通知 ──────────────────────────────────────────────
  showNotification: (title, body) => ipcRenderer.invoke('notify:show', { title, body }),

  // ── 闹钟持久化 ────────────────────────────────────────
  saveAlarms: (alarms) => ipcRenderer.invoke('alarms:save', alarms),
  loadAlarms: () => ipcRenderer.invoke('alarms:load'),

  // ── 主进程事件 ────────────────────────────────────────
  onApplyTheme: (cb) => ipcRenderer.on('apply-theme', (_e, t) => cb(t)),
  onApplyAlwaysOnTop: (cb) => ipcRenderer.on('apply-always-on-top', (_e, s) => cb(s)),
  onLoadAlarms: (cb) => ipcRenderer.on('load-alarms', (_e, a) => cb(a)),
  removeAllListeners: (ch) => ipcRenderer.removeAllListeners(ch),
});
