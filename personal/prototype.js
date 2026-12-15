/* RideFollow interactive prototype — a deterministic, browser-only state machine.
   No network, no flight control: this is a design-thinking desktop prototype. */
(function () {
  'use strict';

  const RIDERS = {
    lu: { name: '陆一鸣（小陆）', short: '小陆' },
    zhe: { name: '阿哲', short: '阿哲' },
    zhou: { name: '小周', short: '小周' }
  };

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));

  const el = {
    riderCards: $$('.rider-card'),
    tagToggle: $('#tagToggle'),
    preselectHint: $('#preselectHint'),
    recPill: $('#recPill'),
    deviceStage: $('#deviceStage'),
    ledCode: $('#ledCode'),
    ledLabel: $('#ledLabel'),
    viewfinder: $('#viewfinder'),
    vfState: $('#vfState'),
    vfOverlay: $('#vfOverlay'),
    vfBottomText: $('#vfBottomText'),
    vfRiders: $$('.vf-rider'),
    statusDesc: $('#statusDesc'),
    btnReset: $('#btnReset'),
    btnStart: $('#btnStart'),
    btnPauseRecord: $('#btnPauseRecord'),
    btnCompanion: $('#btnCompanion'),
    btnLand: $('#btnLand'),
    btnShortOcclude: $('#btnShortOcclude'),
    btnLongOcclude: $('#btnLongOcclude'),
    btnSimilar: $('#btnSimilar'),
    btnSwap: $('#btnSwap'),
    companionPanel: $('#companionPanel'),
    reviewBox: $('#reviewBox'),
    btnAcceptPause: $('#btnAcceptPause'),
    btnDeclinePause: $('#btnDeclinePause'),
    btnConfirm: $('#btnConfirm'),
    logList: $('#logList'),
    logCount: $('#logCount'),
    handoverDialog: $('#handoverDialog'),
    handoverCopy: $('#handoverCopy'),
    handoverCancel: $('#handoverCancel'),
    handoverConfirm: $('#handoverConfirm'),
    swapDialog: $('#swapDialog'),
    swapSteps: $$('#swapSteps li'),
    swapTimer: $('#swapTimer'),
    swapCancel: $('#swapCancel'),
    swapNext: $('#swapNext')
  };

  const state = {
    target: 'lu',
    tagOn: true,
    flight: 'grounded',        // grounded | flying | swapping
    track: 'idle',             // idle | tracking | lost | review
    recording: false,
    companionPending: false,
    overlayText: null,
    occlKind: null,
    occlDeadline: 0,
    occlTimeout: null,
    occlTick: null,
    similarTimeout: null,
    pendingHandover: null,
    swapStep: 0,
    swapStart: 0,
    swapTick: null,
    swapPrevRecording: false,
    swapElapsed: null,
    logEntries: []
  };

  const pad = (n) => String(n).padStart(2, '0');
  function stamp() {
    const d = new Date();
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  const shortOf = (id) => RIDERS[id].short;
  const fullOf = (id) => RIDERS[id].name;

  function log(text, tone) {
    const entry = { time: stamp(), text, tone: tone || 'muted' };
    state.logEntries.unshift(entry);
    state.logEntries = state.logEntries.slice(0, 40);
    paintLog();
  }

  function paintLog() {
    el.logList.textContent = '';
    state.logEntries.forEach((entry) => {
      const li = document.createElement('li');
      li.className = 'log-item ' + entry.tone;
      const time = document.createElement('time');
      time.textContent = entry.time;
      const span = document.createElement('span');
      span.textContent = entry.text;
      li.append(time, span);
      el.logList.append(li);
    });
    el.logCount.textContent = String(state.logEntries.length);
  }

  function clearOcclusion() {
    if (state.occlTimeout) { clearTimeout(state.occlTimeout); state.occlTimeout = null; }
    if (state.occlTick) { clearInterval(state.occlTick); state.occlTick = null; }
    state.occlKind = null;
    state.occlDeadline = 0;
  }

  function clearSimilar() {
    if (state.similarTimeout) { clearTimeout(state.similarTimeout); state.similarTimeout = null; }
    state.overlayText = null;
  }

  function statusInfo() {
    if (state.flight === 'grounded') {
      return {
        color: 'off', code: 'STANDBY', label: '待机',
        desc: '在地面指定拍摄目标，点击「开始跟拍」。',
        vfState: 'STANDBY', bottom: '地面预览 · 尚未起飞', view: 'idle'
      };
    }
    if (state.flight === 'swapping') {
      return {
        color: 'off', code: 'SWAPPING', label: '换电中',
        desc: '<strong>已停拍、停桨</strong>：正在更换电池；完成复核后重新开拍。',
        vfState: 'SWAPPING', bottom: '换电中 · 已停拍停桨', view: 'idle'
      };
    }
    if (state.companionPending) {
      return {
        color: 'orange', code: 'PAUSE REQUEST', label: '橙灯 · 同行者请求',
        desc: '<strong>同行者请求暂停拍摄</strong>：设备亮起橙色呼吸灯，等待负责人响应。',
        vfState: 'REQUEST', bottom: '同行者请求 · 等待负责人响应', view: state.recording ? 'rec' : 'paused'
      };
    }
    if (state.track === 'lost') {
      const remain = Math.max(0, (state.occlDeadline - performance.now()) / 1000);
      return {
        color: 'yellow', code: 'SIGNAL LOST', label: '黄灯 · 短时丢失',
        desc: '目标暂时被遮挡，<strong>原地悬停</strong>等待找回。若 ' + remain.toFixed(1) + ' 秒内仍未重新识别，将转入红灯复核。',
        vfState: 'SIGNAL LOST', bottom: '已锁定 · ' + shortOf(state.target) + ' · 暂时丢失', view: 'lost'
      };
    }
    if (state.track === 'review') {
      return {
        color: 'red', code: 'NEED REVIEW', label: '红灯 · 需要复核',
        desc: '超过 3 秒仍未确认目标：<strong>停止跟随、原地悬停</strong>，等待负责人确认或交接。',
        vfState: 'NEED REVIEW', bottom: '停止跟随 · 等待人工接管', view: 'review'
      };
    }
    if (state.track === 'tracking' && state.recording) {
      return {
        color: 'green', code: 'TRACKING · REC', label: '绿灯 · 跟随中',
        desc: '已锁定 <strong>' + shortOf(state.target) + '</strong>，正常跟拍与录像中。',
        vfState: 'TRACKING', bottom: '跟随中 · ' + shortOf(state.target) + ' · REC', view: 'rec'
      };
    }
    if (state.track === 'tracking' && !state.recording) {
      return {
        color: 'white', code: 'TRACKING · PAUSED', label: '白灯 · 已停录',
        desc: '仍锁定 <strong>' + shortOf(state.target) + '</strong>；<strong>暂停录像 ≠ 降落</strong>，飞行状态不变。',
        vfState: 'PAUSED', bottom: '已停录 · 仍锁定 ' + shortOf(state.target), view: 'paused'
      };
    }
    return { color: 'off', code: 'STANDBY', label: '待机', desc: '', vfState: 'STANDBY', bottom: '', view: 'idle' };
  }

  function render() {
    const info = statusInfo();
    el.deviceStage.dataset.color = info.color;
    el.ledCode.textContent = info.code;
    el.ledLabel.textContent = info.label;
    el.statusDesc.innerHTML = info.desc;

    el.viewfinder.dataset.view = info.view;
    el.vfState.textContent = info.vfState;
    el.vfBottomText.textContent = info.bottom;

    // overlay: temporary similar-jersey message has priority; otherwise state overlays
    let overlay = state.overlayText;
    if (!overlay && state.flight === 'flying') {
      if (state.track === 'lost') overlay = '目标被遮挡 · 等待重新出现';
      else if (state.track === 'review') overlay = '停止跟随 · 原地悬停 · 等待人工复核';
    }
    el.vfOverlay.textContent = overlay || '';
    el.vfOverlay.classList.toggle('is-visible', Boolean(overlay));

    // rider cards
    el.riderCards.forEach((card) => {
      const selected = card.dataset.rider === state.target;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-pressed', String(selected));
    });
    el.vfRiders.forEach((node) => {
      const isTarget = node.dataset.vfr === state.target;
      node.classList.toggle('is-target', isTarget);
      node.classList.toggle('no-tag', isTarget && !state.tagOn);
    });

    el.recPill.dataset.on = String(state.recording && state.flight === 'flying');
    el.recPill.textContent = state.flight === 'grounded' ? '● 未录制' : state.recording ? '● 录制中' : '已停录';

    el.preselectHint.textContent = state.flight === 'grounded' ? '开拍前可改' : '飞行中：换人需确认交接';

    const flying = state.flight === 'flying';
    const normal = flying && state.track === 'tracking';
    const requestOpen = state.companionPending;
    el.btnStart.disabled = state.flight !== 'grounded';
    el.btnLand.disabled = !flying;
    el.btnPauseRecord.disabled = !normal || requestOpen;
    el.btnCompanion.disabled = !normal || requestOpen;
    el.btnShortOcclude.disabled = !normal || requestOpen;
    el.btnLongOcclude.disabled = !normal || requestOpen;
    el.btnSimilar.disabled = !normal || requestOpen;
    el.btnSwap.disabled = !normal || requestOpen;
    el.tagToggle.disabled = state.flight !== 'grounded';

    el.companionPanel.hidden = !requestOpen;
    el.reviewBox.hidden = !(flying && state.track === 'review');
    el.btnConfirm.textContent = '确认仍是 ' + shortOf(state.target);
  }

  // ---------- occlusion simulation ----------
  function tickOcclusion() {
    if (state.flight === 'flying' && state.track === 'lost') {
      const info = statusInfo();
      el.statusDesc.innerHTML = info.desc;
    }
  }

  function startOcclusion(kind) {
    if (state.flight !== 'flying' || state.track !== 'tracking' || state.companionPending) return;
    clearOcclusion();
    clearSimilar();
    const duration = kind === 'short' ? 1200 : 3000;
    state.track = 'lost';
    state.occlKind = kind;
    state.occlDeadline = performance.now() + duration;
    log(kind === 'short'
      ? '目标被遮挡（约 1.2 秒）：黄灯，原地悬停等待找回。'
      : '目标被遮挡超过 3 秒：黄灯等待；超时后停止跟随、需要人工复核。', 'yellow');
    render();
    state.occlTick = setInterval(tickOcclusion, 100);
    state.occlTimeout = setTimeout(() => {
      state.occlTimeout = null;
      if (state.occlTick) { clearInterval(state.occlTick); state.occlTick = null; }
      if (state.flight !== 'flying' || state.track !== 'lost') return;
      if (kind === 'short') {
        state.track = 'tracking';
        state.occlKind = null;
        log('目标重新出现：仍锁定 ' + shortOf(state.target) + '，恢复跟拍。', 'green');
      } else {
        state.track = 'review';
        state.occlKind = null;
        state.recording = false;
        log('超过 3 秒仍未确认目标：红灯，停止跟随、原地悬停，等待负责人复核或交接。', 'red');
      }
      render();
    }, duration);
  }

  // ---------- other simulated events ----------
  function similarPass() {
    if (state.flight !== 'flying' || state.track !== 'tracking' || state.companionPending) return;
    clearSimilar();
    state.overlayText = '相似队服并排经过 · 仍锁定 ' + shortOf(state.target) + '，不自动切换';
    log('相似队服并排经过：检测到外观相近的骑手，但不自动切换目标——仍锁定 ' + shortOf(state.target) + '。', 'green');
    render();
    state.similarTimeout = setTimeout(() => {
      state.similarTimeout = null;
      state.overlayText = null;
      render();
    }, 2100);
  }

  function toggleRecording() {
    if (state.flight !== 'flying' || state.track !== 'tracking' || state.companionPending) return;
    state.recording = !state.recording;
    log(state.recording
      ? '短按车把键：恢复录像，跟随状态不变。'
      : '短按车把键：暂停录像——只停录，不停飞、不降落。', state.recording ? 'green' : 'white');
    render();
  }

  function requestCompanionPause() {
    if (state.flight !== 'flying' || state.track !== 'tracking' || state.companionPending) return;
    state.companionPending = true;
    log('同行者阿哲轻按挂扣请求暂停拍摄：设备亮起橙色呼吸灯，等待负责人响应。', 'orange');
    render();
  }

  function acceptCompanionPause() {
    if (!state.companionPending) return;
    state.companionPending = false;
    state.recording = false;
    log('负责人同意：已暂停拍摄（仍在跟随，未降落），并反馈给同行者。', 'orange');
    render();
  }

  function declineCompanionPause() {
    if (!state.companionPending) return;
    state.companionPending = false;
    log('负责人选择继续拍摄：已向同行者反馈当前仍在录制。', 'muted');
    render();
  }

  function startFlight() {
    if (state.flight !== 'grounded') return;
    state.flight = 'flying';
    state.track = 'tracking';
    state.recording = true;
    state.companionPending = false;
    state.overlayText = null;
    log('开始跟拍：已锁定 ' + shortOf(state.target) + (state.tagOn ? '（彩色挂扣辅助区分）' : '') + ' · 绿灯 · 录像中。', 'green');
    render();
  }

  function land() {
    if (state.flight !== 'flying') return;
    clearOcclusion();
    clearSimilar();
    state.flight = 'grounded';
    state.track = 'idle';
    state.recording = false;
    state.companionPending = false;
    log('返航降落：设备回到地面，待机。', 'muted');
    render();
  }

  function confirmTarget() {
    if (state.flight !== 'flying' || state.track !== 'review') return;
    state.track = 'tracking';
    state.recording = true;
    log('人工复核确认：目标仍是 ' + shortOf(state.target) + '，恢复跟随与录像。', 'green');
    render();
  }

  // ---------- handover ----------
  function selectRider(id) {
    if (!RIDERS[id] || id === state.target) return;
    if (state.flight === 'grounded') {
      state.target = id;
      log('开拍前指定：' + fullOf(id) + '。', 'green');
      render();
      return;
    }
    if (state.flight === 'swapping') return;
    if (state.track === 'lost') {
      log('目标暂时丢失中：先等待找回，或等超时红灯后再处理交接。', 'yellow');
      return;
    }
    state.pendingHandover = id;
    el.handoverCopy.textContent = '确认把跟随目标从「' + shortOf(state.target) + '」切换为「' + shortOf(id) + '」？这是负责人主动发起的交接，镜头会重新锁定新目标并显示切换结果。';
    if (typeof el.handoverDialog.showModal === 'function') el.handoverDialog.showModal();
  }

  function confirmHandover() {
    const id = state.pendingHandover;
    if (!id) return;
    const from = shortOf(state.target);
    const to = shortOf(id);
    state.target = id;
    state.pendingHandover = null;
    if (state.flight === 'flying') {
      state.track = 'tracking';
      state.recording = true;
      state.overlayText = null;
      log('负责人确认交接：已从 ' + from + ' 切换给 ' + to + '，镜头重新锁定并显示切换结果。', 'green');
    }
    if (el.handoverDialog.open) el.handoverDialog.close();
    render();
  }

  function cancelHandover() {
    state.pendingHandover = null;
    if (el.handoverDialog.open) el.handoverDialog.close();
    log('已取消交接：当前目标仍是 ' + shortOf(state.target) + '。', 'muted');
  }

  // ---------- battery swap ----------
  const swapNextLabels = [
    '下一步：停拍保存 →',
    '下一步：落地停桨 →',
    '下一步：断电 · 侧滑换电 →',
    '下一步：装入电池并锁止 →',
    '下一步：开机自检 →',
    '下一步：复核目标 →',
    '下一步：重新开拍 →',
    '回到原型 ✓'
  ];

  function paintSwap() {
    el.swapSteps.forEach((li, index) => {
      li.classList.toggle('done', index < state.swapStep);
      li.classList.toggle('current', index === state.swapStep);
    });
    const step6 = el.swapSteps[6];
    if (step6) {
      const small = step6.querySelector('small');
      if (small) small.textContent = '负责人确认目标仍是「' + shortOf(state.target) + '」，重新开拍。';
    }
    el.swapNext.textContent = swapNextLabels[Math.min(state.swapStep, 7)];
    el.swapCancel.hidden = state.swapStep >= 1;
    if (state.swapStep === 0) el.swapTimer.textContent = '0.0 s';
    else if (state.swapStep >= 7 && state.swapElapsed !== null) el.swapTimer.textContent = state.swapElapsed + ' s';
    else if (state.swapStart) el.swapTimer.textContent = ((performance.now() - state.swapStart) / 1000).toFixed(1) + ' s';
  }

  function tickSwapTimer() {
    if (!state.swapStart || state.swapStep < 1 || state.swapStep >= 7) return;
    el.swapTimer.textContent = ((performance.now() - state.swapStart) / 1000).toFixed(1) + ' s';
  }

  function openSwap() {
    if (state.flight !== 'flying' || state.track !== 'tracking' || state.companionPending) return;
    clearOcclusion();
    clearSimilar();
    state.swapPrevRecording = state.recording;
    state.flight = 'swapping';
    state.track = 'idle';
    state.recording = false;
    state.overlayText = null;
    state.swapStep = 0;
    state.swapStart = 0;
    state.swapElapsed = null;
    log('低电提示：电量低，提前 2 分钟提示，飞向约定停靠点准备换电。', 'orange');
    paintSwap();
    render();
    if (typeof el.swapDialog.showModal === 'function') el.swapDialog.showModal();
  }

  function nextSwap() {
    if (state.swapStep >= 7) {
      if (el.swapDialog.open) el.swapDialog.close();
      return;
    }
    if (state.flight !== 'swapping') return;
    if (state.swapStep < 7) {
      state.swapStep += 1;
      if (state.swapStep === 1) {
        state.swapStart = performance.now();
        state.swapElapsed = null;
        if (state.swapTick) clearInterval(state.swapTick);
        state.swapTick = setInterval(tickSwapTimer, 100);
        log('换电流程开始：停拍并保存当前片段（浏览器交互计时开始，仅演示）。', 'orange');
      }
      if (state.swapStep === 7) {
        if (state.swapTick) { clearInterval(state.swapTick); state.swapTick = null; }
        state.swapElapsed = state.swapStart ? ((performance.now() - state.swapStart) / 1000).toFixed(1) : '0.0';
        state.flight = 'flying';
        state.track = 'tracking';
        state.recording = true;
        state.overlayText = null;
        log('换电完成并重新开拍：本次交互操作计时 ' + state.swapElapsed + ' 秒（仅演示，不是实飞测量；验证目标 ≤ 90 秒）。', 'green');
        render();
      }
      paintSwap();
    }
  }

  function cancelSwap() {
    if (state.flight !== 'swapping' || state.swapStep !== 0) return;
    state.flight = 'flying';
    state.track = 'tracking';
    state.recording = state.swapPrevRecording;
    if (el.swapDialog.open) el.swapDialog.close();
    log('已取消换电：恢复原来的跟拍状态。', 'muted');
    render();
  }

  // ---------- reset ----------
  function resetAll(logReset) {
    clearOcclusion();
    clearSimilar();
    if (state.swapTick) { clearInterval(state.swapTick); state.swapTick = null; }
    if (el.handoverDialog.open) el.handoverDialog.close();
    if (el.swapDialog.open) el.swapDialog.close();
    state.target = 'lu';
    state.tagOn = true;
    state.flight = 'grounded';
    state.track = 'idle';
    state.recording = false;
    state.companionPending = false;
    state.overlayText = null;
    state.pendingHandover = null;
    state.swapStep = 0;
    state.swapStart = 0;
    state.swapElapsed = null;
    state.swapPrevRecording = false;
    state.logEntries = [];
    el.tagToggle.checked = true;
    render();
    log(logReset ? '原型已复位：回到地面待机，目标为小陆。' : '原型就绪：在地面指定拍摄对象，然后点击「开始跟拍」。', 'muted');
  }

  // ---------- events ----------
  el.riderCards.forEach((card) => {
    card.addEventListener('click', () => selectRider(card.dataset.rider));
  });
  el.tagToggle.addEventListener('change', () => {
    state.tagOn = el.tagToggle.checked;
    log(state.tagOn ? '已给目标佩戴彩色挂扣（非生物标识，仅辅助区分）。' : '已取下彩色挂扣：交叉场景下更依赖系统自身识别。', state.tagOn ? 'green' : 'muted');
    render();
  });
  el.btnStart.addEventListener('click', startFlight);
  el.btnPauseRecord.addEventListener('click', toggleRecording);
  el.btnCompanion.addEventListener('click', requestCompanionPause);
  el.btnAcceptPause.addEventListener('click', acceptCompanionPause);
  el.btnDeclinePause.addEventListener('click', declineCompanionPause);
  el.btnLand.addEventListener('click', land);
  el.btnShortOcclude.addEventListener('click', () => startOcclusion('short'));
  el.btnLongOcclude.addEventListener('click', () => startOcclusion('long'));
  el.btnSimilar.addEventListener('click', similarPass);
  el.btnConfirm.addEventListener('click', confirmTarget);
  el.btnSwap.addEventListener('click', openSwap);
  el.swapNext.addEventListener('click', nextSwap);
  el.swapCancel.addEventListener('click', cancelSwap);
  el.handoverConfirm.addEventListener('click', confirmHandover);
  el.handoverCancel.addEventListener('click', cancelHandover);
  el.btnReset.addEventListener('click', () => resetAll(true));
  el.handoverDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    cancelHandover();
  });
  el.swapDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (state.swapStep === 0) cancelSwap();
  });

  resetAll(false);
})();
