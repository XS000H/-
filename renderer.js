/**
 * renderer.js — 渲染进程
 * 负责高精度时间刷新、主题切换、窗口拖拽通信
 */

// ===== DOM 引用 =====
const timeDisplay  = document.getElementById('timeDisplay');
const dateDisplay  = document.getElementById('dateDisplay');
const themeToggle  = document.getElementById('themeToggle');
const htmlElement  = document.documentElement;

// ===== 状态 =====
let lastSecond = -1;       // 记录上一次刷新的秒数
let animationFrame = null; // requestAnimationFrame ID

// ===== 主题管理 =====

/**
 * 从 localStorage 读取主题偏好，若没有则默认 light
 */
function getStoredTheme() {
  return localStorage.getItem('desktop-clock-theme') || 'light';
}

/**
 * 设置主题并持久化
 */
function setTheme(theme) {
  htmlElement.setAttribute('data-theme', theme);
  localStorage.setItem('desktop-clock-theme', theme);
}

/**
 * 初始化主题
 */
function initTheme() {
  const stored = getStoredTheme();
  setTheme(stored);
}

// ===== 时间格式化与更新 =====

/**
 * 不足两位补零
 */
function pad(n) {
  return n.toString().padStart(2, '0');
}

/**
 * 格式化星期
 */
const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function formatWeekday(date) {
  return WEEKDAYS[date.getDay()];
}

/**
 * 更新显示 (由 animation loop 驱动)
 */
function updateDisplay() {
  const now = new Date();

  // ===== 时间 =====
  const hours   = pad(now.getHours());
  const minutes = pad(now.getMinutes());
  const seconds = pad(now.getSeconds());
  const currentSecond = now.getSeconds();

  const timeString = `${hours}:${minutes}:${seconds}`;

  // 只在秒数变化时更新 DOM，减少不必要的回流
  if (currentSecond !== lastSecond) {
    timeDisplay.textContent = timeString;

    // 秒数变化时触发呼吸感微动效
    timeDisplay.classList.remove('pulse');
    void timeDisplay.offsetWidth; // 强制回流，使动画可重新触发
    timeDisplay.classList.add('pulse');

    // ===== 日期 (仅跨天时更新，或首次渲染) =====
    if (lastSecond === -1 || (hours === '00' && minutes === '00' && seconds === '00')) {
      const year  = now.getFullYear();
      const month = now.getMonth() + 1;
      const day   = now.getDate();
      const weekday = formatWeekday(now);
      dateDisplay.textContent = `${year}年${month}月${day}日 ${weekday}`;
    }

    lastSecond = currentSecond;
  }

  // 持续请求下一帧
  animationFrame = requestAnimationFrame(updateDisplay);
}

// ===== 事件绑定 =====

/**
 * 主题切换按钮点击
 */
themeToggle.addEventListener('click', () => {
  const currentTheme = htmlElement.getAttribute('data-theme');
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  setTheme(newTheme);
});

/**
 * 键盘快捷键: T 键切换主题
 */
document.addEventListener('keydown', (e) => {
  if (e.key === 't' || e.key === 'T') {
    const currentTheme = htmlElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
  }

  // Esc 关闭应用
  if (e.key === 'Escape') {
    window.close();
  }
});

// ===== 启动 =====

function init() {
  initTheme();

  // 首次立即渲染日期
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const weekday = formatWeekday(now);
  dateDisplay.textContent = `${year}年${month}月${day}日 ${weekday}`;

  // 启动动画循环
  animationFrame = requestAnimationFrame(updateDisplay);
}

// 页面加载完成后启动
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// ===== 清理 (页面卸载时) =====
window.addEventListener('beforeunload', () => {
  if (animationFrame) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }
});
