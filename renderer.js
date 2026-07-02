/**
 * renderer.js — 渲染进程 · 完整业务逻辑
 * 时间引擎 · 四大模块 · IPC 通信 · 面向对象架构
 */
(() => {
  'use strict';

  // ==================== 工具函数 ====================
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  // ==================== 全局状态 ====================
  let currentTab = 'clock';
  let clockMode = 'digital';   // digital | analog | flip
  let timerMode = 'timer';     // timer | stopwatch
  let theme = 'dark';
  let isFullscreen = false;
  let alwaysOnTop = false;
  let animFrameId = null;
  let lastSecond = -1;
  let lastFlipDigits = null;   // 翻页时钟上一组数字

  // 闹钟数据
  let alarms = [];
  let alarmCheckInterval = null;

  // 倒计时状态
  let timerTotal = 0;          // 总秒数
  let timerRemaining = 0;      // 剩余秒数
  let timerRunning = false;
  let timerInterval = null;

  // 秒表状态
  let swRunning = false;
  let swStartTime = 0;
  let swElapsed = 0;           // 已累计毫秒数 (暂停时保存)
  let swInterval = null;
  let swLaps = [];
  let lapStartTime = 0;

  // Web Audio 闹钟提示音
  let audioCtx = null;
  function playBeep() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      osc.frequency.setValueAtTime(1100, audioCtx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);
      osc.start(audioCtx.currentTime);
      osc.stop(audioCtx.currentTime + 0.5);
    } catch (e) { /* 静默失败 */ }
  }

  // ==================== DOM 缓存 ====================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // 标题栏
  const btnAlwaysOnTop = $('#btnAlwaysOnTop');
  const btnTheme = $('#btnTheme');
  const btnMin = $('#btnMin');
  const btnMax = $('#btnMax');
  const btnClose = $('#btnClose');
  const sidebar = $('#sidebar');
  const contentEl = $('#content');

  // 面板
  const panelClock = $('#panel-clock');
  const panelWorld = $('#panel-world');
  const panelAlarms = $('#panel-alarms');
  const panelTimer = $('#panel-timer');

  // 时钟
  const digitalTime = $('#digitalTime');
  const digitalDate = $('#digitalDate');
  const analogSvg = $('#analogSvg');
  const handHour = $('#handHour');
  const handMinute = $('#handMinute');
  const handSecond = $('#handSecond');
  const tickMarks = $('#tickMarks');
  const flipClock = $('#flipClock');
  const flipDate = $('#flipDate');

  // 世界时钟
  const worldList = $('#worldList');

  // 闹钟
  const alarmTimeInput = $('#alarmTime');
  const alarmLabelInput = $('#alarmLabel');
  const btnAddAlarm = $('#btnAddAlarm');
  const alarmList = $('#alarmList');

  // 倒计时
  const timerDisplay = $('#timerDisplay');
  const timerInputs = $('#timerInputs');
  const ringProgress = $('#ringProgress');
  const timerHoursInput = $('#timerHours');
  const timerMinutesInput = $('#timerMinutes');
  const timerSecondsInput = $('#timerSeconds');
  const btnTimerStart = $('#btnTimerStart');
  const btnTimerPause = $('#btnTimerPause');
  const btnTimerReset = $('#btnTimerReset');

  // 秒表
  const stopwatchDisplay = $('#stopwatchDisplay');
  const btnSWStart = $('#btnSWStart');
  const btnSWPause = $('#btnSWPause');
  const btnSWLap = $('#btnSWLap');
  const btnSWReset = $('#btnSWReset');
  const lapList = $('#lapList');

  // ==================== 绘制指针时钟刻度 ====================
  function buildTickMarks() {
    const cx = 140, cy = 140, r = 130;
    let html = '';
    for (let i = 0; i < 60; i++) {
      const angle = (i * 6 - 90) * (Math.PI / 180);
      const isHour = i % 5 === 0;
      const inner = isHour ? r - 16 : r - 8;
      const outer = r;
      const x1 = cx + inner * Math.cos(angle);
      const y1 = cy + inner * Math.sin(angle);
      const x2 = cx + outer * Math.cos(angle);
      const y2 = cy + outer * Math.sin(angle);
      html += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
                stroke="var(--tick-color)" stroke-width="${isHour ? 2.5 : 1}"
                stroke-linecap="round" />`;
    }
    tickMarks.innerHTML = html;
  }

  // ==================== 时间引擎 ====================
  function timeLoop() {
    const now = new Date();
    const h = now.getHours(), m = now.getMinutes(), s = now.getSeconds(), ms = now.getMilliseconds();

    // ── 数字时钟 ──
    if (clockMode === 'digital' && currentTab === 'clock') {
      const sec = now.getSeconds();
      if (sec !== lastSecond) {
        digitalTime.textContent = `${pad(h)}:${pad(m)}:${pad(sec)}`;
        digitalTime.classList.remove('pulse');
        void digitalTime.offsetWidth;
        digitalTime.classList.add('pulse');
        if (lastSecond === -1 || (h === 0 && m === 0 && sec === 0)) {
          updateDateDisplay(digitalDate, now);
        }
        lastSecond = sec;
      }
    }

    // ── 指针时钟 ──
    if (clockMode === 'analog' && currentTab === 'clock') {
      const secAngle = (s + ms / 1000) * 6;          // 顺滑扫秒
      const minAngle = (m + s / 60) * 6;
      const hourAngle = ((h % 12) + m / 60) * 30;
      handSecond.setAttribute('transform', `rotate(${secAngle}, 140, 140)`);
      handMinute.setAttribute('transform', `rotate(${minAngle}, 140, 140)`);
      handHour.setAttribute('transform', `rotate(${hourAngle}, 140, 140)`);
    }

    // ── 翻页时钟 ──
    if (clockMode === 'flip' && currentTab === 'clock') {
      const digits = [...pad(h), ...pad(m), ...pad(s)];
      if (!lastFlipDigits || lastFlipDigits.length !== 6) lastFlipDigits = [...digits];
      const cards = flipClock.querySelectorAll('.flip-card');
      cards.forEach((card, i) => {
        if (digits[i] !== lastFlipDigits[i]) {
          // 触发翻页动画
          card.classList.add('flipping');
          card.addEventListener('animationend', function handler() {
            card.classList.remove('flipping');
            card.removeEventListener('animationend', handler);
          }, { once: true });
          // 动画中途更新数字
          setTimeout(() => {
            card.querySelector('.flip-top').textContent = digits[i];
            card.querySelector('.flip-bottom').textContent = digits[i];
            card.setAttribute('data-digit', digits[i]);
          }, 200);
        }
      });
      lastFlipDigits = [...digits];
      updateDateDisplay(flipDate, now);
      lastSecond = now.getSeconds();
    }

    // ── 世界时钟 ──
    if (currentTab === 'world') {
      updateWorldClocks(now);
    }

    animFrameId = requestAnimationFrame(timeLoop);
  }

  function updateDateDisplay(el, date) {
    const y = date.getFullYear();
    const mo = date.getMonth() + 1;
    const d = date.getDate();
    const wd = WEEKDAYS[date.getDay()];
    el.textContent = `${y}年${mo}月${d}日 ${wd}`;
  }

  // ==================== 世界时钟 ====================
  const WORLD_CITIES = [
    { name: '北京', tz: 'Asia/Shanghai', flag: '🇨🇳' },
    { name: '纽约', tz: 'America/New_York', flag: '🇺🇸' },
    { name: '伦敦', tz: 'Europe/London', flag: '🇬🇧' },
    { name: '东京', tz: 'Asia/Tokyo', flag: '🇯🇵' },
    { name: '悉尼', tz: 'Australia/Sydney', flag: '🇦🇺' },
    { name: '迪拜', tz: 'Asia/Dubai', flag: '🇦🇪' },
    { name: '巴黎', tz: 'Europe/Paris', flag: '🇫🇷' },
    { name: '洛杉矶', tz: 'America/Los_Angeles', flag: '🇺🇸' },
  ];

  function buildWorldClockCards() {
    worldList.innerHTML = WORLD_CITIES.map((city, i) => `
      <div class="world-card" data-tz="${city.tz}">
        <div class="world-card-left">
          <span class="world-card-city">${city.flag} ${city.name}</span>
          <span class="world-card-offset" id="worldOffset${i}">--</span>
        </div>
        <div class="world-card-time" id="worldTime${i}">--:--</div>
      </div>
    `).join('');
  }

  function updateWorldClocks(now) {
    WORLD_CITIES.forEach((city, i) => {
      try {
        const tzTime = new Date(now.toLocaleString('en-US', { timeZone: city.tz }));
        const h = tzTime.getHours(), m = tzTime.getMinutes();
        const timeEl = document.getElementById(`worldTime${i}`);
        const offsetEl = document.getElementById(`worldOffset${i}`);
        if (timeEl) timeEl.textContent = `${pad(h)}:${pad(m)}`;
        if (offsetEl) {
          const localH = now.getHours();
          const diff = h - localH;
          const diffCross = (h - localH + 24) % 24;
          const dayLabel = diffCross === 0 ? ' Today' : (diff > 0 || diff < -12 ? ' Tomorrow' : ' Yesterday');
          const hrs = diff === 0 ? 'Same time' : (diff > 0 ? `+${diff}HRS` : `${diff}HRS`);
          offsetEl.textContent = `${dayLabel}, ${hrs}`;
        }
      } catch (e) { /* 某些旧浏览器可能不支持某些时区 */ }
    });
  }

  // ==================== 闹钟模块 ====================
  function renderAlarms() {
    if (alarms.length === 0) {
      alarmList.innerHTML = '<div class="empty-state">暂无闹钟，添加一个吧</div>';
      return;
    }
    alarmList.innerHTML = alarms.map((a, i) => `
      <div class="alarm-item${a.triggered ? ' triggered' : ''}" data-index="${i}">
        <span class="alarm-time-text">${a.time}</span>
        <span class="alarm-label-text">${a.label || '闹钟'}</span>
        <button class="alarm-toggle${a.enabled ? ' on' : ''}" data-action="toggle" data-index="${i}"></button>
        <button class="alarm-delete" data-action="delete" data-index="${i}" title="删除">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
    `).join('');
  }

  function addAlarm() {
    const timeVal = alarmTimeInput.value;
    if (!timeVal) return;
    const label = alarmLabelInput.value.trim() || '闹钟';
    alarms.push({ time: timeVal, label, enabled: true, triggered: false });
    alarms.sort((a, b) => a.time.localeCompare(b.time));
    alarmTimeInput.value = '';
    alarmLabelInput.value = '';
    renderAlarms();
    saveAlarmsToMain();
  }

  function toggleAlarm(index) {
    alarms[index].enabled = !alarms[index].enabled;
    alarms[index].triggered = false;
    renderAlarms();
    saveAlarmsToMain();
  }

  function deleteAlarm(index) {
    alarms.splice(index, 1);
    renderAlarms();
    saveAlarmsToMain();
  }

  async function saveAlarmsToMain() {
    try { await window.electronAPI.saveAlarms(alarms); } catch (e) { /* ignore */ }
  }

  function checkAlarms() {
    const now = new Date();
    const currentTime = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    const currentTimeHM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

    alarms.forEach((a, i) => {
      if (!a.enabled || a.triggered) return;
      // 匹配时:分 (秒=00 时触发)
      if (a.time.startsWith(currentTimeHM) && now.getSeconds() === 0) {
        a.triggered = true;
        renderAlarms();
        saveAlarmsToMain();
        // 系统通知
        window.electronAPI.showNotification('⏰ 闹钟提醒', a.label || '闹钟时间到了！');
        // 播放提示音
        playBeep();
        setTimeout(() => playBeep(), 400);
        setTimeout(() => playBeep(), 800);
        // 30 秒后自动重置
        setTimeout(() => {
          a.triggered = false;
          renderAlarms();
          saveAlarmsToMain();
        }, 30000);
      }
    });
  }

  // ==================== 倒计时模块 ====================
  function readTimerInput() {
    const h = parseInt(timerHoursInput.value) || 0;
    const m = parseInt(timerMinutesInput.value) || 0;
    const s = parseInt(timerSecondsInput.value) || 0;
    return h * 3600 + m * 60 + s;
  }

  function updateTimerDisplay() {
    const rem = timerRemaining;
    const h = Math.floor(rem / 3600);
    const m = Math.floor((rem % 3600) / 60);
    const s = rem % 60;
    timerDisplay.textContent = `${pad(h)}:${pad(m)}:${pad(s)}`;

    // 更新 SVG 环形进度
    const circumference = 2 * Math.PI * 90; // ≈ 565.49
    const progress = timerTotal > 0 ? timerRemaining / timerTotal : 0;
    ringProgress.setAttribute('stroke-dasharray', circumference);
    ringProgress.setAttribute('stroke-dashoffset', circumference * (1 - progress));
  }

  function startTimer() {
    if (timerRunning) return;
    if (timerRemaining <= 0) {
      timerTotal = readTimerInput();
      timerRemaining = timerTotal;
      if (timerTotal <= 0) return;
      timerInputs.style.opacity = '0.5';
      timerInputs.querySelectorAll('input').forEach(el => el.disabled = true);
    }
    timerRunning = true;
    btnTimerStart.disabled = true;
    btnTimerPause.disabled = false;
    updateTimerDisplay();

    timerInterval = setInterval(() => {
      timerRemaining--;
      updateTimerDisplay();
      if (timerRemaining <= 0) {
        stopTimer(true);
        window.electronAPI.showNotification('⏱ 倒计时', '时间到！');
        playBeep();
        setTimeout(() => playBeep(), 400);
        setTimeout(() => playBeep(), 800);
      }
    }, 1000);
  }

  function pauseTimer() {
    if (!timerRunning) return;
    stopTimer(false);
  }

  function stopTimer(finished = false) {
    timerRunning = false;
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    btnTimerStart.disabled = false;
    btnTimerPause.disabled = true;
    if (finished) {
      timerRemaining = 0;
      updateTimerDisplay();
    }
  }

  function resetTimer() {
    stopTimer(false);
    timerTotal = 0;
    timerRemaining = 0;
    timerInputs.style.opacity = '1';
    timerInputs.querySelectorAll('input').forEach(el => el.disabled = false);
    timerDisplay.textContent = '00:00:00';
    ringProgress.setAttribute('stroke-dashoffset', '0');
  }

  // ==================== 秒表模块 ====================
  function updateSWDisplay() {
    const totalMs = swRunning ? swElapsed + (Date.now() - swStartTime) : swElapsed;
    const ms = totalMs % 1000;
    const totalSec = Math.floor(totalMs / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    stopwatchDisplay.textContent = `${pad(h)}:${pad(m)}:${pad(s)}.${pad(Math.floor(ms / 10))}`;
  }

  function startSW() {
    if (swRunning) return;
    swRunning = true;
    swStartTime = Date.now();
    lapStartTime = swElapsed;
    btnSWStart.disabled = true;
    btnSWPause.disabled = false;
    btnSWLap.disabled = false;
    swInterval = setInterval(updateSWDisplay, 20);
  }

  function pauseSW() {
    if (!swRunning) return;
    swElapsed += Date.now() - swStartTime;
    swRunning = false;
    if (swInterval) { clearInterval(swInterval); swInterval = null; }
    btnSWStart.disabled = false;
    btnSWPause.disabled = true;
    btnSWLap.disabled = true;
    updateSWDisplay();
  }

  function lapSW() {
    if (!swRunning) return;
    const nowTotal = swElapsed + (Date.now() - swStartTime);
    const lapTime = nowTotal - lapStartTime;
    lapStartTime = nowTotal;
    swLaps.unshift({ lap: lapTime, total: nowTotal });
    renderLaps();
  }

  function resetSW() {
    if (swRunning) {
      if (swInterval) { clearInterval(swInterval); swInterval = null; }
      swRunning = false;
    }
    swElapsed = 0;
    swLaps = [];
    btnSWStart.disabled = false;
    btnSWPause.disabled = true;
    btnSWLap.disabled = true;
    stopwatchDisplay.textContent = '00:00:00.00';
    renderLaps();
  }

  function renderLaps() {
    if (swLaps.length === 0) {
      lapList.innerHTML = '';
      return;
    }
    lapList.innerHTML = swLaps.map((l, i) => {
      const lapIdx = swLaps.length - i;
      const formatTime = (ms) => {
        const ts = Math.floor(ms / 1000);
        const hh = Math.floor(ts / 3600), mm = Math.floor((ts % 3600) / 60), ss = ts % 60;
        const cc = Math.floor((ms % 1000) / 10);
        return `${pad(hh)}:${pad(mm)}:${pad(ss)}.${pad(cc)}`;
      };
      return `
        <div class="lap-item">
          <span class="lap-index">#${lapIdx}</span>
          <span class="lap-time">${formatTime(l.lap)}</span>
          <span class="lap-total">累计 ${formatTime(l.total)}</span>
        </div>`;
    }).join('');
  }

  // ==================== Tab 切换 ====================
  function switchTab(tab) {
    currentTab = tab;
    // 更新导航按钮
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    // 更新面板
    $$('.panel').forEach(p => p.classList.toggle('active', p.id === `panel-${tab}`));

    // 全屏时非时钟面板不显示 (由 CSS 处理)
    if (tab === 'world') buildWorldClockCards();

    // 切换 tab 时更新显示
    if (tab === 'clock') {
      lastSecond = -1;
      lastFlipDigits = null;
    }
  }

  function switchClockMode(mode) {
    clockMode = mode;
    $$('#panel-clock .sub-tab').forEach(b => b.classList.toggle('active', b.dataset.clockMode === mode));
    $$('#panel-clock .clock-mode').forEach(m => m.classList.toggle('active', m.id === `mode-${mode}`));
    lastSecond = -1;
    lastFlipDigits = null;
  }

  function switchTimerMode(mode) {
    timerMode = mode;
    $$('#panel-timer .timer-tabs .sub-tab').forEach(b => b.classList.toggle('active', b.dataset.timerMode === mode));
    $$('#panel-timer .timer-mode').forEach(m => m.classList.toggle('active', m.id === `mode-${mode}`));
  }

  // ==================== 主题管理 ====================
  function applyTheme(t) {
    theme = t;
    document.documentElement.setAttribute('data-theme', t);
  }

  async function toggleTheme() {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(newTheme);
    try { await window.electronAPI.setTheme(newTheme); } catch (e) { /* ignore */ }
  }

  // ==================== 全屏 ====================
  async function toggleFullscreen() {
    try {
      const state = await window.electronAPI.toggleFullscreen();
      isFullscreen = state;
      document.body.classList.toggle('fullscreen', state);
    } catch (e) { /* ignore */ }
  }

  // ==================== 窗口置顶 ====================
  async function toggleTop() {
    try {
      const state = await window.electronAPI.toggleAlwaysOnTop();
      alwaysOnTop = state;
      btnAlwaysOnTop.classList.toggle('active', state);
      btnAlwaysOnTop.title = state ? '取消置顶' : '窗口置顶';
    } catch (e) { /* ignore */ }
  }

  // ==================== 事件绑定 ====================
  function bindEvents() {
    // 标题栏按钮
    btnMin.addEventListener('click', () => window.electronAPI.minimize());
    btnMax.addEventListener('click', () => window.electronAPI.maximize());
    btnClose.addEventListener('click', () => window.electronAPI.close());
    btnTheme.addEventListener('click', toggleTheme);
    btnAlwaysOnTop.addEventListener('click', toggleTop);

    // 导航栏
    sidebar.addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-btn');
      if (!btn) return;
      switchTab(btn.dataset.tab);
    });

    // 时钟模式子标签
    panelClock.addEventListener('click', (e) => {
      const btn = e.target.closest('.sub-tab');
      if (!btn) return;
      switchClockMode(btn.dataset.clockMode);
    });

    // 计时器模式子标签
    panelTimer.addEventListener('click', (e) => {
      const subTab = e.target.closest('.timer-tabs .sub-tab');
      if (subTab) switchTimerMode(subTab.dataset.timerMode);
    });

    // 闹钟操作
    btnAddAlarm.addEventListener('click', addAlarm);
    alarmLabelInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addAlarm(); });
    alarmList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const idx = parseInt(btn.dataset.index);
      if (btn.dataset.action === 'toggle') toggleAlarm(idx);
      if (btn.dataset.action === 'delete') deleteAlarm(idx);
    });

    // 倒计时按钮
    btnTimerStart.addEventListener('click', startTimer);
    btnTimerPause.addEventListener('click', pauseTimer);
    btnTimerReset.addEventListener('click', resetTimer);

    // 秒表按钮
    btnSWStart.addEventListener('click', startSW);
    btnSWPause.addEventListener('click', pauseSW);
    btnSWLap.addEventListener('click', lapSW);
    btnSWReset.addEventListener('click', resetSW);

    // 键盘快捷键
    document.addEventListener('keydown', (e) => {
      // T — 切换主题
      if (e.key === 't' || e.key === 'T') {
        if (e.target.tagName === 'INPUT') return;
        toggleTheme();
      }
      // 1-4 切换模块
      if (e.key === '1') switchTab('clock');
      if (e.key === '2') switchTab('world');
      if (e.key === '3') switchTab('alarms');
      if (e.key === '4') switchTab('timer');
      // Esc — 退出全屏或关闭
      if (e.key === 'Escape') {
        if (isFullscreen) { toggleFullscreen(); }
      }
      // F / F11 — 全屏
      if (e.key === 'f' || e.key === 'F' || e.key === 'F11') {
        if (e.target.tagName === 'INPUT') return;
        e.preventDefault();
        toggleFullscreen();
      }
    });

    // 双击切换全屏
    document.addEventListener('dblclick', (e) => {
      // 不在按钮/输入框上双击
      if (e.target.closest('button, input, .alarm-toggle')) return;
      toggleFullscreen();
    });

    // IPC 事件
    window.electronAPI.onApplyTheme((t) => applyTheme(t));
    window.electronAPI.onApplyAlwaysOnTop((state) => {
      alwaysOnTop = state;
      btnAlwaysOnTop.classList.toggle('active', state);
      btnAlwaysOnTop.title = state ? '取消置顶' : '窗口置顶';
    });
    window.electronAPI.onLoadAlarms((loaded) => {
      if (loaded && loaded.length > 0) {
        alarms = loaded;
        renderAlarms();
      }
    });
  }

  // ==================== 初始化 ====================
  async function init() {
    bindEvents();
    buildTickMarks();
    buildWorldClockCards();

    // 从主进程加载设置
    try {
      const settings = await window.electronAPI.getSettings();
      if (settings) {
        theme = settings.theme || 'dark';
        alwaysOnTop = settings.alwaysOnTop || false;
        alarms = settings.alarms || [];
      }
    } catch (e) { /* 使用默认值 */ }

    applyTheme(theme);
    btnAlwaysOnTop.classList.toggle('active', alwaysOnTop);
    btnAlwaysOnTop.title = alwaysOnTop ? '取消置顶' : '窗口置顶';
    renderAlarms();

    // 首次日期渲染
    const now = new Date();
    updateDateDisplay(digitalDate, now);
    updateDateDisplay(flipDate, now);

    // 启动全局时间循环
    animFrameId = requestAnimationFrame(timeLoop);

    // 闹钟每秒检查
    alarmCheckInterval = setInterval(checkAlarms, 1000);
  }

  // ==================== 清理 ====================
  window.addEventListener('beforeunload', () => {
    if (animFrameId) cancelAnimationFrame(animFrameId);
    if (timerInterval) clearInterval(timerInterval);
    if (swInterval) clearInterval(swInterval);
    if (alarmCheckInterval) clearInterval(alarmCheckInterval);
  });

  // ==================== 启动 ====================
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
