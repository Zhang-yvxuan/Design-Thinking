/*
 * 弧光 ARC-01 · 个人项目网站 v2.0（Phase 1）
 * 全部交互离线运行：无外部请求、无依赖、无跟踪。
 * 区块：01 滚动显现 / 导航 / 02 旅程曲线 / 03 外观分层 / 04 飞手平板状态 /
 *       05 仿真回放（只读原始 baseline trace） / 06 情景切换 / 07 天穹之眼图库与灯箱
 */
(function () {
  'use strict';

  const $ = (selector, context = document) => context.querySelector(selector);
  const $$ = (selector, context = document) => Array.from(context.querySelectorAll(selector));
  const pad2 = (n) => String(n).padStart(2, '0');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------------------
     01 · Reveal on first entry
     --------------------------------------------------------------------- */
  const revealNodes = $$('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealNodes.forEach((node) => node.classList.add('is-visible'));
  } else {
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -7% 0px', threshold: 0.06 });
    revealNodes.forEach((node) => revealObserver.observe(node));
  }

  /* ---------------------------------------------------------------------
     02 · Header: scroll progress, scrollspy, mobile menu
     --------------------------------------------------------------------- */
  const header = $('#siteHeader');
  const progressBar = $('#scrollProgress');
  const menuToggle = $('#menuToggle');
  const mobileMenu = $('#mobileMenu');
  const navLinks = $$('[data-nav]');
  const trackedSections = ['seeing', 'defining', 'design', 'relay', 'prototype', 'gallery'];
  let activeNav = '';
  let menuOpen = false;

  function closeMenu(restoreFocus = true) {
    if (!menuOpen) return;
    menuOpen = false;
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', '打开导航菜单');
    mobileMenu.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    if (restoreFocus) menuToggle.focus({ preventScroll: true });
  }
  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', () => {
      const next = !menuOpen;
      if (next) {
        menuOpen = true;
        menuToggle.setAttribute('aria-expanded', 'true');
        menuToggle.setAttribute('aria-label', '关闭导航菜单');
        mobileMenu.classList.add('is-open');
        document.body.classList.add('is-locked');
        const firstLink = mobileMenu.querySelector('a');
        // Wait briefly so the menu is visible before moving focus into it.
        window.setTimeout(() => {
          if (menuOpen && firstLink) firstLink.focus({ preventScroll: true });
        }, 40);
      } else {
        closeMenu(true);
      }
    });
    $$('a', mobileMenu).forEach((a) => a.addEventListener('click', () => closeMenu(true)));
    document.addEventListener('keydown', (event) => {
      if (!menuOpen) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (event.key !== 'Tab') return;
      // Keep keyboard focus inside the disclosure: toggle button + all menu links.
      const loop = [menuToggle].concat($$('a', mobileMenu));
      const first = loop[0];
      const last = loop[loop.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 1120) closeMenu(false);
    });
  }

  let scrollTicking = false;
  function paintScrollState() {
    const y = window.scrollY || window.pageYOffset || 0;
    const doc = document.documentElement;
    const max = Math.max(1, doc.scrollHeight - window.innerHeight);
    if (header) header.classList.toggle('is-scrolled', y > 14);
    if (progressBar) progressBar.style.transform = `scaleX(${Math.min(1, Math.max(0, y / max)).toFixed(5)})`;

    let current = '';
    const probe = y + 190;
    trackedSections.forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.offsetTop <= probe) current = id;
    });
    if (current !== activeNav) {
      activeNav = current;
      navLinks.forEach((a) => a.classList.toggle('is-active', a.dataset.nav === current));
    }
    scrollTicking = false;
  }
  window.addEventListener('scroll', () => {
    if (scrollTicking) return;
    scrollTicking = true;
    window.requestAnimationFrame(paintScrollState);
  }, { passive: true });
  window.addEventListener('load', paintScrollState);
  paintScrollState();

  /* ---------------------------------------------------------------------
     03 · Seven-stage journey — editorial curve with selectable stages
     --------------------------------------------------------------------- */
  const JOURNEY = [
    { stage: '出发前', title: '电池能撑多久，决定今天能拍多久。', action: '查天气、充电', touch: '天气预报、充电器', barrier: '电池能撑多久', need: '预判电量' },
    { stage: '集合出发', title: '还没出发，先商量今天到底拍谁。', action: '商量今天拍谁', touch: '同伴、车包', barrier: '怕拒绝会扫兴', need: '约定拍摄' },
    { stage: '前半程', title: '只想在停靠点确认一眼，不想因停车掉队。', action: '只在停靠点预览', touch: '车把、手机', barrier: '停车就会掉队', need: '保持节奏' },
    { stage: '想拍的一刻', title: '举起相机的那几秒，视线离开了路面。', action: '举机或请人配合', touch: '手机、运动相机', barrier: '视线离开路面', need: '专注骑行' },
    { stage: '途中突发', title: '不知是否在录，也不敢确认能不能停。', action: '人多降高度，起风收机', touch: '遥控器、返航键', barrier: '同伴不确定镜头是否正在工作', need: '看清状态，能叫停' },
    { stage: '收机返程', title: '换电时全队都在等，更怕换完还得重新找人。', action: '换电、检查素材', touch: '电池、回放界面', barrier: '同伴在旁等候', need: '换电接拍' },
    { stage: '当晚整理', title: '想分享的那一刻，翻遍相册却找不到关键几秒。', action: '挑出片段分享', touch: '相册、车友群', barrier: '找不到关键几秒', need: '定位片段' }
  ];
  const journeyTabs = $$('#journeyTabs [data-journey]');
  const journeyNodes = $$('.j-node');
  let journeyIndex = 4;

  function paintJourney(index, focus) {
    journeyIndex = index;
    const data = JOURNEY[index];
    const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    set('journeyIndex', pad2(index + 1));
    set('journeyTitle', data.title);
    set('journeyAction', data.action);
    set('journeyTouch', data.touch);
    set('journeyBarrier', data.barrier);
    set('journeyNeed', data.need);
    const kicker = $('.journey-kicker');
    if (kicker) kicker.textContent = data.stage;
    const journeyPanel = $('#journeyDetail');
    if (journeyPanel) journeyPanel.setAttribute('aria-labelledby', `journeyTab${index}`);
    journeyTabs.forEach((tab, i) => {
      const selected = i === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      tab.classList.toggle('is-active', selected);
      if (selected && focus) tab.focus({ preventScroll: true });
    });
    journeyNodes.forEach((node, i) => node.classList.toggle('is-active', i === index));
  }
  if (journeyTabs.length) {
    journeyTabs.forEach((tab, i) => {
      tab.id = `journeyTab${i}`;
      tab.setAttribute('aria-controls', 'journeyDetail');
      tab.addEventListener('click', () => paintJourney(i, false));
      tab.addEventListener('keydown', (event) => {
        let next = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (i + 1) % journeyTabs.length;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (i - 1 + journeyTabs.length) % journeyTabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = journeyTabs.length - 1;
        if (next === null) return;
        event.preventDefault();
        paintJourney(next, true);
      });
    });
    paintJourney(4, false);
  }

  /* ---------------------------------------------------------------------
     04 · Form-study layers
     --------------------------------------------------------------------- */
  const LAYERS = {
    shell: {
      code: 'LAYER 01 / SHELL', tab: 'layerTabShell',
      caption: '四个涵道与机身共面，中央脊线收腰，前后折面交叠，形成一片连续的白色翼面。'
    },
    rotors: {
      code: 'LAYER 02 / ROTORS', tab: 'layerTabRotors',
      caption: '弯掠桨叶沉入深色环框，从侧面看不到机臂与桨尖；四个涵道共同构成一套内收的动力单元。'
    },
    keel: {
      code: 'LAYER 03 / KEEL', tab: 'layerTabKeel',
      caption: '下壳、黑色腰线与主镜头构成石墨色底层，橙色镜圈标出拍摄方向，冰蓝灯带只作细节点睛。'
    }
  };
  const layerTabs = $$('.layer-tab');
  const layerImgs = $$('.layer-img');
  const layerPanel = $('#layerPanel');
  let layerIndex = 0;

  function paintLayer(index, focus) {
    layerIndex = index;
    const tab = layerTabs[index];
    const key = tab.dataset.layer;
    const data = LAYERS[key];
    layerTabs.forEach((btn, i) => {
      const selected = i === index;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
      if (selected && focus) btn.focus({ preventScroll: true });
    });
    layerImgs.forEach((img) => img.classList.toggle('is-active', img.dataset.layerImg === key));
    const code = $('#layerCode');
    const caption = $('#layerCaption');
    if (code) code.textContent = data.code;
    if (caption) caption.textContent = data.caption;
    if (layerPanel) layerPanel.setAttribute('aria-labelledby', data.tab);
  }
  if (layerTabs.length) {
    layerTabs.forEach((tab, i) => {
      tab.addEventListener('click', () => paintLayer(i, false));
      tab.addEventListener('keydown', (event) => {
        let next = null;
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (i + 1) % layerTabs.length;
        if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (i - 1 + layerTabs.length) % layerTabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = layerTabs.length - 1;
        if (next === null) return;
        event.preventDefault();
        paintLayer(next, true);
      });
    });
    paintLayer(0, false);
  }

  /* ---------------------------------------------------------------------
     05 · Flight-deck state gallery (tabs switch real exported frames)
     --------------------------------------------------------------------- */
  const DECK = {
    auto: {
      tab: 'deckTabAuto', label: 'AUTO / 自动轮转',
      title: '三机各在其位，<br class="deck-break">主画面持续供给。',
      text: 'U1 主拍 72%，U2 备份 91%，U3 抓拍 64%。在自动态点选另一架飞机只会“预选”它：实心 PIP 与黑底激活卡片仍属于真正的当前主机，直到飞手按下接管。'
    },
    handoff: {
      tab: 'deckTabHandoff', label: 'HANDOFF / 交接进行中',
      title: '先同步，再切流；<br class="deck-break">演示实跑 1.6 秒。',
      text: 'U1 降到 19%，U2 标记 SYNC 成为候补，深色玻璃交接横幅显示同步进度。演示完成后 U2 成为新的 RELAY，U1 转为 RETURN 开始回充整备；随后轮转按同一套状态机继续。'
    },
    takeover: {
      tab: 'deckTabTakeover', label: 'MANUAL / 飞手接管',
      title: '飞手一接管，<br class="deck-break">自动调度立刻让路。',
      text: '接管 U2 后，U2 的 PIP 才变为实心、卡片黑底高亮，白底横幅提示“飞手已接管 U2”。自动调度暂挂，计时与充放电暂停；可以切换接管对象，也可以“交还自动”回到接管前的状态。'
    }
  };
  const deckTabs = $$('.deck-tab');
  const deckImgs = $$('.deck-img');
  const deckPanel = $('#deckDisplay');

  function paintDeck(index, focus) {
    const tab = deckTabs[index];
    const key = tab.dataset.deck;
    const data = DECK[key];
    deckTabs.forEach((btn, i) => {
      const selected = i === index;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
      if (selected && focus) btn.focus({ preventScroll: true });
    });
    deckImgs.forEach((img) => img.classList.toggle('is-active', img.dataset.deckImg === key));
    const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    set('deckLabel', data.label);
    const deckTitle = $('#deckTitle');
    if (deckTitle) deckTitle.innerHTML = data.title;
    set('deckText', data.text);
    if (deckPanel) deckPanel.setAttribute('aria-labelledby', data.tab);
  }
  if (deckTabs.length) {
    deckTabs.forEach((tab, i) => {
      tab.addEventListener('click', () => paintDeck(i, false));
      tab.addEventListener('keydown', (event) => {
        let next = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (i + 1) % deckTabs.length;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (i - 1 + deckTabs.length) % deckTabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = deckTabs.length - 1;
        if (next === null) return;
        event.preventDefault();
        paintDeck(next, true);
      });
    });
    paintDeck(0, false);
  }

  /* ---------------------------------------------------------------------
     06 · Scenario lab — directly from scenarios.json
     --------------------------------------------------------------------- */
  const SCENARIO_META = {
    baseline_3000: {
      tag: '01 / BASELINE',
      name: '换电 18 s · 4 块备电 · 充电 800 s',
      note: '规则与参数都在可行区间：画面没有断过，备份也没有出现空窗。'
    },
    long_swap_60: {
      tag: '02 / SLOW SWAP',
      name: '换电延长到 60 s · 其余保持基线',
      note: '画面仍保持 100% 覆盖，但备份保障出现 54.9 s 空窗。只盯覆盖率，就会漏掉这次退化。'
    },
    few_spares_1: {
      tag: '03 / LOW BATTERY POOL',
      name: '仅 1 块备电 · 充电 1800 s',
      note: '备用电池池被耗尽后，轮转难以维持：主拍覆盖下降，同时出现长时间低冗余与应急返航。'
    }
  };
  const scenarioTabs = $$('.scenario-tabs [data-scenario]');
  const scenarioData = window.ARC_RELAY_DATA && window.ARC_RELAY_DATA.scenarios;
  function paintScenario(key) {
    if (!scenarioData) return;
    const s = scenarioData.find((item) => item.scenario === key);
    const meta = SCENARIO_META[key];
    if (!s || !meta) return;
    const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    set('scenarioTag', meta.tag);
    set('scenarioName', meta.name);
    set('scenarioNote', meta.note);
    set('scCover', s.cover_pct === 100 ? '100%' : `${s.cover_pct}%`);
    set('scRedundancy', `${s.low_redundancy_s.toFixed(1)} s`);
    set('scHandoff', s.handoff.replace('/', ' / '));
    set('scExtra', `换电 ${s.swaps} 次 · 应急返航 ${s.emergency} 次`);
    set('scLatency', `最长交接 ${s.handoff_max_latency_s.toFixed(1)} s`);
    const setHint = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    setHint('scHandoffHint', `平均延迟 ${s.handoff_mean_latency_s.toFixed(1)} s`);
    const coverStrong = $('#scCover');
    const redStrong = $('#scRedundancy');
    const handoffStrong = $('#scHandoff');
    const clear = (el) => { if (!el || !el.parentElement) return; el.parentElement.classList.remove('is-good', 'is-warning', 'is-critical'); };
    [coverStrong, redStrong, handoffStrong].forEach(clear);
    if (key === 'baseline_3000') {
      setHint('scCoverHint', '画面保持连续');
      setHint('scRedHint', '合格备份没有空窗');
      coverStrong.parentElement.classList.add('is-good');
      redStrong.parentElement.classList.add('is-good');
    } else if (key === 'long_swap_60') {
      setHint('scCoverHint', '主拍画面仍然连续');
      setHint('scRedHint', '合格备份出现空窗');
      coverStrong.parentElement.classList.add('is-warning');
      redStrong.parentElement.classList.add('is-warning');
    } else {
      setHint('scCoverHint', '部分时段失去主拍');
      setHint('scRedHint', '长时间没有合格备份');
      coverStrong.parentElement.classList.add('is-critical');
      redStrong.parentElement.classList.add('is-critical');
    }
    const scenarioPanel = $('#scenarioPanel');
    if (scenarioPanel) scenarioPanel.setAttribute('aria-labelledby', `scenarioTab-${key}`);
    scenarioTabs.forEach((btn) => {
      const selected = btn.dataset.scenario === key;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
    });
  }
  if (scenarioTabs.length) {
    scenarioTabs.forEach((btn, i) => {
      btn.id = `scenarioTab-${btn.dataset.scenario}`;
      btn.setAttribute('aria-controls', 'scenarioPanel');
      btn.addEventListener('click', () => paintScenario(btn.dataset.scenario));
      btn.addEventListener('keydown', (event) => {
        let next = null;
        if (event.key === 'ArrowRight') next = (i + 1) % scenarioTabs.length;
        if (event.key === 'ArrowLeft') next = (i - 1 + scenarioTabs.length) % scenarioTabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = scenarioTabs.length - 1;
        if (next === null) return;
        event.preventDefault();
        scenarioTabs[next].focus({ preventScroll: true });
        paintScenario(scenarioTabs[next].dataset.scenario);
      });
    });
    paintScenario('baseline_3000');
  }

  /* ---------------------------------------------------------------------
     07 · Relay replay — real baseline trace, read-only browser replay
     --------------------------------------------------------------------- */
  const canvas = $('#relayChart');
  const RD = window.ARC_RELAY_DATA;
  if (canvas && RD && RD.series && RD.series.u1_soc && RD.series.u1_soc.length) {
    const ctx = canvas.getContext('2d');
    const S = RD.series;
    const N = S.u1_soc.length;
    const interval = RD.interval;
    const duration = RD.duration;
    const DRONES = [
      { id: 'u1', short: 'U1', color: '#ff956f', soc: S.u1_soc, state: S.u1_state },
      { id: 'u2', short: 'U2', color: '#75d9ee', soc: S.u2_soc, state: S.u2_state },
      { id: 'u3', short: 'U3', color: '#b8a5ff', soc: S.u3_soc, state: S.u3_state }
    ];
    const STATE_TEXT = {
      NESTED: ['在巢待命', '尚未起飞'], TAKEOFF: ['起飞中', '正离开移动巢'], PENDING_LOCK: ['待锁定', '等待飞手指定'],
      READY: ['待命就绪', '等待角色分派'], RELAY: ['主拍跟拍中', '唯一主视频流'], FREE_BACKUP: ['高电备份', '保持 ≥ 50% 待命'],
      FREE_HIGHLIGHT: ['自由抓拍', '拍摄次要目标'], APPROACH: ['接近主机', '飞往重叠机位'], SWITCH: ['双机同拍', '同步切流中'],
      RTB: ['返航换电', '追向移动基站'], SWAP: ['换电中', '更换电池作业'], RELAUNCH: ['再起飞', '满电归队']
    };
    const RIDERS = ['骑手 A', '骑手 B', '骑手 C'];
    const riderLong = { rider_a: '骑手 A', rider_b: '骑手 B', rider_c: '骑手 C' };
    const handoffs = RD.events.filter((e) => e.type === 'handoff_complete').map((e) => ({ t: e.t, from: e.old_host, to: e.drone, latency: e.latency }));
    const mainSwitches = RD.events.filter((e) => e.type === 'main_switch');

    function eventText(e) {
      const d = e.drone || '';
      switch (e.type) {
        case 'mission': return '收到起飞指令：三架 ARC-01 从移动基站起飞。';
        case 'operator': return '飞手锁定主目标与次目标，三机进入 READY。';
        case 'main_switch': return `飞手确认切换主目标：${riderLong[e.old] || e.old} → ${riderLong[e.new] || e.new}。`;
        case 'rtb_start':
          if (e.msg === 'handoff_complete') return null;
          if (e.msg === 'prealert_recharge') return `${d} 提前返航：为预调度回充整备。`;
          if (e.msg === 'backup_recharge') return `${d} 备份电量触及阈值，返航轮转。`;
          return `${d} 返航，飞向移动基站。`;
        case 'docked': return `${d} 抵达移动基站，准备换电。`;
        case 'swap_start': return `${d} 取用一块预充满的电池，开始换电。`;
        case 'swap_done': return `${d} 换电完成，SoC 回到 100%。`;
        case 'relaunch': return `${d} 从移动基站再次起飞。`;
        case 'handoff_trigger': return `${d} 电量降至约 ${Math.round(e.trigger_soc * 100)}%，触发交接；${e.incoming} 前往接班。`;
        case 'handoff_overlap': return `${d} 抵达重叠机位，双机开始同拍。`;
        case 'handoff_complete': return `${e.old_host} → ${e.drone} 原子切流完成，主画面已由 ${e.drone} 接下（触发→切流 ${e.latency.toFixed(1)} s）。`;
        case 'backup_rotate': return `${d} 退位返航：另一架已守住高电备份位。`;
        case 'highlight_preempt': return `${d} 从自由抓拍转为高电备份。`;
        case 'simulation_end': return '3000 s 基线仿真结束：主拍覆盖 100%，低冗余 0.0 s，4 / 4 交接成功。';
        default: return null;
      }
    }
    const timelineEvents = RD.events
      .map((e) => ({ t: e.t, text: eventText(e) }))
      .filter((e) => e.text !== null)
      .sort((a, b) => a.t - b.t);
    const FALLBACK_EVENT = '等待起飞指令。';

    function fmtClock(sec) {
      const tenths = Math.max(0, Math.round(sec * 10));
      const totalSec = Math.floor(tenths / 10);
      const m = Math.floor(totalSec / 60);
      const rem = tenths - m * 600;
      return `${pad2(m)}:${pad2(Math.floor(rem / 10))}.${rem % 10}`;
    }
    function fmtTick(sec) {
      const m = Math.floor(sec / 60);
      const s = Math.round(sec % 60);
      return `${pad2(m)}:${pad2(s)}`;
    }

    const dom = {
      time: $('#relayTime'), phase: $('#relayPhase'), rider: $('#relayRider'), host: $('#relayHost'), next: $('#relayNext'),
      play: $('#relayPlay'), playLabel: $('#relayPlayLabel'), restart: $('#relayRestart'), scrubber: $('#relayScrubber'),
      event: $('#relayEvent'), poolReady: $('#poolReady'), poolCharging: $('#poolCharging'), poolCells: $('#poolCells'),
      speedButtons: $$('.speed-switch [data-speed]'), jumpButtons: $$('[data-relay-jump]')
    };
    const poolCells = [];
    if (dom.poolCells) {
      dom.poolCells.innerHTML = '';
      for (let i = 0; i < 6; i++) {
        const cell = document.createElement('span');
        cell.className = 'pool-cell';
        dom.poolCells.appendChild(cell);
        poolCells.push(cell);
      }
    }
    let relayTime = 0;
    let relayPlaying = false;
    let relaySpeed = 120;
    let lastTs = 0;
    let rafId = null;
    let chartW = 0;
    let chartH = 0;
    let chartDpr = 1;

    function sampleIndex(time) {
      return Math.min(N - 1, Math.max(0, Math.floor((time + 0.0001) / interval)));
    }
    function resizeChart() {
      const wrap = $('#chartWrap');
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(220, Math.round(rect.width));
      const h = Math.max(180, Math.round(rect.height));
      const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      if (w === chartW && h === chartH && dpr === chartDpr) return;
      chartW = w; chartH = h; chartDpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    function drawChart(time) {
      resizeChart();
      const w = chartW;
      const h = chartH;
      if (!w || !h) return;
      const compact = w < 520;
      const padL = compact ? 33 : 42;
      const padR = compact ? 9 : 15;
      const padT = 25;
      const padB = compact ? 24 : 29;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const xOf = (t) => padL + (t / duration) * plotW;
      const yOf = (soc) => padT + (1 - soc) * plotH;
      ctx.setTransform(chartDpr, 0, 0, chartDpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Soft background bands: who currently owns the main video stream.
      let runHost = -1;
      let runStart = 0;
      for (let i = 0; i <= N; i++) {
        let host = -1;
        if (i < N) {
          for (let d = 0; d < 3; d++) if (DRONES[d].state[i] === 4) { host = d; break; }
        }
        if (host !== runHost) {
          if (runHost >= 0 && i > runStart) {
            ctx.fillStyle = DRONES[runHost].color;
            ctx.globalAlpha = 0.065;
            const x1 = xOf(runStart * interval);
            const x2 = xOf(Math.min(duration, i * interval));
            ctx.fillRect(x1, padT, x2 - x1, plotH);
          }
          runHost = host;
          runStart = i;
        }
      }
      ctx.globalAlpha = 1;

      // Horizontal grid + SoC labels.
      const ticks = [0, 0.25, 0.5, 0.75, 1];
      ctx.lineWidth = 1;
      ctx.font = '500 9px "JetBrains Mono", Consolas, monospace';
      ticks.forEach((v) => {
        const y = Math.round(yOf(v)) + 0.5;
        ctx.strokeStyle = v === 0 ? 'rgba(166,203,225,.22)' : 'rgba(166,203,225,.085)';
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
        ctx.fillStyle = 'rgba(208,228,242,.88)';
        ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.round(v * 100)}%`, padL - 7, y);
      });

      // Emphasised thresholds.
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = 'rgba(117,218,238,.56)';
      const y50 = Math.round(yOf(0.5)) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, y50); ctx.lineTo(w - padR, y50); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,150,112,.64)';
      const y20 = Math.round(yOf(0.2)) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, y20); ctx.lineTo(w - padR, y20); ctx.stroke();
      ctx.restore();
      ctx.font = '500 8.5px "JetBrains Mono", Consolas, monospace';
      ctx.textBaseline = 'bottom';
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,183,156,.98)';
      if (!compact) ctx.fillText('20% 触发', w - padR - 4, y20 - 4);
      ctx.fillStyle = 'rgba(170,237,250,.96)';
      if (!compact) ctx.fillText('50% 备份', w - padR - 4, y50 - 4);

      // X axis ticks.
      const tickStep = compact ? 1000 : 500;
      ctx.textBaseline = 'top';
      ctx.font = '500 9px "JetBrains Mono", Consolas, monospace';
      for (let sec = 0; sec <= duration; sec += tickStep) {
        const x = xOf(sec);
        ctx.strokeStyle = 'rgba(166,203,225,.19)';
        ctx.beginPath(); ctx.moveTo(x, h - padB); ctx.lineTo(x, h - padB + 4); ctx.stroke();
        ctx.fillStyle = 'rgba(198,222,239,.82)';
        ctx.textAlign = sec === 0 ? 'left' : sec === duration ? 'right' : 'center';
        ctx.fillText(fmtTick(sec), x, h - padB + 7);
      }

      // Handoff markers.
      ctx.font = '600 9px "JetBrains Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';
      handoffs.forEach((h, i) => {
        const x = Math.round(xOf(h.t)) + 0.5;
        ctx.save();
        ctx.setLineDash([2, 5]);
        ctx.strokeStyle = time >= h.t ? 'rgba(255,177,147,.38)' : 'rgba(203,223,238,.2)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, yOf(0)); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = time >= h.t ? '#ffc0a3' : 'rgba(218,233,245,.84)';
        ctx.textAlign = i === handoffs.length - 1 ? 'right' : 'left';
        ctx.fillText(`H${i + 1}`, x + (i === handoffs.length - 1 ? -4 : 4), padT - 11);
      });

      // Full curves, dimmed; then current progress bright.
      DRONES.forEach((drone) => {
        ctx.beginPath();
        for (let i = 0; i < N; i++) {
          const x = xOf(i * interval);
          const y = yOf(drone.soc[i]);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.strokeStyle = drone.color;
        ctx.globalAlpha = 0.32;
        ctx.lineWidth = 1.35;
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
      const idx = sampleIndex(time);
      DRONES.forEach((drone) => {
        ctx.beginPath();
        for (let i = 0; i <= idx; i++) {
          const x = xOf(i * interval);
          const y = yOf(drone.soc[i]);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = drone.color;
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.shadowColor = drone.color;
        ctx.shadowBlur = 7;
        ctx.stroke();
        ctx.shadowBlur = 0;
      });

      // Playhead + live sample dots.
      const px = xOf(time);
      ctx.save();
      ctx.strokeStyle = 'rgba(246,251,255,.74)';
      ctx.lineWidth = 1;
      ctx.shadowColor = 'rgba(115,216,235,.85)';
      ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, yOf(0)); ctx.stroke();
      ctx.restore();
      DRONES.forEach((drone) => {
        const dx = xOf(idx * interval);
        const dy = yOf(drone.soc[idx]);
        ctx.save();
        ctx.beginPath();
        ctx.arc(dx, dy, 4.1, 0, Math.PI * 2);
        ctx.fillStyle = drone.color;
        ctx.shadowColor = drone.color;
        ctx.shadowBlur = 9;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#081521';
        ctx.stroke();
        ctx.restore();
      });
    }

    function currentEvent(time) {
      let found = null;
      for (let i = 0; i < timelineEvents.length; i++) {
        if (timelineEvents[i].t <= time + 0.0001) found = timelineEvents[i]; else break;
      }
      return found ? found.text : FALLBACK_EVENT;
    }

    function renderRelay() {
      const idx = sampleIndex(relayTime);
      const states = DRONES.map((d) => RD.states[d.state[idx]]);
      if (dom.time) dom.time.textContent = fmtClock(relayTime);
      if (dom.scrubber) {
        dom.scrubber.value = relayTime.toFixed(1);
        dom.scrubber.style.setProperty('--fill', `${Math.min(100, (relayTime / duration) * 100).toFixed(2)}%`);
      }
      let phase = '待命 · 等待起飞';
      if (relayTime >= 2 && relayTime < 12.1) phase = '起飞 · 待锁定';
      else if (relayTime >= 12.1) {
        if (states.includes('SWITCH') || states.includes('APPROACH')) phase = '轮转交接中';
        else phase = (relayTime >= duration - 0.26) ? '任务完成' : '全程跟拍中';
      }
      if (dom.phase) dom.phase.textContent = phase;
      if (dom.rider) dom.rider.textContent = relayTime < 12.1 ? '待锁定' : RIDERS[S.main[idx]];
      const relayDrone = DRONES.find((d, i) => states[i] === 'RELAY');
      if (dom.host) {
        dom.host.textContent = relayDrone ? `${relayDrone.short} · 主拍` : (states.includes('SWITCH') ? '同步切流中' : '—');
        dom.host.style.color = relayDrone ? relayDrone.color : '';
      }
      const nextHandoff = handoffs.find((h) => h.t > relayTime + 0.0001);
      if (dom.next) dom.next.textContent = nextHandoff ? fmtClock(nextHandoff.t - relayTime) : '全部完成';

      DRONES.forEach((drone, i) => {
        const stateName = states[i];
        const [zh, note] = STATE_TEXT[stateName] || [stateName, ''];
        const prefix = drone.id;
        const elState = document.getElementById(`${prefix}State`);
        const elSoc = document.getElementById(`${prefix}Soc`);
        const elBar = document.getElementById(`${prefix}Bar`);
        const elCode = document.getElementById(`${prefix}Code`);
        const elNote = document.getElementById(`${prefix}Note`);
        const card = $(`.drone-card[data-drone="${prefix}"]`);
        if (elState) elState.textContent = zh;
        if (elSoc) elSoc.textContent = String(Math.round(drone.soc[idx] * 100));
        if (elBar) elBar.style.width = `${Math.max(0, Math.min(100, drone.soc[idx] * 100)).toFixed(1)}%`;
        if (elCode) elCode.textContent = stateName;
        if (elNote) elNote.textContent = note;
        if (card) card.classList.toggle('is-relay', stateName === 'RELAY');
      });
      const ready = S.ready[idx];
      const charging = S.charging[idx];
      if (dom.poolReady) dom.poolReady.textContent = String(ready);
      if (dom.poolCharging) dom.poolCharging.textContent = String(charging);
      poolCells.forEach((cell, i) => {
        cell.className = 'pool-cell' + (i < ready ? ' ready' : i < ready + charging ? ' charging' : '');
      });
      if (dom.event) {
        dom.event.innerHTML = `<span>${fmtClock(relayTime)}</span>${currentEvent(relayTime)}`;
      }
      drawChart(relayTime);
    }

    function paintPlayButton() {
      if (!dom.play) return;
      const icon = dom.play.querySelector('i');
      if (icon) icon.textContent = relayPlaying ? 'Ⅱ' : '▶';
      if (dom.playLabel) dom.playLabel.textContent = relayPlaying ? '暂停回放' : (relayTime >= duration - 0.05 ? '重播回放' : '播放回放');
      dom.play.setAttribute('aria-label', relayPlaying ? '暂停仿真回放' : '播放仿真回放');
      dom.play.setAttribute('aria-pressed', String(relayPlaying));
    }
    function pauseRelay() {
      relayPlaying = false;
      lastTs = 0;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = null;
      paintPlayButton();
    }
    function frame(ts) {
      if (!relayPlaying) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.12, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      relayTime = Math.min(duration, relayTime + dt * relaySpeed);
      renderRelay();
      if (relayTime >= duration) {
        pauseRelay();
        return;
      }
      rafId = window.requestAnimationFrame(frame);
    }
    function playRelay() {
      if (relayPlaying) { pauseRelay(); return; }
      if (relayTime >= duration - 0.05) relayTime = 0;
      relayPlaying = true;
      lastTs = 0;
      paintPlayButton();
      rafId = window.requestAnimationFrame(frame);
    }
    function seekRelay(value) {
      pauseRelay();
      relayTime = Math.min(duration, Math.max(0, Number(value) || 0));
      renderRelay();
      paintPlayButton();
    }
    if (dom.play) dom.play.addEventListener('click', playRelay);
    if (dom.restart) dom.restart.addEventListener('click', () => seekRelay(0));
    if (dom.scrubber) dom.scrubber.addEventListener('input', () => seekRelay(parseFloat(dom.scrubber.value)));
    dom.speedButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.speed === String(relaySpeed) ? 'true' : 'false');
      btn.addEventListener('click', () => {
        relaySpeed = Number(btn.dataset.speed) || 120;
        dom.speedButtons.forEach((b) => {
          const selected = b === btn;
          b.classList.toggle('is-active', selected);
          b.setAttribute('aria-pressed', String(selected));
        });
        lastTs = 0;
      });
    });
    dom.jumpButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = Number(btn.dataset.relayJump) + 0.5;
        seekRelay(Math.min(duration, target));
      });
    });
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => { drawChart(relayTime); });
      ro.observe($('#chartWrap'));
    } else {
      window.addEventListener('resize', () => drawChart(relayTime));
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => drawChart(relayTime));
    // Small public debug surface for automated regression; not linked to any external service.
    window.arcReplay = {
      seek: (value) => { seekRelay(value); return relayTime; },
      play: () => { if (!relayPlaying) playRelay(); return relayPlaying; },
      pause: () => { pauseRelay(); return relayPlaying; },
      state: () => ({ time: relayTime, playing: relayPlaying, speed: relaySpeed, index: sampleIndex(relayTime) })
    };
    renderRelay();
    paintPlayButton();
  }

  /* ---------------------------------------------------------------------
     08 · Sky Gaze gallery + native dialog lightbox
     --------------------------------------------------------------------- */
  const gallery = window.ARC_GALLERY;
  const grid = $('#galleryGrid');
  const dialog = $('#galleryDialog');
  if (Array.isArray(gallery) && grid) {
    const filterButtons = $$('.filter-btn');
    const galleryCount = $('#galleryCount');
    const seriesLabel = { a: 'A 系列 · 飞行姿态', b: 'B 系列 · 天空之眼' };
    let activeFilter = 'all';
    let filtered = gallery.slice();
    let currentCode = null;
    let lastOpener = null;
    let cards = [];

    function makeCard(item, visibleIndex) {
      const slug = item.code.toLowerCase();
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `gallery-card${item.wide ? ' is-wide' : ''}`;
      button.dataset.code = item.code;
      button.dataset.series = item.series;
      button.style.setProperty('--i', visibleIndex);
      button.setAttribute('aria-label', `放大查看 ${item.code} ${item.title}：${item.scene}。AI 生成概念图，非实拍。`);
      const img = document.createElement('img');
      img.src = `assets/gallery/thumb/${slug}.webp`;
      img.width = 900; img.height = 506;
      img.alt = `${item.code} ${item.title}：${item.desc}`;
      img.loading = visibleIndex < 8 ? 'eager' : 'lazy';
      img.decoding = 'async';
      const code = document.createElement('span');
      code.className = 'gallery-code';
      code.textContent = `${item.code} · ${item.series.toUpperCase()}`;
      const cap = document.createElement('span');
      cap.className = 'gallery-caption';
      const strong = document.createElement('strong');
      strong.textContent = item.title;
      const small = document.createElement('small');
      small.textContent = item.scene;
      cap.append(strong, small);
      button.append(img, code, cap);
      button.addEventListener('click', () => openLightbox(item.code, button));
      return button;
    }

    function buildGallery() {
      grid.innerHTML = '';
      cards = gallery.map((item, i) => {
        const card = makeCard(item, i);
        grid.appendChild(card);
        return card;
      });
      applyFilter('all', false);
    }

    function applyFilter(filter, animateCards) {
      activeFilter = filter;
      filtered = filter === 'all' ? gallery.slice() : gallery.filter((item) => item.series === filter);
      const visibleCodes = new Set(filtered.map((item) => item.code));
      let order = 0;
      cards.forEach((card) => {
        const show = visibleCodes.has(card.dataset.code);
        card.classList.toggle('is-hidden', !show);
        if (show) {
          card.style.setProperty('--i', order++);
          if (animateCards && !reduceMotion) {
            card.style.animation = 'none';
            void card.offsetWidth;
            card.style.animation = '';
          }
        }
      });
      filterButtons.forEach((btn) => {
        const selected = btn.dataset.filter === filter;
        btn.classList.toggle('is-active', selected);
        btn.setAttribute('aria-pressed', String(selected));
      });
      if (galleryCount) {
        if (filter === 'all') galleryCount.textContent = '点开任意一帧，查看大图与机位说明。';
        else if (filter === 'a') galleryCount.textContent = 'A 系列 · 飞行姿态｜17 帧：真实模型机位底稿 → Seedream 5.5 图生图。';
        else galleryCount.textContent = 'B 系列 · 天空之眼｜13 帧：换成天空的视点，看骑手与车队。';
      }
    }

    filterButtons.forEach((btn) => btn.addEventListener('click', () => applyFilter(btn.dataset.filter, true)));

    function currentGalleryIndex() {
      return filtered.findIndex((item) => item.code === currentCode);
    }
    function paintLightbox() {
      const index = currentGalleryIndex();
      if (index < 0) return;
      const item = filtered[index];
      const slug = item.code.toLowerCase();
      const img = $('#lbImage');
      img.src = `assets/gallery/${slug}.webp`;
      img.alt = `${item.code} ${item.title}：${item.desc}`;
      $('#lbCode').textContent = item.code;
      $('#lbSeries').textContent = seriesLabel[item.series];
      $('#lbCounter').textContent = `${pad2(index + 1)} / ${pad2(filtered.length)}`;
      $('#lbTitle').textContent = item.title;
      $('#lbScene').textContent = `${item.scene}  /  ${item.shot}`;
      $('#lbDesc').textContent = item.desc;
      const tags = $('#lbTags');
      tags.replaceChildren();
      item.tags.forEach((tag) => {
        const span = document.createElement('span');
        span.textContent = `# ${tag}`;
        tags.appendChild(span);
      });
    }
    function openLightbox(code, opener) {
      currentCode = code;
      lastOpener = opener || null;
      paintLightbox();
      if (dialog && typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else if (dialog) {
        dialog.setAttribute('open', '');
      }
      document.body.classList.add('is-locked');
    }
    function closeLightbox() {
      if (!dialog) return;
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      else {
        dialog.removeAttribute('open');
        finishClose();
      }
    }
    function finishClose() {
      document.body.classList.remove('is-locked');
      const img = $('#lbImage');
      if (img) img.removeAttribute('src');
      if (lastOpener && document.contains(lastOpener)) lastOpener.focus({ preventScroll: true });
      lastOpener = null;
    }
    function stepLightbox(step) {
      const index = currentGalleryIndex();
      if (index < 0 || !filtered.length) return;
      const next = (index + step + filtered.length) % filtered.length;
      currentCode = filtered[next].code;
      paintLightbox();
    }
    if (dialog) {
      $('#lbClose').addEventListener('click', closeLightbox);
      $('#lbPrev').addEventListener('click', () => stepLightbox(-1));
      $('#lbNext').addEventListener('click', () => stepLightbox(1));
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) closeLightbox();
      });
      dialog.addEventListener('close', finishClose);
      dialog.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') { event.preventDefault(); stepLightbox(-1); }
        if (event.key === 'ArrowRight') { event.preventDefault(); stepLightbox(1); }
      });
    }
    buildGallery();
  }

  /* ---------------------------------------------------------------------
     09 · Small progressive enhancement: warm up neighbouring full images
     --------------------------------------------------------------------- */
  if ('requestIdleCallback' in window && Array.isArray(window.ARC_GALLERY)) {
    window.requestIdleCallback(() => {
      ['a01', 'a16', 'b02', 'b06'].forEach((slug) => { const img = new Image(); img.src = `assets/gallery/${slug}.webp`; });
    }, { timeout: 4000 });
  }
})();
