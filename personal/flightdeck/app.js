/* RideFollow Relay · ARC-01 FLIGHT DECK — NOIR / ICE EDITION
   Interactive prototype logic. All state is local browser demo state;
   nothing here connects to or commands a real aircraft. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const params = new URLSearchParams(location.search);
  const FREEZE = params.get('freeze') === '1';
  const INITIAL_STATE = params.get('state') || 'auto';

  const PRESETS = {
    '侧后方追拍': { key: 'side', label: '侧后方低机位追拍', en: 'SIDE / LOW CHASE', mm: '28 mm' },
    '拉远全景': { key: 'wide', label: '拉远全景 · 环境交代', en: 'PULL BACK / WIDE', mm: '24 mm' },
    '环绕侧拍': { key: 'orbit', label: '环绕侧拍 · 动作侧写', en: 'ORBIT / SIDE', mm: '35 mm' },
    '低机位仰拍': { key: 'low', label: '低机位仰拍 · 速度感', en: 'LOW ANGLE / HERO', mm: '24 mm' }
  };
  const CYCLE_ORDER = ['U1', 'U2', 'U3'];
  const TRIGGER_SOC = 19;                          // below the 20% handoff threshold
  const RECOVER_SOC = 88;                          // return-to-service charge target
  const HANDOFF_INTERVAL_MS = 160;                 // 10 steps × 160 ms = 1.6 s real time
  const HANDOFF_STEP = 10;
  const BASE_DRONES = {
    U1: { id: 'U1', role: 'RELAY', roleCn: '主机跟拍', soc: 72, type: 'ARC-01', state: 'ON AIR · 4K60' },
    U2: { id: 'U2', role: 'FREE_BACKUP', roleCn: '备份待命', soc: 91, type: 'ARC-01', state: 'READY · 备飞就绪' },
    U3: { id: 'U3', role: 'FREE_HIGHLIGHT', roleCn: '花絮位', soc: 64, type: 'ARC-01', state: 'STANDBY · 花絮待命' }
  };
  // Demo time compression: U1's first automatic leg reaches the trigger in 138 s.
  const DRAIN_RATE = (72 - TRIGGER_SOC) / 138;     // ≈ 0.384 %/s
  const RECHARGE_RATE = 0.4;                       // returning aircraft recharge in the background pool
  const START_SECONDS = 21 * 3600 + 42 * 60 + 18;
  const REC_BASE = 42 * 60 + 18;
  const RING_C = 2 * Math.PI * 46;

  const stage = $('#stage');
  const state = {
    mode: 'auto',          // auto | manual | handoff
    selected: 'U1',        // target highlighted for a possible takeover
    active: 'U1',          // aircraft currently feeding the main view / manually controlled
    autoActive: 'U1',      // autonomous RELAY remembered while a pilot takes manual control
    autoSchedule: true,
    preset: '侧后方追拍',
    drones: JSON.parse(JSON.stringify(BASE_DRONES)),
    recovering: new Set(), // low-battery aircraft currently recharging in the pool
    round: 0,              // completed automatic handoffs; used for new-host copy and cycle badge
    handoff: { active: false, progress: 0, from: 'U1', to: 'U2', completed: false },
    countdown: 138,
    elapsed: 0,
    timers: { handoff: null, clock: null, toast: null }
  };

  const els = {
    clock: $('#clock'), recTime: $('#recTime'), feedRole: $('#feedRole'), feedStatus: $('#feedStatus'),
    feedBanner: $('#feedBanner'), bannerTitle: $('#bannerTitle'), bannerText: $('#bannerText'), bannerBar: $('#bannerBar'),
    fleet: $('#fleet'), autoToggle: $('#autoToggle'), autoToggleText: $('#autoToggleText'),
    cycleHint: $('#cycleHint'), cycleBadge: $('#cycleBadge'), ringProgress: $('#ringProgress'), ringSoc: $('#ringSoc'),
    ringLabel: $('.ring-center span'), cycleFill: $('#cycleFill'), presetRow: $('#presetRow'),
    handoffBtn: $('#handoffBtn'), takeoverBtn: $('#takeoverBtn'), takeoverText: $('#takeoverText'), releaseBtn: $('#releaseBtn'), resetBtn: $('#resetBtn'),
    toast: $('#toast'), screen: $('#screen'), targetName: $('.target-name'), gimbalMm: $('#gimbalMm'), trackBox: $('#trackBox')
  };

  const fmtClock = (sec) => {
    sec = ((sec % 86400) + 86400) % 86400;
    return [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), Math.floor(sec % 60)].map(v => String(v).padStart(2, '0')).join(':');
  };
  const fmtShort = (sec) => {
    sec = Math.max(0, Math.ceil(sec));
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const countdownForSoc = (soc) => Math.max(1, (soc - TRIGGER_SOC) / DRAIN_RATE);

  function fitStage() {
    // Designed at 1600 × 1040. Scale intact on smaller displays; tiny windows keep shrinking instead of clipping.
    const scale = Math.min(window.innerWidth / 1600, window.innerHeight / 1040);
    stage.style.setProperty('--stage-scale', String(clamp(scale, 0.1, 1.35)));
  }

  function resetBase() {
    clearTimers();
    state.mode = 'auto';
    state.selected = 'U1';
    state.active = 'U1';
    state.autoActive = 'U1';
    state.autoSchedule = true;
    state.preset = '侧后方追拍';
    state.drones = JSON.parse(JSON.stringify(BASE_DRONES));
    state.recovering = new Set();
    state.round = 0;
    state.handoff = { active: false, progress: 0, from: 'U1', to: 'U2', completed: false };
    state.countdown = 138;
    state.elapsed = 0;
  }

  function clearTimers() {
    if (state.timers.handoff) { clearInterval(state.timers.handoff); state.timers.handoff = null; }
  }

  function applyInitialState() {
    resetBase();
    if (INITIAL_STATE === 'handoff') {
      state.mode = 'handoff';
      state.active = 'U1';
      state.selected = 'U1';
      state.drones.U1.soc = 19;
      state.drones.U2.soc = 91;
      state.handoff = { active: true, progress: 60, from: 'U1', to: 'U2', completed: false };
      state.countdown = 0;
    } else if (INITIAL_STATE === 'takeover') {
      state.mode = 'manual';
      state.active = 'U2';
      state.selected = 'U2';
      state.drones.U2.soc = 91;
      state.countdown = countdownForSoc(state.drones.U1.soc);
    } else if (INITIAL_STATE === 'low') {
      state.mode = 'auto';
      state.drones.U2.soc = 31;
      state.drones.U1.soc = 58;
      state.countdown = countdownForSoc(58);
    }
  }

  // Autonomous role labels derived from the live relay state, not hard-coded per card.
  function autoRole(id, activeId = state.active) {
    const d = state.drones[id];
    if (id === activeId) {
      return { ...d, role: 'RELAY', roleCn: state.round > 0 ? '新主机跟拍' : '主机跟拍', stateText: 'ON AIR · 4K60' };
    }
    if (state.recovering.has(id)) {
      return { ...d, role: 'RETURN', roleCn: '回充整备', stateText: `RECOVERING · 回充 ${Math.round(d.soc)}%` };
    }
    const idx = CYCLE_ORDER.indexOf(activeId);
    const nextId = CYCLE_ORDER[(idx + 1) % CYCLE_ORDER.length];
    if (id === nextId) {
      return { ...d, role: 'FREE_BACKUP', roleCn: '备份待命', stateText: 'READY · 备飞就绪' };
    }
    return { ...d, role: 'FREE_HIGHLIGHT', roleCn: '花絮位', stateText: 'STANDBY · 花絮待命' };
  }

  function dronePresentation(id) {
    const d = state.drones[id];
    if (state.mode === 'manual') {
      if (id === state.active) {
        return { ...d, role: 'MANUAL', roleCn: '飞手接管', stateText: 'OVERRIDE · 自动暂停' };
      }
      const paused = autoRole(id, state.autoActive);
      return {
        ...d, role: paused.role,
        roleCn: paused.role === 'RELAY' ? '自动暂停' : paused.roleCn,
        stateText: paused.role === 'RETURN' ? 'RECOVERY · 自动调度暂停' : 'HOLD · 自动调度暂停'
      };
    }
    if (state.mode === 'handoff' && state.handoff.active) {
      if (id === state.handoff.from) return { ...d, role: 'RELAY', roleCn: '交棒中', stateText: 'HANDOFF · 交棒中' };
      if (id === state.handoff.to) return { ...d, role: 'HANDOFF', roleCn: '同步主画面', stateText: 'SYNCING · 主视频流转交' };
      const standby = autoRole(id, state.handoff.from);
      return { ...d, role: standby.role, roleCn: standby.roleCn, stateText: 'STANDBY · 待命' };
    }
    return autoRole(id, state.active);
  }

  function pickNextRelay(fromId) {
    const start = CYCLE_ORDER.indexOf(fromId);
    for (let k = 1; k < CYCLE_ORDER.length; k++) {
      const id = CYCLE_ORDER[(start + k) % CYCLE_ORDER.length];
      if (state.recovering.has(id)) continue;
      if (state.drones[id].soc > TRIGGER_SOC + 1) return id;
    }
    return null;
  }

  // Top-view schematic of the ARC-01 airframe: four large circular ducts around a central spine.
  const droneSvg = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <g stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="13.5" cy="13.5" r="7.6"/><circle cx="34.5" cy="13.5" r="7.6"/>
      <circle cx="13.5" cy="34.5" r="7.6"/><circle cx="34.5" cy="34.5" r="7.6"/>
      <path d="M19 18.2C21.2 20.8 23.2 22.2 24 23.7C24.8 22.2 26.8 20.8 29 18.2M19 29.8C21.2 27.2 23.2 25.8 24 24.3C24.8 25.8 26.8 27.2 29 29.8"/>
      <path d="M24 19.4L27.4 24L24 28.6L20.6 24Z" fill="currentColor" stroke="none"/>
    </g>
    <g fill="currentColor" stroke="none">
      <circle cx="13.5" cy="13.5" r="1.65"/><circle cx="34.5" cy="13.5" r="1.65"/>
      <circle cx="13.5" cy="34.5" r="1.65"/><circle cx="34.5" cy="34.5" r="1.65"/>
    </g>
  </svg>`;

  function renderFleet() {
    els.fleet.innerHTML = CYCLE_ORDER.map(id => {
      const d = dronePresentation(id);
      const selected = state.selected === id;
      const active = state.active === id;
      return `<button class="drone-card${selected ? ' selected' : ''}${active ? ' is-active' : ''}" data-drone="${id}" type="button" aria-pressed="${selected}">
        <div class="drone-icon">${droneSvg}</div>
        <div class="drone-main">
          <div class="drone-row"><span class="drone-id">${id}</span><span class="role-badge">${d.role}</span><span class="role-cn">${d.roleCn}</span><span class="soc-num">${Math.round(d.soc)}<small>%</small></span></div>
          <div class="drone-sub"><span class="drone-state"><i></i>${d.stateText}</span><span class="drone-type">${d.type}</span></div>
          <div class="soc-bar"><i style="width:${d.soc}%"></i><span class="soc-threshold"></span></div>
        </div>
      </button>`;
    }).join('');
  }

  function renderPips() {
    $$('.pip').forEach(btn => {
      const id = btn.dataset.drone;
      const isLive = state.active === id;
      const isSelected = state.selected === id;
      // Solid white = the aircraft currently feeding the main view. Outline = selected takeover target only.
      btn.classList.toggle('live', isLive);
      btn.classList.toggle('selected', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
      const d = dronePresentation(id);
      const short = state.mode === 'manual' && id === state.active ? 'MANUAL' : state.mode === 'handoff' && id === state.handoff.to ? 'SYNC' : d.role === 'FREE_BACKUP' ? 'BACKUP' : d.role === 'FREE_HIGHLIGHT' ? 'HIGHLIGHT' : d.role;
      $('.pip-state', btn).textContent = short;
    });
  }

  function renderPreset() {
    $$('.preset', els.presetRow).forEach(b => b.classList.toggle('active', b.dataset.preset === state.preset));
    const p = PRESETS[state.preset];
    if (p) {
      els.screen.dataset.preset = p.key;
      els.targetName.innerHTML = `<span class="target-accent"></span>${p.label} <span class="target-en">${p.en}</span>`;
      if (els.gimbalMm) els.gimbalMm.textContent = p.mm;
    }
  }

  function setBanner(kind, title, text, progress) {
    els.feedBanner.hidden = !kind;
    els.feedBanner.classList.toggle('is-manual', kind === 'manual');
    if (!kind) return;
    els.bannerTitle.textContent = title;
    els.bannerText.textContent = text;
    els.bannerBar.style.width = `${progress}%`;
  }

  function render() {
    els.screen.dataset.mode = state.mode;
    document.body.dataset.state = state.mode;
    renderFleet();
    renderPips();
    renderPreset();

    const activeDrone = state.drones[state.active];
    const soc = Math.round(activeDrone ? activeDrone.soc : 72);
    els.ringSoc.textContent = String(soc);
    if (els.ringLabel) els.ringLabel.textContent = `${state.active} SoC %`;
    els.ringProgress.style.strokeDashoffset = String(RING_C * (1 - clamp(activeDrone ? activeDrone.soc : 72, 0, 100) / 100));

    if (state.mode === 'manual') {
      const d = dronePresentation(state.active);
      els.feedRole.textContent = `${state.active} · MANUAL`;
      els.feedStatus.textContent = '飞手接管 · 自动调度暂停';
      if (els.trackBox) els.trackBox.style.opacity = '.72';
      setBanner('manual', `飞手已接管 ${state.active}`, `${d.roleCn} · 自动调度暂停 · 点击「交还自动」恢复`);
      els.cycleHint.textContent = '自动调度暂停';
      els.cycleBadge.innerHTML = '<i></i>MANUAL HOLD';
      els.cycleFill.style.width = '0%';
    } else if (state.mode === 'handoff' && state.handoff.active) {
      const p = clamp(state.handoff.progress, 0, 100);
      els.feedRole.textContent = `${state.handoff.from} → ${state.handoff.to}`;
      els.feedStatus.textContent = '主视频流转交中';
      if (els.trackBox) els.trackBox.style.opacity = '1';
      setBanner('handoff', '主视频流转交中', `${state.handoff.from} → ${state.handoff.to} · 自动校准 ${Math.round(p)}% · 保持跟拍不丢帧`, p);
      els.cycleHint.textContent = '轮转进行中';
      els.cycleBadge.innerHTML = '<i></i>SWITCHING';
      els.cycleFill.style.width = `${p}%`;
    } else {
      const d = dronePresentation(state.active);
      els.feedRole.textContent = `${state.active} · ${state.autoSchedule ? d.role : 'HOLD'}`;
      els.feedStatus.textContent = state.autoSchedule ? (state.round > 0 ? '新主机跟拍 · ON AIR' : '主机跟拍 · ON AIR') : '自动调度已暂停';
      if (els.trackBox) els.trackBox.style.opacity = '1';
      setBanner(null);
      if (!state.autoSchedule) {
        els.cycleHint.textContent = '自动调度已暂停';
        els.cycleBadge.innerHTML = '<i></i>AUTO OFF';
        els.cycleFill.style.width = '0%';
      } else {
        els.cycleHint.textContent = `预计 ${fmtShort(state.countdown)} 后`;
        els.cycleBadge.innerHTML = `<i></i>轮次 ${String(state.round + 1).padStart(2, '0')}`;
        // Relay-condition bar follows the active aircraft's real remaining-energy trajectory.
        const used = clamp((100 - (activeDrone ? activeDrone.soc : 72)) / (100 - TRIGGER_SOC) * 100, 0, 100);
        els.cycleFill.style.width = `${used}%`;
      }
    }

    // command buttons
    const sel = state.selected;
    if (state.mode === 'manual') {
      if (sel === state.active) {
        els.takeoverText.textContent = `手动接管中 ${state.active}`;
        els.takeoverBtn.disabled = true;
      } else {
        els.takeoverText.textContent = `切换接管 ${sel}`;
        els.takeoverBtn.disabled = false;
      }
    } else if (state.mode === 'handoff' && state.handoff.active) {
      els.takeoverText.textContent = `主画面交接中 ${state.handoff.from} → ${state.handoff.to}`;
      els.takeoverBtn.disabled = true;
    } else {
      els.takeoverText.textContent = `接管所选机 ${sel}`;
      els.takeoverBtn.disabled = false;
    }
    els.handoffBtn.disabled = state.mode === 'manual' || state.handoff.active || !state.autoSchedule;
    els.releaseBtn.disabled = state.mode !== 'manual';
    const autoLive = state.autoSchedule && state.mode !== 'manual';
    els.autoToggle.classList.toggle('on', autoLive);
    els.autoToggle.setAttribute('aria-pressed', String(autoLive));
    els.autoToggleText.textContent = state.mode === 'manual' ? '自动调度暂挂' : (state.autoSchedule ? '自动调度 ON' : '自动调度 OFF');
    els.clock.textContent = fmtClock(START_SECONDS + state.elapsed);
    els.recTime.textContent = fmtClock(REC_BASE + state.elapsed);
  }

  function toast(msg, kind = '') {
    els.toast.textContent = msg;
    els.toast.className = `toast show ${kind}`;
    clearTimeout(state.timers.toast);
    state.timers.toast = setTimeout(() => { els.toast.className = 'toast'; }, 2800);
  }

  function selectDrone(id) {
    state.selected = id;
    render();
  }

  function takeOver(id) {
    if (state.handoff.active || state.mode === 'handoff') return;
    clearTimers();
    state.mode = 'manual';
    state.active = id;
    state.selected = id;
    render();
    toast(`已接管 ${id} · 自动调度暂停 · 飞手拥有最高优先级`, 'good');
  }

  function releaseAuto() {
    if (state.mode !== 'manual') return;
    state.mode = 'auto';
    state.active = state.autoActive;
    state.selected = state.autoActive;
    render();
    toast('已交还自动 · 调度器重新接管编队', 'good');
  }

  function completeHandoff() {
    clearTimers();
    const { from, to } = state.handoff;
    state.handoff.active = false;
    state.handoff.completed = true;
    state.handoff.progress = 100;
    state.mode = 'auto';
    state.drones[from].soc = TRIGGER_SOC;
    state.drones[to].soc = Math.max(TRIGGER_SOC, state.drones[to].soc);
    state.recovering.add(from);
    state.recovering.delete(to);
    state.round += 1;
    state.autoActive = to;
    state.active = to;
    state.selected = to;
    state.countdown = countdownForSoc(state.drones[to].soc);
    render();
    const seconds = (100 / HANDOFF_STEP) * HANDOFF_INTERVAL_MS / 1000;
    toast(`交接完成 · ${to} 已接管主画面 · 全程 ${seconds.toFixed(1)} s · 覆盖无缺口`, 'good');
  }

  function beginHandoff(from, to) {
    clearTimers();
    state.mode = 'handoff';
    state.handoff = { active: true, progress: 0, from, to, completed: false };
    state.drones[from].soc = TRIGGER_SOC;
    state.active = from;
    state.selected = from;
    render();
    toast(`${from} 低于 20% 交接阈值 · 自动调度启动主视频流转交`, 'warn');
    state.timers.handoff = setInterval(() => {
      state.handoff.progress = Math.min(100, state.handoff.progress + HANDOFF_STEP);
      if (state.handoff.progress >= 100) completeHandoff(); else render();
    }, HANDOFF_INTERVAL_MS);
  }

  function startHandoff() {
    if (state.mode === 'manual') { toast('当前为手动接管，先点击「交还自动」再触发轮转', 'warn'); return; }
    if (!state.autoSchedule) { toast('自动调度已关闭，请先开启后再触发轮转', 'warn'); return; }
    if (state.handoff.active) return;
    if (state.handoff.completed || state.round > 0 || state.recovering.size > 0) resetBase();
    const from = state.active;
    const to = pickNextRelay(from);
    if (!to) { toast('暂无就绪备份机 · 请稍候回充', 'warn'); return; }
    beginHandoff(from, to);
  }

  function toggleAuto() {
    if (state.mode === 'manual') { toast('手动接管期间自动调度保持暂停', 'warn'); return; }
    if (state.handoff.active) { toast('交接进行中，暂不能更改自动调度', 'warn'); return; }
    state.autoSchedule = !state.autoSchedule;
    render();
    toast(state.autoSchedule ? '自动调度已开启 · 三机轮转继续' : '自动调度已暂停 · 飞手保持全权', state.autoSchedule ? 'good' : 'warn');
  }

  function tick() {
    if (FREEZE) return;
    state.elapsed += 1;
    if (state.mode === 'auto' && state.autoSchedule) {
      // Returned aircraft recharge only while autonomous scheduling is running.
      for (const id of Array.from(state.recovering)) {
        const d = state.drones[id];
        d.soc = Math.min(RECOVER_SOC, d.soc + RECHARGE_RATE);
        if (d.soc >= RECOVER_SOC - 1e-6) { d.soc = RECOVER_SOC; state.recovering.delete(id); }
      }
      if (!state.handoff.active) {
        const activeDrone = state.drones[state.active];
        state.countdown = Math.max(0, state.countdown - 1);
        activeDrone.soc = Math.max(TRIGGER_SOC, activeDrone.soc - DRAIN_RATE);
        if (state.countdown <= 0 || activeDrone.soc <= TRIGGER_SOC + 1e-6) {
          const to = pickNextRelay(state.active);
          if (to) { beginHandoff(state.active, to); return; }
          state.countdown = 1; // wait for a recovering wingmate
        }
      }
    }
    render();
  }

  // ---------- events ----------
  els.fleet.addEventListener('click', (e) => {
    const card = e.target.closest('.drone-card');
    if (!card) return;
    const id = card.dataset.drone;
    if (state.mode === 'manual' && id !== state.active && state.selected === id) {
      // Clicking the already-selected non-active card switches manual control.
      takeOver(id);
    } else {
      selectDrone(id);
      if (state.mode === 'auto') toast(state.selected === state.active ? `已选中 ${id} · 当前主画面信源` : `已选中 ${id} · 主画面仍来自 ${state.active}，可接管切换`);
      else if (state.mode === 'manual') toast(`已选中 ${id} · 点击「切换接管」改变控制对象`);
    }
  });
  $$('.pip').forEach(btn => btn.addEventListener('click', () => {
    selectDrone(btn.dataset.drone);
  }));
  els.presetRow.addEventListener('click', (e) => {
    const btn = e.target.closest('.preset');
    if (!btn) return;
    state.preset = btn.dataset.preset;
    render();
    toast(`镜头预设 → ${PRESETS[state.preset].label} · 取景演示已调整`);
  });
  els.takeoverBtn.addEventListener('click', () => takeOver(state.selected));
  els.releaseBtn.addEventListener('click', releaseAuto);
  els.handoffBtn.addEventListener('click', startHandoff);
  els.autoToggle.addEventListener('click', toggleAuto);
  els.resetBtn.addEventListener('click', () => {
    applyInitialState();
    render();
    toast('已复位到演示初始状态', 'good');
  });
  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'h') startHandoff();
    else if (k === 't') { if (!els.takeoverBtn.disabled) takeOver(state.selected); }
    else if (k === 'r') releaseAuto();
    else if (k === '1') selectDrone('U1');
    else if (k === '2') selectDrone('U2');
    else if (k === '3') selectDrone('U3');
  });
  window.addEventListener('resize', fitStage);

  fitStage();
  applyInitialState();
  render();
  if (!FREEZE) state.timers.clock = setInterval(tick, 1000);

  // Deterministic fast-forward hook for regression only; never enabled in the normal prototype URL.
  if (params.get('debug') === '1') {
    window.__FLIGHT_DECK_TEST__ = {
      snapshot: () => ({
        mode: state.mode, active: state.active, autoActive: state.autoActive, selected: state.selected,
        round: state.round, countdown: Math.round(state.countdown * 100) / 100,
        drones: JSON.parse(JSON.stringify(state.drones)), recovering: Array.from(state.recovering),
        handoff: { ...state.handoff }, fill: els.cycleFill.style.width,
        badge: els.cycleBadge.textContent, hint: els.cycleHint.textContent, feedRole: els.feedRole.textContent,
        pipLive: $$('.pip.live').map(b => b.dataset.drone), pipSelected: $$('.pip.selected').map(b => b.dataset.drone)
      }),
      advance: (seconds) => {
        for (let i = 0; i < seconds; i++) {
          if (state.mode === 'handoff' && state.handoff.active) completeHandoff();
          else tick();
        }
        return window.__FLIGHT_DECK_TEST__.snapshot();
      }
    };
  }
})();
