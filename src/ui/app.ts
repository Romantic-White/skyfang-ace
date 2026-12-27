import type {
  FlightLogEntry,
  HudSnapshot,
  JetId,
  SaveDataV1,
  UpgradeDef,
} from '../types';
import { JET_ORDER, JET_SPECS } from '../data/jets';
import { HANGAR_UPGRADES, getHangarCost } from '../data/hangar';
import { THEATERS } from '../data/theaters';
import { assetManager } from '../engine/assets';
import { audio } from '../engine/audio';
import { SkyfangGameEngine } from '../engine/game';
import { exportCombatPosterPng } from '../engine/poster';
import {
  commitAbortedSortie,
  createDefaultSave,
  encodeSaveCodeAsync,
  exportSaveJsonAsync,
  importSaveJsonAsync,
  loadSave,
  persistSave,
  recordFlightLog,
} from '../engine/storage';
import { escapeHtml, formatDuration, renderBadgeChip, renderEffectList, renderRichCopy } from './format';
import {
  getFullscreenIconSvg,
  isFullscreenActive,
  isFullscreenSupported,
  onFullscreenChange,
  toggleFullscreen,
} from './fullscreen';

type ModalKind = 'none' | 'hangar' | 'logs' | 'save';
type LogSortKey = 'score' | 'wave' | 'kills' | 'date';

export class SkyfangApp {
  private root: HTMLElement;
  private save: SaveDataV1;
  private engine!: SkyfangGameEngine;
  private latestHud: HudSnapshot | null = null;
  private activeModal: ModalKind = 'none';
  private logSort: LogSortKey = 'score';
  private expandedLogId: string | null = null;
  private saveFeedback: { kind: 'ok' | 'err'; text: string } | null = null;
  private saveRenderSeq = 0;
  private confirmResetPending = false;
  private confirmAbortPending = false;
  private toastTimer = 0;

  // Cached DOM references for smooth 12fps HUD updates without recreating DOM
  private els!: {
    jetThumb: HTMLImageElement;
    jetCallsign: HTMLElement;
    jetName: HTMLElement;
    jetRole: HTMLElement;
    shieldVal: HTMLElement;
    shieldFill: HTMLElement;
    hullVal: HTMLElement;
    hullFill: HTMLElement;
    odVal: HTMLElement;
    odFill: HTMLElement;
    lockVal: HTMLElement;
    flareVal: HTMLElement;
    ciwsVal: HTMLElement;
    wingVal: HTMLElement;
    salvoModePill: HTMLElement;
    modulesList: HTMLElement;
    theaterLabel: HTMLElement;
    waveLabel: HTMLElement;
    waveFill: HTMLElement;
    scoreVal: HTMLElement;
    comboVal: HTMLElement;
    killsVal: HTMLElement;
    grazeVal: HTMLElement;
    meritVal: HTMLElement;
    timeVal: HTMLElement;
    awacsFeed: HTMLElement;
    bossBanner: HTMLElement;
    bossName: HTMLElement;
    bossCode: HTMLElement;
    bossHpFill: HTMLElement;
    bossPartsRow: HTMLElement;
    stageFrame: HTMLElement;
    fsBtn: HTMLButtonElement;
    muteBtn: HTMLButtonElement;
    pauseBtn: HTMLButtonElement;
    navHangar: HTMLButtonElement;
    navLogs: HTMLButtonElement;
    navSave: HTMLButtonElement;
    stageOverlay: HTMLElement;
    modalBackdrop: HTMLElement;
    modalTitle: HTMLElement;
    modalBody: HTMLElement;
    toast: HTMLElement;
    // Mobile elements
    mShieldFill: HTMLElement;
    mHullFill: HTMLElement;
    mOdFill: HTMLElement;
    mScore: HTMLElement;
    mWave: HTMLElement;
    mActionPad: HTMLElement;
    mSalvoBtn: HTMLButtonElement;
    mSalvoSub: HTMLElement;
    mFlareBtn: HTMLButtonElement;
    mFlareSub: HTMLElement;
  };

  constructor(root: HTMLElement) {
    this.root = root;
    this.save = loadSave();
    audio.setMuted(this.save.muted);
    assetManager.preloadAll();

    this.mountShell();
    const canvas = this.root.querySelector<HTMLCanvasElement>('#game-canvas')!;
    this.engine = new SkyfangGameEngine(canvas, this.save, {
      onHudUpdate: (snap) => this.handleHudUpdate(snap),
      onAirdropReady: (choices) => this.renderAirdropOverlay(choices),
      onCampaignCleared: (log) => this.handleRunFinished(log, true),
      onGameOver: (log) => this.handleRunFinished(log, false),
    });

    assetManager.onChange(() => {
      if (this.engine.getMode() === 'title') {
        this.renderTitleOverlay();
      }
      this.syncJetBlueprintPreview();
    });

    window.addEventListener('resize', () => this.engine.resizeCanvas());
    this.engine.startLoop();
    this.renderTitleOverlay();
    this.syncJetBlueprintPreview();
  }

  private mountShell(): void {
    this.root.innerHTML = `
      <div class="hud-shell">
        <!-- Left Tactical Panel (Desktop) -->
        <aside class="side-panel">
          <div class="panel-header">
            <span class="panel-title">AIRFRAME // 机身态势</span>
            <span class="panel-sub" id="hud-merit-top">功勋 ${this.save.merit}</span>
          </div>

          <div class="jet-blueprint-card">
            <div class="jet-blueprint-thumb">
              <img id="hud-jet-thumb" alt="战机蓝图" />
            </div>
            <div class="jet-meta">
              <div class="callsign" id="hud-jet-callsign">SKY-01</div>
              <h3 id="hud-jet-name">J-20B 威龙隐身型</h3>
              <div class="role" id="hud-jet-role">隐身制空 / 极速多锁</div>
            </div>
          </div>

          <div class="bar-group">
            <div class="meter-row">
              <div class="meter-label"><span>偏导护盾</span><span class="val" id="hud-shield-val">85 / 85</span></div>
              <div class="meter-track"><div class="meter-fill fill-shield" id="hud-shield-fill" style="width:100%"></div></div>
            </div>
            <div class="meter-row">
              <div class="meter-label"><span>机身结构装甲</span><span class="val" id="hud-hull-val">100 / 100</span></div>
              <div class="meter-track"><div class="meter-fill fill-hull" id="hud-hull-fill" style="width:100%"></div></div>
            </div>
            <div class="meter-row">
              <div class="meter-label"><span>擦弹战术超载</span><span class="val" id="hud-od-val">0%</span></div>
              <div class="meter-track"><div class="meter-fill fill-overdrive" id="hud-od-fill" style="width:0%"></div></div>
            </div>
          </div>

          <div class="sys-grid">
            <div class="sys-box"><span class="k">多目标锁定</span><span class="v cyan" id="hud-lock-val">0 / 6</span></div>
            <div class="sys-box"><span class="k">桶滚热焰弹</span><span class="v amber" id="hud-flare-val">READY</span></div>
            <div class="sys-box"><span class="k">近防拦截 CIWS</span><span class="v green" id="hud-ciws-val">未挂载</span></div>
            <div class="sys-box"><span class="k">AI 隐身僚机</span><span class="v" id="hud-wing-val">0 架</span></div>
          </div>

          <button type="button" class="salvo-toggle-btn" id="btn-salvo-toggle">
            <span>导弹齐射火控</span>
            <span class="salvo-pill" id="hud-salvo-pill">手动齐射</span>
          </button>

          <div class="modules-section">
            <div class="panel-header">
              <span class="panel-title">LOADOUT // 本局空投挂载</span>
            </div>
            <div class="modules-list" id="hud-modules-list">
              <div class="empty-hint">击破每波敌群即可接收战术空投模块，支持无限军工超频。</div>
            </div>
          </div>

          <div class="keybinds-card">
            <div><kbd>WASD</kbd>/鼠标 控机</div>
            <div><kbd>右键</kbd>/<kbd>J</kbd> 导弹齐射</div>
            <div><kbd>Space</kbd> 桶滚热焰弹</div>
            <div><kbd>1~6</kbd> 空投 <kbd>M</kbd> 自动</div>
          </div>
        </aside>

        <!-- Center Combat Stage -->
        <main class="stage-column">
          <div class="stage-frame">
            <canvas id="game-canvas"></canvas>

            <!-- Mobile Compact Top HUD (4-corner split in landscape) -->
            <div class="mobile-top-hud" id="mobile-top-hud">
              <div class="mobile-top-row">
                <div class="mobile-bars">
                  <div class="m-bar-item">
                    <span class="m-bar-lbl">护盾</span>
                    <div class="meter-track"><div class="meter-fill fill-shield" id="m-shield-fill" style="width:100%"></div></div>
                  </div>
                  <div class="m-bar-item">
                    <span class="m-bar-lbl">装甲</span>
                    <div class="meter-track"><div class="meter-fill fill-hull" id="m-hull-fill" style="width:100%"></div></div>
                  </div>
                  <div class="m-bar-item">
                    <span class="m-bar-lbl">超载</span>
                    <div class="meter-track slim"><div class="meter-fill fill-overdrive" id="m-od-fill" style="width:0%"></div></div>
                  </div>
                </div>
                <div class="mobile-score">
                  <span class="s" id="m-score">0</span>
                  <span class="w" id="m-wave">OP-01 · W1/5</span>
                </div>
              </div>
            </div>

            <!-- Stage Top Right Quick Controls -->
            <div class="stage-top-bar">
              <button type="button" class="icon-btn fs-icon-btn" id="btn-fullscreen" title="全屏" aria-label="全屏"></button>
              <button type="button" class="icon-btn" id="btn-mute">🔊</button>
              <button type="button" class="icon-btn" id="btn-pause">⏸</button>
            </div>

            <!-- Boss Multi-Part Status Banner -->
            <div class="boss-hud-banner hidden" id="boss-hud-banner">
              <div class="boss-hud-title">
                <span><span class="kw-badge badge-crimson">高危目标</span> <span id="boss-hud-name">BOSS</span></span>
                <span class="boss-hud-code" id="boss-hud-code">CODE</span>
              </div>
              <div class="boss-hp-track"><div class="boss-hp-fill" id="boss-hp-fill" style="width:100%"></div></div>
              <div class="boss-parts-row" id="boss-parts-row"></div>
            </div>

            <!-- Mobile Bottom-Right Dual Action Buttons -->
            <div class="mobile-action-pad hidden" id="mobile-action-pad">
              <button type="button" class="touch-circle-btn" id="btn-mobile-salvo">
                <span>导弹齐射</span>
                <span class="sub" id="m-salvo-sub">0/6</span>
              </button>
              <button type="button" class="touch-circle-btn flare" id="btn-mobile-flare">
                <span>热焰弹</span>
                <span class="sub" id="m-flare-sub">READY</span>
              </button>
            </div>

            <!-- In-Stage Overlays (Title / Airdrop / Pause / Debrief) -->
            <div class="stage-overlay" id="stage-overlay"></div>
          </div>
        </main>

        <!-- Right Tactical Panel (Desktop) -->
        <aside class="side-panel">
          <div class="panel-header">
            <span class="panel-title">THEATER // 战区进度</span>
            <span class="panel-sub" id="hud-wave-label">W1 / 5</span>
          </div>

          <div class="meter-row">
            <div class="meter-label">
              <span id="hud-theater-label">战区 1 · 远洋航母截击</span>
              <span class="val" id="hud-time-val">0:00</span>
            </div>
            <div class="meter-track"><div class="meter-fill fill-wave" id="hud-wave-fill" style="width:0%"></div></div>
          </div>

          <div class="score-hero">
            <div>
              <div class="lbl">TACTICAL SCORE</div>
              <div class="num" id="hud-score-val">0</div>
            </div>
            <div class="combo-pill" id="hud-combo-val">0 HIT</div>
          </div>

          <div class="sys-grid">
            <div class="sys-box"><span class="k">本局击落</span><span class="v" id="hud-kills-val">0</span></div>
            <div class="sys-box"><span class="k">极限擦弹</span><span class="v cyan" id="hud-graze-val">0</span></div>
          </div>

          <div class="awacs-box">
            <div class="awacs-head">
              <span><span class="live-dot"></span>AWACS 预警机实时电台</span>
              <span style="font-family:var(--font-mono);color:var(--text-muted)">CH-07</span>
            </div>
            <div class="awacs-feed" id="hud-awacs-feed"></div>
          </div>

          <div class="panel-nav-row">
            <button type="button" class="btn" id="nav-hangar">机库改装</button>
            <button type="button" class="btn" id="nav-logs">王牌日志</button>
            <button type="button" class="btn" id="nav-save">存档管理</button>
          </div>

          <div class="panel-footer">
            <span>Skyfang Ace v0.1.0</span>
            <span>by Romantic-White</span>
          </div>
        </aside>
      </div>

      <!-- Shared Modal Backdrop -->
      <div class="modal-backdrop hidden" id="modal-backdrop">
        <div class="modal-sheet">
          <div class="modal-head">
            <h2 id="modal-title">面板</h2>
            <button type="button" class="icon-btn" id="modal-close">✕ 关闭</button>
          </div>
          <div class="modal-body" id="modal-body"></div>
        </div>
      </div>

      <div class="toast-float" id="toast-float"></div>
    `;

    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel)!;
    this.els = {
      jetThumb: q<HTMLImageElement>('#hud-jet-thumb'),
      jetCallsign: q('#hud-jet-callsign'),
      jetName: q('#hud-jet-name'),
      jetRole: q('#hud-jet-role'),
      shieldVal: q('#hud-shield-val'),
      shieldFill: q('#hud-shield-fill'),
      hullVal: q('#hud-hull-val'),
      hullFill: q('#hud-hull-fill'),
      odVal: q('#hud-od-val'),
      odFill: q('#hud-od-fill'),
      lockVal: q('#hud-lock-val'),
      flareVal: q('#hud-flare-val'),
      ciwsVal: q('#hud-ciws-val'),
      wingVal: q('#hud-wing-val'),
      salvoModePill: q('#hud-salvo-pill'),
      modulesList: q('#hud-modules-list'),
      theaterLabel: q('#hud-theater-label'),
      waveLabel: q('#hud-wave-label'),
      waveFill: q('#hud-wave-fill'),
      scoreVal: q('#hud-score-val'),
      comboVal: q('#hud-combo-val'),
      killsVal: q('#hud-kills-val'),
      grazeVal: q('#hud-graze-val'),
      meritVal: q('#hud-merit-top'),
      timeVal: q('#hud-time-val'),
      awacsFeed: q('#hud-awacs-feed'),
      bossBanner: q('#boss-hud-banner'),
      bossName: q('#boss-hud-name'),
      bossCode: q('#boss-hud-code'),
      bossHpFill: q('#boss-hp-fill'),
      bossPartsRow: q('#boss-parts-row'),
      stageFrame: q('.stage-frame'),
      fsBtn: q<HTMLButtonElement>('#btn-fullscreen'),
      muteBtn: q<HTMLButtonElement>('#btn-mute'),
      pauseBtn: q<HTMLButtonElement>('#btn-pause'),
      navHangar: q<HTMLButtonElement>('#nav-hangar'),
      navLogs: q<HTMLButtonElement>('#nav-logs'),
      navSave: q<HTMLButtonElement>('#nav-save'),
      stageOverlay: q('#stage-overlay'),
      modalBackdrop: q('#modal-backdrop'),
      modalTitle: q('#modal-title'),
      modalBody: q('#modal-body'),
      toast: q('#toast-float'),
      mShieldFill: q('#m-shield-fill'),
      mHullFill: q('#m-hull-fill'),
      mOdFill: q('#m-od-fill'),
      mScore: q('#m-score'),
      mWave: q('#m-wave'),
      mActionPad: q('#mobile-action-pad'),
      mSalvoBtn: q<HTMLButtonElement>('#btn-mobile-salvo'),
      mSalvoSub: q('#m-salvo-sub'),
      mFlareBtn: q<HTMLButtonElement>('#btn-mobile-flare'),
      mFlareSub: q('#m-flare-sub'),
    };

    // Bind static buttons
    q('#btn-salvo-toggle').addEventListener('click', () => this.toggleAutoSalvo());
    this.els.fsBtn.addEventListener('click', () => {
      void toggleFullscreen();
    });
    this.els.muteBtn.addEventListener('click', () => this.toggleMute());
    this.els.pauseBtn.addEventListener('click', () => {
      if (this.engine.getMode() === 'playing' || this.engine.getMode() === 'paused') {
        this.engine.togglePause();
      }
    });
    this.els.navHangar.addEventListener('click', () => this.openModal('hangar'));
    this.els.navLogs.addEventListener('click', () => this.openModal('logs'));
    this.els.navSave.addEventListener('click', () => this.openModal('save'));
    q('#modal-close').addEventListener('click', () => this.closeModal());
    this.els.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === this.els.modalBackdrop) this.closeModal();
    });

    // Mobile action buttons (instant touchstart response + click fallback)
    const fireSalvo = (e: Event) => {
      e.preventDefault();
      this.engine.triggerMissileSalvo();
    };
    const fireFlare = (e: Event) => {
      e.preventDefault();
      this.engine.triggerBarrelRoll();
    };
    this.els.mSalvoBtn.addEventListener('touchstart', fireSalvo, { passive: false });
    this.els.mSalvoBtn.addEventListener('click', fireSalvo);
    this.els.mFlareBtn.addEventListener('touchstart', fireFlare, { passive: false });
    this.els.mFlareBtn.addEventListener('click', fireFlare);

    this.syncMuteIcon();
    this.syncSalvoModeLabel();
    this.syncFullscreenButton();
    onFullscreenChange(() => {
      this.syncFullscreenButton();
      this.engine.resizeCanvas();
    });
  }

  private syncFullscreenButton(): void {
    const supported = isFullscreenSupported();
    const active = supported && isFullscreenActive();
    const label = active ? '退出全屏' : '全屏';
    this.els.fsBtn.classList.toggle('hidden', !supported);
    this.els.stageFrame.classList.toggle('has-fs-btn', supported);
    if (supported) {
      this.els.fsBtn.innerHTML = getFullscreenIconSvg(active);
      this.els.fsBtn.classList.toggle('is-active', active);
      this.els.fsBtn.title = label;
      this.els.fsBtn.setAttribute('aria-label', label);
    }
    const pauseFsBtn = this.els.stageOverlay.querySelector<HTMLButtonElement>('#btn-pause-fullscreen');
    if (pauseFsBtn) {
      pauseFsBtn.textContent = active ? '退出全屏' : '全屏显示';
    }
  }

  private showToast(text: string): void {
    this.els.toast.textContent = text;
    this.els.toast.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.els.toast.classList.remove('show');
    }, 2200);
  }

  private toggleAutoSalvo(): void {
    this.save.autoSalvo = !this.save.autoSalvo;
    persistSave(this.save);
    this.engine.setAutoSalvo(this.save.autoSalvo);
    this.syncSalvoModeLabel();
    this.showToast(this.save.autoSalvo ? '已切换：自动满锁导弹齐射' : '已切换：手动精准导弹齐射');
  }

  private syncSalvoModeLabel(): void {
    this.els.salvoModePill.textContent = this.save.autoSalvo ? '自动齐射' : '手动齐射';
    this.els.salvoModePill.classList.toggle('auto', this.save.autoSalvo);
  }

  private toggleMute(): void {
    this.save.muted = !this.save.muted;
    persistSave(this.save);
    audio.setMuted(this.save.muted);
    this.syncMuteIcon();
  }

  private syncMuteIcon(): void {
    this.els.muteBtn.textContent = this.save.muted ? '🔇' : '🔊';
  }

  private syncJetBlueprintPreview(): void {
    const jetId = this.latestHud?.jetId ?? this.save.selectedJet;
    const jet = JET_SPECS[jetId];
    this.els.jetThumb.src = assetManager.getJetPreviewDataUrl(jetId);
    this.els.jetCallsign.textContent = jet.callsign;
    this.els.jetName.textContent = `${jet.code} ${jet.name}`;
    this.els.jetRole.textContent = jet.role;
  }

  private handleHudUpdate(snap: HudSnapshot): void {
    this.latestHud = snap;
    this.syncJetBlueprintPreview();

    const shieldPct = Math.max(0, Math.min(100, (snap.shield / Math.max(1, snap.maxShield)) * 100));
    const hullPct = Math.max(0, Math.min(100, (snap.hull / Math.max(1, snap.maxHull)) * 100));

    this.els.shieldVal.textContent = `${snap.shield} / ${snap.maxShield}${snap.shieldRecharging ? ' ▲' : ''}`;
    this.els.shieldFill.style.width = `${shieldPct}%`;
    this.els.hullVal.textContent = `${snap.hull} / ${snap.maxHull}`;
    this.els.hullFill.style.width = `${hullPct}%`;
    this.els.hullFill.classList.toggle('low', hullPct < 35);
    this.els.odVal.textContent = snap.overdriveActive ? '超载激活!' : `${snap.overdriveCharge}%`;
    this.els.odFill.style.width = `${snap.overdriveCharge}%`;

    this.els.lockVal.textContent = `${snap.locksCount} / ${snap.maxLocks}`;
    this.els.flareVal.textContent =
      snap.flareCooldown <= 0 ? 'READY' : `${snap.flareCooldown.toFixed(1)}s`;
    this.els.ciwsVal.textContent = snap.ciwsLevel > 0 ? `LV.${snap.ciwsLevel} 自动拦截` : '未挂载';
    this.els.wingVal.textContent = `${snap.wingmanCount} 架`;
    this.els.meritVal.textContent = `功勋 ${this.save.merit + snap.meritRun}`;

    // Right panel telemetry
    this.els.theaterLabel.textContent = snap.endlessMode
      ? `无尽王牌 · ${snap.theaterName}`
      : `战区 ${snap.theaterIndex + 1} · ${snap.theaterName}`;
    this.els.waveLabel.textContent = `W${snap.waveInTheater}/5 (#${snap.globalWave})`;
    this.els.waveFill.style.width = `${Math.round(snap.waveProgress * 100)}%`;
    this.els.scoreVal.textContent = snap.score.toLocaleString();
    this.els.comboVal.textContent = `${snap.combo} HIT`;
    this.els.killsVal.textContent = `${snap.kills}`;
    this.els.grazeVal.textContent = `${snap.grazeCount}`;
    this.els.timeVal.textContent = formatDuration(snap.durationSec);

    // Equipped modules chips
    if (snap.equippedUpgrades.length === 0) {
      this.els.modulesList.innerHTML =
        '<div class="empty-hint">击破每波敌群即可接收战术空投模块，支持无限军工超频。</div>';
    } else {
      this.els.modulesList.innerHTML = snap.equippedUpgrades
        .map(
          (m) =>
            `<span class="mod-chip ${m.rarity}">${escapeHtml(m.icon)} ${escapeHtml(m.name)} ×${m.count}</span>`,
        )
        .join('');
    }

    // AWACS feed
    this.els.awacsFeed.innerHTML = snap.awacsFeed
      .map(
        (m) => `
        <div class="awacs-msg ${m.level}">
          <div class="awacs-meta">[${m.timeText}] ${escapeHtml(m.sender)}</div>
          <div>${renderRichCopy(m.text)}</div>
        </div>`,
      )
      .join('');

    // Boss Banner
    if (snap.bossActive && snap.mode === 'playing') {
      this.els.bossBanner.classList.remove('hidden');
      this.els.bossName.textContent = snap.bossName;
      this.els.bossCode.textContent = snap.bossCodename;
      this.els.bossHpFill.style.width = `${Math.round(snap.bossHpRatio * 100)}%`;
      this.els.bossPartsRow.innerHTML = snap.bossParts
        .map(
          (p) =>
            `<span class="boss-part-pill ${p.destroyed ? 'broken' : ''}">${escapeHtml(p.name)} ${
              p.destroyed ? '已毁' : `${Math.round(p.hpRatio * 100)}%`
            }</span>`,
        )
        .join('');
    } else {
      this.els.bossBanner.classList.add('hidden');
    }

    // Lock out right-sidebar menu buttons while actively in combat/pause/airdrop
    const inActiveRun =
      snap.mode === 'playing' || snap.mode === 'paused' || snap.mode === 'airdrop';
    this.els.navHangar.disabled = inActiveRun;
    this.els.navLogs.disabled = inActiveRun;
    this.els.navSave.disabled = inActiveRun;

    // Mobile compact HUD & circular controls
    this.els.mShieldFill.style.width = `${shieldPct}%`;
    this.els.mHullFill.style.width = `${hullPct}%`;
    this.els.mOdFill.style.width = `${snap.overdriveCharge}%`;
    this.els.mScore.textContent = snap.score.toLocaleString();
    this.els.mWave.textContent = `T${snap.theaterIndex + 1} · W${snap.waveInTheater}/5`;
    this.els.mActionPad.classList.toggle('hidden', snap.mode !== 'playing');
    this.els.mSalvoSub.textContent = `${snap.locksCount}/${snap.maxLocks}`;
    this.els.mSalvoBtn.classList.toggle('ready-glow', snap.locksCount > 0 && snap.salvoCooldown <= 0);
    this.els.mFlareSub.textContent =
      snap.flareCooldown <= 0 ? 'READY' : `${snap.flareCooldown.toFixed(1)}s`;

    // Stage overlays for pause / playing
    if (snap.mode === 'playing') {
      this.confirmAbortPending = false;
      this.els.stageOverlay.classList.add('hidden');
    } else if (snap.mode === 'paused') {
      this.renderPauseOverlay();
    }
  }

  private renderTitleOverlay(): void {
    this.els.stageOverlay.classList.remove('hidden');
    const selected = this.save.selectedJet;
    const selJet = JET_SPECS[selected];
    const selThumb = assetManager.getJetPreviewDataUrl(selected);

    const cardsHtml = JET_ORDER.map((id) => {
      const jet = JET_SPECS[id];
      const unlocked = this.save.unlockedJets.includes(id);
      const isSel = selected === id;
      const thumb = assetManager.getJetPreviewDataUrl(id);
      return `
        <button type="button" class="jet-card ${isSel ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-jet="${id}">
          <div class="jet-card-top">
            <img src="${thumb}" alt="${escapeHtml(jet.name)}" />
            <div style="min-width:0;">
              <div class="jet-card-code">${jet.code} · ${jet.role}</div>
              <div class="jet-card-name">${escapeHtml(jet.name)} ${unlocked ? '' : `🔒 ${jet.unlockCost} 功勋`}</div>
            </div>
          </div>
          <div class="jet-card-traits">
            ${renderEffectList(jet.traits, true)}
          </div>
        </button>
      `;
    }).join('');

    this.els.stageOverlay.innerHTML = `
      <div class="title-screen-layout">
        <div class="title-left-col">
          <div class="title-hero">
            <div class="title-kicker">MODERN AIR SUPERIORITY ROGUELITE</div>
            <h1>苍穹截击 · Skyfang Ace</h1>
            <p class="title-sub-line">
              <span class="nowrap">${renderRichCopy('雷达多目标 [锁定] 导弹 [齐射]')}</span>
              <span class="title-sep">×</span>
              <span class="nowrap">${renderRichCopy('360° 桶滚 [热焰弹]')}</span>
              <span class="title-sep">×</span>
              <span class="nowrap">${renderRichCopy('极限 [擦弹] 超载')}</span>
            </p>
          </div>

          <div class="jet-grid">${cardsHtml}</div>
        </div>

        <div class="title-right-col">
          <div class="selected-jet-panel">
            <div class="selected-jet-head">
              <img src="${selThumb}" alt="${escapeHtml(selJet.name)}" />
              <div style="min-width:0;">
                <div class="jet-card-code">${selJet.callsign} · ${selJet.role}</div>
                <div class="selected-jet-title">${selJet.code} ${escapeHtml(selJet.name)}</div>
              </div>
            </div>
            <div class="jet-spec-chips">
              <span class="jet-spec-chip">护盾 <strong class="num-hl">${selJet.baseShield}</strong></span>
              <span class="jet-spec-chip">装甲 <strong class="num-hl">${selJet.baseHull}</strong></span>
              <span class="jet-spec-chip">锁定 <strong class="num-hl">${selJet.maxLocks}</strong></span>
              <span class="jet-spec-chip">航速 <strong class="num-hl">${selJet.speed}</strong></span>
            </div>
            ${renderEffectList(selJet.traits, true)}
          </div>

          <div class="cta-stack">
            <button type="button" class="btn btn-primary btn-sortie-main" id="btn-sortie">
              ▸ 立即起飞截击（${selJet.code} ${selJet.name}）
            </button>
            <div class="cta-row">
              <button type="button" class="btn" id="btn-title-hangar">机库改装 (${this.save.merit})</button>
              <button type="button" class="btn" id="btn-title-logs">王牌日志 Top50</button>
              <button type="button" class="btn" id="btn-title-save">存档管理</button>
            </div>
            <div class="title-meta-row">
              <span class="num-val">最高战绩：${this.save.bestScore.toLocaleString()} 分 · 最高波次 W${this.save.bestWave}</span>
              <button type="button" class="icon-btn salvo-mini-btn" id="btn-title-salvo">
                齐射：${this.save.autoSalvo ? '自动' : '手动'}
              </button>
            </div>
          </div>

          <div class="version-stamp">苍穹截击 · Skyfang Ace v0.1.0 &nbsp;|&nbsp; by Romantic-White</div>
        </div>
      </div>
    `;

    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-jet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.jet as JetId;
        const jet = JET_SPECS[id];
        if (this.save.unlockedJets.includes(id)) {
          this.save.selectedJet = id;
          persistSave(this.save);
          this.engine.syncSave(this.save);
          this.renderTitleOverlay();
          this.syncJetBlueprintPreview();
        } else if (this.save.merit >= jet.unlockCost) {
          this.save.merit -= jet.unlockCost;
          this.save.unlockedJets.push(id);
          this.save.selectedJet = id;
          persistSave(this.save);
          this.engine.syncSave(this.save);
          audio.playUpgradeConfirm();
          this.showToast(`已解锁王牌座机：${jet.code} ${jet.name}`);
          this.renderTitleOverlay();
          this.syncJetBlueprintPreview();
        } else {
          this.showToast(`功勋不足：需要 ${jet.unlockCost} 功勋（当前 ${this.save.merit}）`);
        }
      });
    });

    this.els.stageOverlay.querySelector('#btn-sortie')?.addEventListener('click', () => {
      this.engine.startNewSortie(this.save.selectedJet, this.save);
    });
    this.els.stageOverlay.querySelector('#btn-title-hangar')?.addEventListener('click', () => this.openModal('hangar'));
    this.els.stageOverlay.querySelector('#btn-title-logs')?.addEventListener('click', () => this.openModal('logs'));
    this.els.stageOverlay.querySelector('#btn-title-save')?.addEventListener('click', () => this.openModal('save'));
    this.els.stageOverlay.querySelector('#btn-title-salvo')?.addEventListener('click', () => {
      this.toggleAutoSalvo();
      this.renderTitleOverlay();
    });
  }

  private renderAirdropOverlay(choices: UpgradeDef[]): void {
    this.els.stageOverlay.classList.remove('hidden');
    const cardsHtml = choices
      .map((u, idx) => {
        const badgeHtml = u.badges.map((b) => renderBadgeChip(b)).join(' ');
        return `
          <button type="button" class="airdrop-card ${u.rarity}" data-pick="${idx}">
            <div class="airdrop-top-row">
              <div class="airdrop-hotkey">${idx + 1}</div>
              <div class="airdrop-title-wrap">
                <h4><span>${escapeHtml(u.icon)} ${escapeHtml(u.name)}</span></h4>
                <div class="airdrop-badges">${badgeHtml}</div>
              </div>
            </div>
            <div class="airdrop-body">
              ${renderEffectList(u.effects, true)}
            </div>
          </button>
        `;
      })
      .join('');

    this.els.stageOverlay.innerHTML = `
      <div class="airdrop-header">
        <div class="title-kicker">TACTICAL AIRDROP // 战术空投强化</div>
        <h2>选择 1 项战机武装改装</h2>
        <p>点击卡片或直接按数字键 <strong class="num-hl">1 ~ ${choices.length}</strong> 快速挂载，机翼同步完成战后整备。</p>
      </div>
      <div class="airdrop-grid">${cardsHtml}</div>
    `;

    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.engine.pickAirdropUpgrade(Number(btn.dataset.pick));
      });
    });
  }

  private renderPauseOverlay(): void {
    this.els.stageOverlay.classList.remove('hidden');
    const pendingMerit = this.latestHud?.meritRun ?? 0;

    const abortSection = this.confirmAbortPending
      ? `
        <div class="pause-confirm-box">
          <div class="pause-confirm-title">确认结束本次出击并返回基地？</div>
          <p class="pause-confirm-desc">
            返航将立即结算本局已获功勋（<strong style="color:var(--emerald);">+${pendingMerit} 功勋</strong>）并同步最高战绩，当前波次与局内空投进度不会保留。
          </p>
          <div class="pause-confirm-actions">
            <button type="button" class="btn btn-danger" id="btn-abort-confirm">确认返回基地</button>
            <button type="button" class="btn" id="btn-abort-cancel">取消</button>
          </div>
        </div>
      `
      : '<button type="button" class="btn btn-danger" id="btn-abort">结束出击并返回基地</button>';

    this.els.stageOverlay.innerHTML = `
      <div class="debrief-card pause-panel">
        <div class="title-hero">
          <div class="title-kicker">TACTICAL PAUSE</div>
          <h1>空战战术暂停</h1>
          <p class="num-val">当前战区：${escapeHtml(this.latestHud?.theaterName ?? '')} · 第 ${this.latestHud?.waveInTheater ?? 1}/5 波</p>
        </div>
        <div class="pause-actions-grid">
          <button type="button" class="btn btn-primary" id="btn-resume">▶ 继续空战</button>
          <button type="button" class="btn" id="btn-pause-salvo">导弹火控：${this.save.autoSalvo ? '自动齐射' : '手动齐射'}</button>
          <button type="button" class="btn" id="btn-pause-mute">音效状态：${this.save.muted ? '已静音' : '开启'}</button>
          ${
            isFullscreenSupported()
              ? `<button type="button" class="btn" id="btn-pause-fullscreen">${
                  isFullscreenActive() ? '退出全屏' : '全屏显示'
                }</button>`
              : ''
          }
          ${this.confirmAbortPending ? '' : abortSection}
        </div>
        ${this.confirmAbortPending ? abortSection : ''}
      </div>
    `;

    this.els.stageOverlay.querySelector('#btn-resume')?.addEventListener('click', () => {
      this.confirmAbortPending = false;
      this.engine.togglePause();
    });
    this.els.stageOverlay.querySelector('#btn-pause-salvo')?.addEventListener('click', () => {
      this.toggleAutoSalvo();
      this.renderPauseOverlay();
    });
    this.els.stageOverlay.querySelector('#btn-pause-mute')?.addEventListener('click', () => {
      this.toggleMute();
      this.renderPauseOverlay();
    });
    this.els.stageOverlay.querySelector('#btn-pause-fullscreen')?.addEventListener('click', () => {
      void toggleFullscreen();
    });
    this.els.stageOverlay.querySelector('#btn-abort')?.addEventListener('click', () => {
      this.confirmAbortPending = true;
      this.renderPauseOverlay();
    });
    this.els.stageOverlay.querySelector('#btn-abort-cancel')?.addEventListener('click', () => {
      this.confirmAbortPending = false;
      this.renderPauseOverlay();
    });
    this.els.stageOverlay.querySelector('#btn-abort-confirm')?.addEventListener('click', () => {
      const summary = this.engine.getAbortSummary();
      this.save = commitAbortedSortie(this.save, summary);
      this.confirmAbortPending = false;
      this.engine.syncSave(this.save);
      this.engine.returnToTitle();
      this.renderTitleOverlay();
      if (summary.meritEarned > 0) {
        this.showToast(`已返航基地，结算本局功勋 +${summary.meritEarned}`);
      } else {
        this.showToast('已返航基地机库');
      }
    });
  }

  private handleRunFinished(log: FlightLogEntry, clearedCampaign: boolean): void {
    this.save = recordFlightLog(this.save, log);
    this.engine.syncSave(this.save);
    this.renderDebriefOverlay(log, clearedCampaign);
  }

  private renderDebriefOverlay(log: FlightLogEntry, clearedCampaign: boolean): void {
    this.els.stageOverlay.classList.remove('hidden');
    const heading = clearedCampaign ? '全战役制空权夺取！' : '出击任务结算';
    const sub = clearedCampaign
      ? '四大高空战区全数告捷，现可携当前满配武装直入【无尽王牌模式】冲击极限高分！'
      : `本局止步于「${log.theaterName}」第 ${log.wave} 波，功勋点已入库可用于机库永久改装。`;

    const modHtml =
      log.upgrades.length === 0
        ? '<span class="empty-hint">原厂标准武装</span>'
        : log.upgrades
            .map(
              (u) =>
                `<span class="mod-chip ${u.rarity}">${escapeHtml(u.icon)} ${escapeHtml(u.name)} ×${u.count}</span>`,
            )
            .join('');

    this.els.stageOverlay.innerHTML = `
      <div class="debrief-card debrief-landscape-wrap">
        <div class="debrief-col-stats">
          <div class="debrief-grade-row">
            <div>
              <div style="font-size:11px;color:var(--cyan);font-family:var(--font-mono);">${escapeHtml(log.jetName)}</div>
              <div class="num-val" style="font-size:22px;font-weight:900;color:#ffd573;font-family:var(--font-mono);">${log.score.toLocaleString()} PTS</div>
              <div class="num-val" style="font-size:11px;color:var(--emerald);">功勋奖励 +${log.meritEarned}（总功勋 ${this.save.merit}）</div>
            </div>
            <div class="debrief-grade-badge">${log.grade}</div>
          </div>

          <div class="debrief-stats-grid">
            <div class="sys-box"><span class="k">推进波次</span><span class="v">W${log.wave}</span></div>
            <div class="sys-box"><span class="k">击落敌机</span><span class="v">${log.kills} 架</span></div>
            <div class="sys-box"><span class="k">最高连击</span><span class="v amber">${log.maxCombo} HIT</span></div>
            <div class="sys-box"><span class="k">极限擦弹</span><span class="v cyan">${log.grazeCount} 次</span></div>
            <div class="sys-box"><span class="k">空战时长</span><span class="v">${formatDuration(log.durationSec)}</span></div>
            <div class="sys-box"><span class="k">空投模块</span><span class="v">${log.upgrades.length} 项</span></div>
          </div>

          <div class="debrief-mods-box">${modHtml}</div>
        </div>

        <div class="debrief-col-actions">
          <div class="title-hero" style="margin-bottom:4px;">
            <div class="title-kicker">${clearedCampaign ? 'CAMPAIGN VICTORY' : 'SORTIE DEBRIEFING'}</div>
            <h1>${heading}</h1>
            <p>${escapeHtml(sub)}</p>
          </div>

          ${
            clearedCampaign
              ? '<button type="button" class="btn btn-amber" id="btn-endless" style="padding:11px;font-size:14px;">🔥 携带当前构筑进入【无尽王牌模式】</button>'
              : ''
          }

          <div style="font-size:11px;color:var(--text-muted);text-align:center;">
            本局战绩已自动归档，可前往「王牌日志」复盘详情并保存战绩图。
          </div>

          <button type="button" class="btn btn-primary" id="btn-retry" style="padding:11px;font-size:14px;">
            再来一局
          </button>

          <div class="cta-row">
            <button type="button" class="btn" id="btn-debrief-logs">王牌日志</button>
            <button type="button" class="btn" id="btn-debrief-hangar">机库改装</button>
            <button type="button" class="btn" id="btn-debrief-title">返回大厅</button>
          </div>
        </div>
      </div>
    `;

    this.els.stageOverlay.querySelector('#btn-endless')?.addEventListener('click', () => {
      this.engine.continueEndlessMode();
    });
    this.els.stageOverlay.querySelector('#btn-retry')?.addEventListener('click', () => {
      this.engine.startNewSortie(this.save.selectedJet, this.save);
    });
    this.els.stageOverlay.querySelector('#btn-debrief-logs')?.addEventListener('click', () => {
      this.expandedLogId = log.id;
      this.openModal('logs');
    });
    this.els.stageOverlay.querySelector('#btn-debrief-hangar')?.addEventListener('click', () => {
      this.engine.returnToTitle();
      this.renderTitleOverlay();
      this.openModal('hangar');
    });
    this.els.stageOverlay.querySelector('#btn-debrief-title')?.addEventListener('click', () => {
      this.engine.returnToTitle();
      this.renderTitleOverlay();
    });
  }

  private openModal(kind: ModalKind): void {
    const mode = this.engine.getMode();
    if (mode === 'playing' || mode === 'paused' || mode === 'airdrop') {
      return;
    }
    this.activeModal = kind;
    this.saveFeedback = null;
    this.confirmResetPending = false;
    this.els.modalBackdrop.classList.remove('hidden');
    this.renderModalContent();
  }

  private closeModal(): void {
    this.activeModal = 'none';
    this.els.modalBackdrop.classList.add('hidden');
    if (this.engine.getMode() === 'title') {
      this.renderTitleOverlay();
    }
  }

  private renderModalContent(): void {
    if (this.activeModal === 'hangar') {
      this.renderHangarModal();
    } else if (this.activeModal === 'logs') {
      this.renderLogsModal();
    } else if (this.activeModal === 'save') {
      this.renderSaveModal();
    }
  }

  private renderHangarModal(): void {
    this.els.modalTitle.textContent = `机库永久改装 // 可用功勋：${this.save.merit}`;

    const jetRowHtml = JET_ORDER.map((id) => {
      const jet = JET_SPECS[id];
      const unlocked = this.save.unlockedJets.includes(id);
      const selected = this.save.selectedJet === id;
      const thumb = assetManager.getJetPreviewDataUrl(id);
      return `
        <div class="hangar-card">
          <div class="jet-card-top">
            <img src="${thumb}" alt="${escapeHtml(jet.name)}" style="width:42px;height:42px;" />
            <div style="min-width:0;">
              <div class="jet-card-code">${jet.code} · ${jet.role}</div>
              <div style="font-weight:800;font-size:13px;">${escapeHtml(jet.name)}</div>
            </div>
          </div>
          <div class="jet-spec-chips">
            <span class="jet-spec-chip">护盾 <strong class="num-hl">${jet.baseShield}</strong></span>
            <span class="jet-spec-chip">装甲 <strong class="num-hl">${jet.baseHull}</strong></span>
            <span class="jet-spec-chip">锁定 <strong class="num-hl">${jet.maxLocks}</strong></span>
          </div>
          ${renderEffectList(jet.traits, true)}
          <button type="button" class="btn ${selected ? 'btn-primary' : ''}" style="margin-top:auto;" data-hangar-jet="${id}" ${
            !unlocked && this.save.merit < jet.unlockCost ? 'disabled' : ''
          }>
            ${selected ? '✓ 当前主战机' : unlocked ? '切换为主战机' : `解锁（${jet.unlockCost} 功勋）`}
          </button>
        </div>
      `;
    }).join('');

    const upgHtml = HANGAR_UPGRADES.map((def) => {
      const lv = this.save.hangar[def.id];
      const maxed = lv >= def.maxLevel;
      const cost = getHangarCost(def, lv);
      return `
        <div class="hangar-card">
          <h4>
            <span>${escapeHtml(def.icon)} ${escapeHtml(def.name)}</span>
            <span class="num-val" style="font-family:var(--font-mono);color:var(--cyan);">LV.${lv}/${def.maxLevel}</span>
          </h4>
          <div class="hangar-cur-row">${renderBadgeChip(def.badge)} <span class="num-val" style="font-size:11px;color:var(--amber);margin-left:4px;">当前 ${def.perLevelLabel(lv)}</span></div>
          ${renderEffectList(def.effects, true)}
          <button type="button" class="btn ${maxed ? '' : 'btn-primary'}" style="margin-top:auto;" data-hangar-upg="${def.id}" ${
            maxed || this.save.merit < cost ? 'disabled' : ''
          }>
            ${maxed ? '已满级 MAX' : `升级改装（${cost} 功勋）`}
          </button>
        </div>
      `;
    }).join('');

    this.els.modalBody.innerHTML = `
      <div style="font-size:12px;color:var(--text-dim);">
        击落敌机、推进战区与完成战役均可获得功勋点；以下永久改装将在所有后续出击中自动生效。
      </div>
      <div class="panel-title">核心战机机库</div>
      <div class="hangar-grid">${jetRowHtml}</div>
      <div class="panel-title" style="margin-top:4px;">联队永久强化</div>
      <div class="hangar-grid">${upgHtml}</div>
    `;

    this.els.modalBody.querySelectorAll<HTMLButtonElement>('[data-hangar-jet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.hangarJet as JetId;
        const jet = JET_SPECS[id];
        if (!this.save.unlockedJets.includes(id)) {
          if (this.save.merit < jet.unlockCost) return;
          this.save.merit -= jet.unlockCost;
          this.save.unlockedJets.push(id);
          audio.playUpgradeConfirm();
          this.showToast(`已解锁 ${jet.code} ${jet.name}`);
        }
        this.save.selectedJet = id;
        persistSave(this.save);
        this.engine.syncSave(this.save);
        this.els.meritVal.textContent = `功勋 ${this.save.merit}`;
        this.renderHangarModal();
      });
    });

    this.els.modalBody.querySelectorAll<HTMLButtonElement>('[data-hangar-upg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.hangarUpg as (typeof HANGAR_UPGRADES)[number]['id'];
        const def = HANGAR_UPGRADES.find((d) => d.id === key);
        if (!def) return;
        const lv = this.save.hangar[key];
        if (lv >= def.maxLevel) return;
        const cost = getHangarCost(def, lv);
        if (this.save.merit < cost) return;
        this.save.merit -= cost;
        this.save.hangar[key] = lv + 1;
        persistSave(this.save);
        this.engine.syncSave(this.save);
        audio.playUpgradeConfirm();
        this.els.meritVal.textContent = `功勋 ${this.save.merit}`;
        this.showToast(`${def.name} 升至 LV.${lv + 1}`);
        this.renderHangarModal();
      });
    });
  }

  private renderLogsModal(): void {
    this.els.modalTitle.textContent = `Top 50 王牌飞行日志榜（累计出击 ${this.save.totalSorties} 次 · 总击落 ${this.save.totalKills} 架）`;
    const logs = [...this.save.flightLogs];
    logs.sort((a, b) => {
      if (this.logSort === 'wave') return b.wave - a.wave || b.score - a.score;
      if (this.logSort === 'kills') return b.kills - a.kills || b.score - a.score;
      if (this.logSort === 'date') return b.dateIso.localeCompare(a.dateIso);
      return b.score - a.score;
    });

    const sortBtns: Array<[LogSortKey, string]> = [
      ['score', '按得分排序'],
      ['wave', '按波次排序'],
      ['kills', '按击落排序'],
      ['date', '按日期排序'],
    ];

    const listHtml =
      logs.length === 0
        ? '<div class="empty-hint" style="padding:20px;text-align:center;">尚无飞行日志记录，完成一次空战出击后将自动归档 Top 50 战绩。</div>'
        : logs
            .map((entry, idx) => {
              const expanded = this.expandedLogId === entry.id;
              const mods =
                entry.upgrades.length === 0
                  ? '<span class="empty-hint">原厂标准武装</span>'
                  : entry.upgrades
                      .map(
                        (u) =>
                          `<span class="mod-chip ${u.rarity}">${escapeHtml(u.icon)} ${escapeHtml(u.name)} ×${u.count}</span>`,
                      )
                      .join('');
              return `
                <div class="log-row">
                  <div class="log-row-main" data-log-toggle="${entry.id}">
                    <span class="log-rank">#${idx + 1}</span>
                    <span class="log-grade">${entry.grade}</span>
                    <div>
                      <div style="font-size:13px;font-weight:800;">
                        ${escapeHtml(entry.jetName)} · <span style="color:var(--cyan);">${escapeHtml(entry.theaterName)}</span>
                        ${entry.clearedCampaign ? '<span class="kw-badge badge-gold">通关</span>' : ''}
                      </div>
                      <div style="font-size:11px;color:var(--text-muted);font-family:var(--font-mono);">
                        W${entry.wave} · 击落 ${entry.kills} · 连击 ${entry.maxCombo} · 擦弹 ${entry.grazeCount} · ${new Date(entry.dateIso).toLocaleDateString('zh-CN')}
                      </div>
                    </div>
                    <div style="font-family:var(--font-mono);font-size:15px;font-weight:900;color:#ffd573;">
                      ${entry.score.toLocaleString()}
                    </div>
                    <span style="font-size:11px;color:var(--cyan);">${expanded ? '▲' : '▼'}</span>
                  </div>
                  ${
                    expanded
                      ? `<div class="log-detail">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                            <span style="font-size:11px;color:var(--text-dim);">本局空投挂载复盘（时长 ${formatDuration(entry.durationSec)}）：</span>
                            <button type="button" class="btn-subtle-sm" data-log-poster="${entry.id}">保存战绩图</button>
                          </div>
                          <div style="display:flex;flex-wrap:wrap;gap:5px;">${mods}</div>
                        </div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('');

    this.els.modalBody.innerHTML = `
      <div class="sort-bar">
        ${sortBtns
          .map(
            ([k, label]) =>
              `<button type="button" class="btn ${this.logSort === k ? 'btn-primary' : ''}" data-sort="${k}">${label}</button>`,
          )
          .join('')}
      </div>
      <div class="log-list">${listHtml}</div>
    `;

    this.els.modalBody.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.logSort = btn.dataset.sort as LogSortKey;
        this.renderLogsModal();
      });
    });

    this.els.modalBody.querySelectorAll<HTMLElement>('[data-log-toggle]').forEach((row) => {
      row.addEventListener('click', () => {
        const id = row.dataset.logToggle!;
        this.expandedLogId = this.expandedLogId === id ? null : id;
        this.renderLogsModal();
      });
    });

    this.els.modalBody.querySelectorAll<HTMLButtonElement>('[data-log-poster]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const found = this.save.flightLogs.find((x) => x.id === btn.dataset.logPoster);
        if (found) {
          exportCombatPosterPng(found);
          this.showToast('已导出 1200×680 战术战报海报 PNG');
        }
      });
    });
  }

  private renderSaveModal(): void {
    this.els.modalTitle.textContent = '跨设备存档管理（FNV-1a 防篡改校验）';
    const seq = ++this.saveRenderSeq;
    const codePromise = encodeSaveCodeAsync(this.save);

    const feedbackHtml = this.saveFeedback
      ? `<div class="status-banner ${this.saveFeedback.kind}">${escapeHtml(this.saveFeedback.text)}</div>`
      : '';

    const theatersSummary = THEATERS.map((t) => t.name).join(' / ');

    this.els.modalBody.innerHTML = `
      <div style="font-size:12px;color:var(--text-dim);line-height:1.5;">
        支持在电脑浏览器与手机端之间无损同步功勋、已解锁战机、机库改装与 Top 50 飞行日志。采用压缩前缀 <code style="color:var(--cyan);">SKYFANG2:</code>（兼容旧版 <code style="color:var(--cyan);">SKYFANG1:</code> 与 <code style="color:var(--cyan);">.json</code>），自动拦截其他游戏或被篡改的存档。
      </div>
      ${feedbackHtml}

      <div class="panel-title" id="save-export-title">导出当前存档（生成中…）</div>
      <textarea class="save-textarea" id="save-export-box" readonly></textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" id="btn-copy-save">📋 一键复制存档码</button>
        <button type="button" class="btn" id="btn-dl-json">💾 导出 .json 备份文件</button>
      </div>

      <div class="panel-title" style="margin-top:6px;">导入存档（支持 SKYFANG2:、旧版 SKYFANG1: 或 .json）</div>
      <textarea class="save-textarea" id="save-import-box" placeholder="在此粘贴 SKYFANG2:... 或旧版 SKYFANG1:... 单行存档码，或直接粘贴官方导出的 JSON 内容"></textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="btn btn-amber" id="btn-apply-import">📥 校验并导入存档</button>
        <label class="btn" style="display:inline-flex;align-items:center;cursor:pointer;">
          📂 读取 .json 文件
          <input type="file" id="input-import-file" accept=".json,.txt" style="display:none;" />
        </label>
      </div>

      <div style="margin-top:10px;padding-top:10px;border-top:1px solid rgba(56,232,255,0.16);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <span style="font-size:11px;color:var(--text-muted);">涵盖战役：${theatersSummary}</span>
        ${
          this.confirmResetPending
            ? `<div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-danger" id="btn-confirm-reset">确认清空全部本地进度</button>
                <button type="button" class="btn" id="btn-cancel-reset">取消</button>
              </div>`
            : '<button type="button" class="btn btn-danger" id="btn-ask-reset">重置本地存档</button>'
        }
      </div>
    `;

    void codePromise.then(({ code, version }) => {
      if (seq !== this.saveRenderSeq || this.activeModal !== 'save') return;
      const box = this.els.modalBody.querySelector<HTMLTextAreaElement>('#save-export-box');
      if (box) box.value = code;
      const title = this.els.modalBody.querySelector<HTMLElement>('#save-export-title');
      if (title) {
        const tag = version === 2 ? 'SKYFANG2 压缩' : 'SKYFANG1';
        title.textContent = `导出当前存档（${tag} · 共 ${code.length} 字符）`;
      }
    });

    this.els.modalBody.querySelector('#btn-copy-save')?.addEventListener('click', async () => {
      const { code, version } = await codePromise;
      if (seq !== this.saveRenderSeq) return;
      const prefixLabel = version === 2 ? 'SKYFANG2:' : 'SKYFANG1:';
      try {
        await navigator.clipboard.writeText(code);
        this.saveFeedback = { kind: 'ok', text: `已复制 ${prefixLabel} 单行存档码（${code.length} 字符）到剪贴板！` };
      } catch {
        const box = this.els.modalBody.querySelector<HTMLTextAreaElement>('#save-export-box');
        if (box) {
          box.value = code;
          box.select();
        }
        this.saveFeedback = { kind: 'ok', text: '已全选上方存档码，请按 Ctrl+C 复制。' };
      }
      this.renderSaveModal();
    });

    this.els.modalBody.querySelector('#btn-dl-json')?.addEventListener('click', async () => {
      const jsonText = await exportSaveJsonAsync(this.save);
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `skyfang-ace-save-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.saveFeedback = { kind: 'ok', text: '已导出官方 .json 存档备份文件。' };
      this.renderSaveModal();
    });

    const handleImportText = async (rawText: string) => {
      const res = await importSaveJsonAsync(rawText);
      if (seq !== this.saveRenderSeq || this.activeModal !== 'save') return;
      if (!res.ok) {
        this.saveFeedback = { kind: 'err', text: res.error };
        this.renderSaveModal();
        return;
      }
      this.save = res.data;
      persistSave(this.save);
      audio.setMuted(this.save.muted);
      this.syncMuteIcon();
      this.syncSalvoModeLabel();
      this.engine.syncSave(this.save);
      this.els.meritVal.textContent = `功勋 ${this.save.merit}`;
      this.saveFeedback = {
        kind: 'ok',
        text: `存档导入成功！已恢复 ${this.save.merit} 功勋、${this.save.unlockedJets.length} 架战机与 ${this.save.flightLogs.length} 条飞行日志。`,
      };
      this.renderSaveModal();
    };

    this.els.modalBody.querySelector('#btn-apply-import')?.addEventListener('click', () => {
      const val =
        this.els.modalBody.querySelector<HTMLTextAreaElement>('#save-import-box')?.value ?? '';
      void handleImportText(val);
    });

    this.els.modalBody
      .querySelector<HTMLInputElement>('#input-import-file')
      ?.addEventListener('change', (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          void handleImportText(String(reader.result ?? ''));
        };
        reader.readAsText(file);
      });

    this.els.modalBody.querySelector('#btn-ask-reset')?.addEventListener('click', () => {
      this.confirmResetPending = true;
      this.renderSaveModal();
    });
    this.els.modalBody.querySelector('#btn-cancel-reset')?.addEventListener('click', () => {
      this.confirmResetPending = false;
      this.renderSaveModal();
    });
    this.els.modalBody.querySelector('#btn-confirm-reset')?.addEventListener('click', () => {
      this.save = createDefaultSave();
      persistSave(this.save);
      this.engine.syncSave(this.save);
      this.confirmResetPending = false;
      this.els.meritVal.textContent = '功勋 0';
      this.saveFeedback = { kind: 'ok', text: '本地存档已重置为初始状态。' };
      this.renderSaveModal();
    });
  }
}
