import type {
  CorridorChoice,
  CorridorNodeKind,
  DamageBreakdown,
  DifficultyId,
  FieldShopOffer,
  FlightLogEntry,
  GameModeState,
  GameModeType,
  HangarUpgradeKey,
  HudSnapshot,
  IconId,
  JetId,
  JetMasteryBonus,
  LiveryId,
  MedalDef,
  SaveDataV1,
  SpWeaponId,
  StyleRank,
  SynergyDef,
  UpgradeDef,
} from '../types';
import { CODEX_ENTRIES } from '../data/codex';
import { CORRIDOR_SPECS } from '../data/corridors';
import { getTodayDailyBriefing } from '../data/daily';
import { HANGAR_UPGRADES, getHangarCost } from '../data/hangar';
import { JET_ORDER, JET_SPECS, LIVERIES, LIVERY_ORDER, getLiveryKey } from '../data/jets';
import { MEDALS } from '../data/medals';
import {
  JET_MASTERY_THRESHOLDS,
  STYLE_RANK_CONFIG,
  getJetMastery,
  getPilotRank,
} from '../data/ranks';
import { SP_WEAPONS, SP_WEAPON_ORDER } from '../data/spWeapons';
import { SYNERGIES } from '../data/synergies';
import { THEATERS } from '../data/theaters';
import { AIRDROP_UPGRADES } from '../data/upgrades';
import { assetManager } from '../engine/assets';
import { audio } from '../engine/audio';
import {
  SkyfangGameEngine,
  type AirdropPromptPayload,
  type RunFinishPayload,
} from '../engine/game';
import { exportCombatPosterPng } from '../engine/poster';
import {
  commitAbortedSortie,
  createDefaultSave,
  createDefaultSettings,
  encodeSaveCodeAsync,
  exportSaveJsonAsync,
  importSaveJsonAsync,
  loadSave,
  persistSave,
  recordFlightLog,
} from '../engine/storage';
import {
  escapeHtml,
  formatDuration,
  renderBadgeChip,
  renderEffectList,
  renderRichCopy,
} from './format';
import {
  getFullscreenIconSvg,
  isFullscreenActive,
  isFullscreenSupported,
  onFullscreenChange,
  toggleFullscreen,
} from './fullscreen';
import { renderIcon } from './icons';

type ModalKind = 'none' | 'hangar' | 'medals' | 'codex' | 'logs' | 'settings' | 'save';
type LogSortKey = 'score' | 'wave' | 'kills' | 'date';
type MedalFilter = 'all' | 'unlocked' | 'locked';
type CodexTab = 'enemies' | 'synergies';

const UPGRADE_MAP = new Map<string, UpgradeDef>(AIRDROP_UPGRADES.map((u) => [u.id, u]));
const SYNERGY_MAP = new Map<string, SynergyDef>(SYNERGIES.map((s) => [s.id, s]));

const MODE_META: Record<GameModeType, { label: string; short: string; icon: IconId }> = {
  campaign: { label: '主线战役', short: '战役', icon: 'jet' },
  endless: { label: '无尽王牌', short: '无尽', icon: 'infinity' },
  boss_rush: { label: 'BOSS 攻坚', short: '攻坚', icon: 'crosshair' },
  daily: { label: '每日行动', short: '每日', icon: 'calendar' },
};

const DIFF_META: Record<DifficultyId, { label: string; mult: string; short: string; tag: string }> = {
  standard: { label: '标准 ×1.0', mult: '×1.0', short: '标准', tag: 'tag-hud' },
  ace: { label: '王牌 ×1.35', mult: '×1.35', short: '王牌', tag: 'tag-amber' },
  realistic: { label: '真实 ×1.8', mult: '×1.8', short: '真实', tag: 'tag-red' },
};

const RARITY_LABELS: Record<UpgradeDef['rarity'], string> = {
  standard: '标准',
  tactical: '战术',
  ace: '王牌',
  blackmarket: '黑市高危',
  overclock: '无限超频',
};

const MEDAL_TIER_LABELS: Record<MedalDef['tier'], string> = {
  bronze: '铜质',
  silver: '银质',
  gold: '金质',
  ace: '王牌',
};

const LIVERY_SHORT_NAMES: Record<LiveryId, string> = {
  standard: '标准',
  arctic: '极地',
  ace: '王牌',
};

const CORRIDOR_SHORT_LABELS: Record<CorridorNodeKind, string> = {
  standard: '常规航道',
  ace_intercept: '高危王牌',
  black_market: '黑市空域',
  tanker_refuel: '空中加油',
  ecm_storm: '电子风暴',
  flagship: '旗舰决战',
};

const CORRIDOR_RISK_META: Record<CorridorChoice['risk'], { label: string; tag: string }> = {
  low: { label: 'LOW', tag: 'tag-hud' },
  medium: { label: 'MED', tag: 'tag-ice' },
  high: { label: 'HIGH', tag: 'tag-amber' },
  boss: { label: 'BOSS', tag: 'tag-red' },
};

const DAMAGE_CHANNELS: ReadonlyArray<{
  key: keyof DamageBreakdown;
  label: string;
  color: string;
}> = [
  { key: 'cannon', label: '主炮', color: '#56b4e2' },
  { key: 'missile', label: '导弹', color: '#5ee09b' },
  { key: 'wingman', label: '僚机', color: '#8ba4ba' },
  { key: 'synergy', label: '协同', color: '#d9b566' },
  { key: 'overdrive', label: '超载', color: '#f0a43c' },
];

export class SkyfangApp {
  private root: HTMLElement;
  private save: SaveDataV1;
  private engine!: SkyfangGameEngine;
  private latestHud: HudSnapshot | null = null;
  private previewJetId: JetId;
  private activeModal: ModalKind = 'none';
  private logSort: LogSortKey = 'score';
  private medalFilter: MedalFilter = 'all';
  private codexTab: CodexTab = 'enemies';
  private expandedLogId: string | null = null;
  private saveFeedback: { kind: 'ok' | 'err'; text: string } | null = null;
  private saveRenderSeq = 0;
  private confirmResetPending = false;
  private confirmAbortPending = false;
  private toastTimer = 0;

  // Render diff keys to eliminate redundant innerHTML thrashing at 12fps
  private lastRenderedMode: GameModeState | null = null;
  private lastModulesKey = '';
  private lastSynergyKey = '';
  private lastAwacsKey = '';
  private lastBossPartsKey = '';
  private lastStyleRank: StyleRank | null = null;
  private lastCorridorKey = '';
  private lastSpCode = '';

  // Cleanup listeners
  private unbindFullscreen: (() => void) | null = null;
  private unbindAssets: (() => void) | null = null;
  private resizeHandler: () => void;
  private keydownHandler: (e: KeyboardEvent) => void;

  // Cached DOM references for zero-churn HUD telemetry updates
  private els!: {
    meritTop: HTMLElement;
    pilotRankSlot: HTMLElement;
    jetThumb: HTMLImageElement;
    jetCallsign: HTMLElement;
    jetLiveryPill: HTMLElement;
    jetName: HTMLElement;
    jetRole: HTMLElement;
    shieldVal: HTMLElement;
    shieldFill: HTMLElement;
    hullVal: HTMLElement;
    hullFill: HTMLElement;
    odName: HTMLElement;
    odVal: HTMLElement;
    odFill: HTMLElement;
    odTriggerBtn: HTMLButtonElement;
    odTriggerText: HTMLElement;
    lockBox: HTMLElement;
    spCode: HTMLElement;
    lockVal: HTMLElement;
    flareVal: HTMLElement;
    ciwsVal: HTMLElement;
    wingVal: HTMLElement;
    salvoModePill: HTMLElement;
    rwrIndicator: HTMLElement;
    synergyStrip: HTMLElement;
    synergyCount: HTMLElement;
    synergyBadges: HTMLElement;
    modulesCount: HTMLElement;
    modulesList: HTMLElement;
    theaterCode: HTMLElement;
    modeDiffPill: HTMLElement;
    corridorTag: HTMLElement;
    theaterName: HTMLElement;
    theaterAlt: HTMLElement;
    waveLabel: HTMLElement;
    timeVal: HTMLElement;
    waveFill: HTMLElement;
    scoreVal: HTMLElement;
    comboVal: HTMLElement;
    styleBox: HTMLElement;
    styleRank: HTMLElement;
    styleLabel: HTMLElement;
    styleMult: HTMLElement;
    styleFill: HTMLElement;
    killsVal: HTMLElement;
    grazeVal: HTMLElement;
    meritRunVal: HTMLElement;
    vhfBars: HTMLElement;
    awacsChannel: HTMLElement;
    awacsFeed: HTMLElement;
    bossBanner: HTMLElement;
    bossName: HTMLElement;
    bossCode: HTMLElement;
    bossPhase: HTMLElement;
    bossHpFill: HTMLElement;
    bossPartsRow: HTMLElement;
    hvtBanner: HTMLElement;
    hvtName: HTMLElement;
    hvtTime: HTMLElement;
    hvtHpFill: HTMLElement;
    stageFrame: HTMLElement;
    hudShell: HTMLElement;
    fsBtn: HTMLButtonElement;
    stageSettingsBtn: HTMLButtonElement;
    muteBtn: HTMLButtonElement;
    pauseBtn: HTMLButtonElement;
    deskFsBtn: HTMLButtonElement;
    deskSettingsBtn: HTMLButtonElement;
    deskMuteBtn: HTMLButtonElement;
    deskPauseBtn: HTMLButtonElement;
    navHangar: HTMLButtonElement;
    navMedals: HTMLButtonElement;
    navMedalsSub: HTMLElement;
    navCodex: HTMLButtonElement;
    navLogs: HTMLButtonElement;
    navSettings: HTMLButtonElement;
    navSave: HTMLButtonElement;
    stageOverlay: HTMLElement;
    modalBackdrop: HTMLElement;
    modalTitle: HTMLElement;
    modalBody: HTMLElement;
    toast: HTMLElement;
    // Mobile elements
    mTopHud: HTMLElement;
    mShieldFill: HTMLElement;
    mHullFill: HTMLElement;
    mOdFill: HTMLElement;
    mScore: HTMLElement;
    mWave: HTMLElement;
    mActionPad: HTMLElement;
    mOdBtn: HTMLButtonElement;
    mOdSub: HTMLElement;
    mSalvoBtn: HTMLButtonElement;
    mSalvoSub: HTMLElement;
    mFlareBtn: HTMLButtonElement;
    mFlareSub: HTMLElement;
  };

  constructor(root: HTMLElement) {
    this.root = root;
    this.save = loadSave();
    this.previewJetId = this.save.selectedJet;

    audio.applySettings(this.save.settings);
    audio.setMuted(this.save.muted);
    audio.setMusicState('hangar');
    assetManager.preloadAll();

    this.mountShell();

    const canvas = this.root.querySelector<HTMLCanvasElement>('#game-canvas')!;
    this.engine = new SkyfangGameEngine(canvas, this.save, {
      onHudUpdate: (snap) => this.handleHudUpdate(snap),
      onAirdropReady: (payload) => this.renderAirdropOverlay(payload),
      onRunFinished: (payload) => this.handleRunFinished(payload),
      onMedalUnlocked: (medal) => this.handleLiveMedalUnlocked(medal),
      onSynergyUnlocked: (synergy) => this.handleLiveSynergyUnlocked(synergy),
    });
    this.engine.applySettings(this.save.settings);

    this.unbindAssets = assetManager.onChange(() => {
      if (this.engine.getMode() === 'title') {
        this.renderTitleOverlay();
      }
      if (this.activeModal === 'hangar') {
        this.renderHangarModal();
      }
      this.syncJetBlueprintPreview();
    });

    this.resizeHandler = () => this.engine.resizeCanvas();
    window.addEventListener('resize', this.resizeHandler);

    this.keydownHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.activeModal !== 'none') {
        e.preventDefault();
        this.closeModal();
      }
    };
    window.addEventListener('keydown', this.keydownHandler);

    this.engine.startLoop();
    this.renderTitleOverlay();
    this.syncJetBlueprintPreview();
    this.syncSidebarSummary();
  }

  public destroy(): void {
    window.removeEventListener('resize', this.resizeHandler);
    window.removeEventListener('keydown', this.keydownHandler);
    this.unbindFullscreen?.();
    this.unbindAssets?.();
    window.clearTimeout(this.toastTimer);
    this.engine.destroy();
  }

  // =========================================================================
  // Rank, Mastery, SP Weapon & Damage Breakdown Helpers
  // =========================================================================

  private renderPilotRankPill(xp: number, compact = false): string {
    const { current, next, progress } = getPilotRank(xp);
    const starsHtml = Array.from({ length: current.stars }, () =>
      renderIcon('star', compact ? 8 : 9, 'rank-star'),
    ).join('');
    const barsHtml = Array.from({ length: current.bars }, () => '<i class="rank-bar-seg"></i>').join(
      '',
    );
    const nextHint = next
      ? `距下一军衔 ${next.code} ${next.title} 还需 ${Math.max(0, next.minXp - Math.floor(xp))} XP (${Math.round(progress * 100)}%)`
      : '已达成联队最高王牌军衔';
    return `
      <span class="pilot-rank-pill${compact ? ' compact' : ''}${current.level >= 7 ? ' ace-tier' : ''}" title="${escapeHtml(`军衔 ${current.code} ${current.title} · 累计 ${Math.floor(xp)} XP · ${nextHint}`)}">
        <span class="rank-insignia"><span class="rank-stars">${starsHtml}</span><span class="rank-bars">${barsHtml}</span></span>
        <span class="rank-code">${escapeHtml(current.code)}</span>
        <span class="rank-title">${escapeHtml(current.title)}</span>
      </span>
    `;
  }

  private getMasteryProgress(mastery: JetMasteryBonus): number {
    if (mastery.level >= 5) return 1;
    const prev = JET_MASTERY_THRESHOLDS[mastery.level - 1] ?? 0;
    const span = Math.max(1, mastery.nextLevelXp - prev);
    return Math.max(0, Math.min(1, (mastery.xp - prev) / span));
  }

  private formatMasteryBonusTag(mastery: JetMasteryBonus): string {
    if (mastery.level >= 5) return '王牌大师';
    if (mastery.level === 4) return '锁定+1';
    if (mastery.level === 3) return '极地涂装';
    if (mastery.level === 2) return '航速+4%';
    return '列装适应';
  }

  private formatMasteryTooltip(jetCode: string, mastery: JetMasteryBonus): string {
    const activeParts: string[] = [];
    if (mastery.speedBonus > 0) activeParts.push(`航速+${Math.round(mastery.speedBonus * 100)}%`);
    if (mastery.damageBonus > 0) activeParts.push(`火力+${Math.round(mastery.damageBonus * 100)}%`);
    if (mastery.extraLocks > 0) activeParts.push(`锁定+${mastery.extraLocks}`);
    if (mastery.overdriveBonus > 0) {
      activeParts.push(`超载+${Math.round(mastery.overdriveBonus * 100)}%`);
    }
    const activeText = activeParts.length > 0 ? activeParts.join(' · ') : '暂无额外加成（升至 LV.2 解锁航速+4%）';
    const progressText =
      mastery.level >= 5 ? `${mastery.xp} XP (MAX)` : `${mastery.xp} / ${mastery.nextLevelXp} XP`;
    return `${jetCode} 熟练度 LV.${mastery.level} (${mastery.unlockedTitle}) · ${progressText}\n当前生效：${activeText}\n阶梯解锁：LV.2 航速+4% | LV.3 火力+6%/极地涂装 | LV.4 锁定+1 | LV.5 王牌大师`;
  }

  private renderJetMasteryStrip(jetId: JetId, compact = false): string {
    const jet = JET_SPECS[jetId];
    const xp = this.save.jetMasteryXp[jetId] ?? 0;
    const mastery = getJetMastery(xp);
    const pct = Math.round(this.getMasteryProgress(mastery) * 100);
    const bonusTag = this.formatMasteryBonusTag(mastery);
    const tooltip = this.formatMasteryTooltip(jet.code, mastery);
    return `
      <div class="mastery-strip${compact ? ' compact' : ''}${mastery.level >= 5 ? ' maxed' : ''}" title="${escapeHtml(tooltip)}">
        <span class="mastery-badge">${renderIcon('star', 9)}<span>熟练度 LV.${mastery.level}</span></span>
        <div class="mastery-bar-track"><div class="mastery-bar-fill" style="width:${pct}%"></div></div>
        <span class="mastery-bonus-tag">${escapeHtml(bonusTag)}</span>
      </div>
    `;
  }

  private isSpWeaponUnlocked(spId: SpWeaponId): boolean {
    if (spId === 'aam_std') return true;
    return this.save.unlockedSpWeapons.includes(spId);
  }

  private getSelectedSpWeapon(): SpWeaponId {
    const saved = this.save.selectedSpWeapon;
    if (saved && SP_WEAPONS[saved] && this.isSpWeaponUnlocked(saved)) {
      return saved;
    }
    return 'aam_std';
  }

  private handleSpWeaponSelect(spId: SpWeaponId): boolean {
    audio.unlock();
    const spec = SP_WEAPONS[spId];
    if (!spec) return false;
    if (this.isSpWeaponUnlocked(spId)) {
      this.save.selectedSpWeapon = spId;
      persistSave(this.save);
      this.engine.syncSave(this.save);
      audio.playUiClick();
      this.syncJetBlueprintPreview();
      return true;
    }
    if (this.save.merit < spec.unlockCost) {
      this.showToast(
        `功勋不足：解锁「${spec.code} ${spec.name}」需 ${spec.unlockCost} 功勋（当前 ${this.save.merit}）`,
      );
      return false;
    }
    this.save.merit -= spec.unlockCost;
    if (!this.save.unlockedSpWeapons.includes(spId)) {
      this.save.unlockedSpWeapons.push(spId);
    }
    this.save.selectedSpWeapon = spId;
    persistSave(this.save);
    this.engine.syncSave(this.save);
    audio.playUpgradeConfirm();
    this.syncSidebarSummary();
    this.syncJetBlueprintPreview();
    this.showToast(`已解锁并挂载外挂武器：${spec.code} ${spec.name}`, true);
    return true;
  }

  private renderDamageBreakdownBar(breakdown?: DamageBreakdown, compact = false): string {
    if (!breakdown) return '';
    const total =
      breakdown.cannon +
      breakdown.missile +
      breakdown.wingman +
      breakdown.synergy +
      breakdown.overdrive;
    if (total <= 0) return '';

    const items = DAMAGE_CHANNELS.map((ch) => {
      const value = Math.max(0, breakdown[ch.key] ?? 0);
      const rawPct = (value / total) * 100;
      const pctText = rawPct > 0 && rawPct < 1 ? '<1%' : `${Math.round(rawPct)}%`;
      return { ...ch, value, rawPct, pctText };
    });

    const segsHtml = items
      .filter((it) => it.value > 0)
      .map(
        (it) =>
          `<span class="dmg-bar-seg" style="width:${Math.max(1.5, it.rawPct).toFixed(2)}%;background:${it.color};" title="${escapeHtml(`${it.label}: ${it.value.toLocaleString()} (${it.pctText})`)}"></span>`,
      )
      .join('');

    const legendHtml = items
      .map(
        (it) => `
          <span class="dmg-legend-item${it.value === 0 ? ' zero' : ''}" title="${escapeHtml(`${it.label}: ${it.value.toLocaleString()} 伤害`)}">
            <i class="dmg-dot" style="background:${it.color};"></i>
            <span>${it.label}</span>
            <strong class="num-val">${it.pctText}</strong>
          </span>
        `,
      )
      .join('');

    return `
      <div class="dmg-breakdown-box${compact ? ' compact' : ''}">
        <div class="dmg-breakdown-head">
          <span>${renderIcon('cannon', 11)} 本局火力输出构成</span>
          <span class="dmg-total-val">总输出 ${total.toLocaleString()}</span>
        </div>
        <div class="dmg-bar-track">${segsHtml}</div>
        <div class="dmg-legend-row">${legendHtml}</div>
      </div>
    `;
  }

  // =========================================================================
  // Livery & Unlock Helpers
  // =========================================================================

  private isLiveryUnlocked(jetId: JetId, livery: LiveryId): boolean {
    if (livery === 'standard') return true;
    return this.save.unlockedLiveries.includes(getLiveryKey(jetId, livery));
  }

  private getSelectedLivery(jetId: JetId): LiveryId {
    const saved = this.save.selectedLiveries[jetId];
    if (saved && this.isLiveryUnlocked(jetId, saved)) {
      return saved;
    }
    return 'standard';
  }

  private handleLiverySelect(jetId: JetId, livery: LiveryId): boolean {
    audio.unlock();
    if (!this.save.unlockedJets.includes(jetId)) {
      this.showToast('请先解锁该战机后再更换涂装');
      return false;
    }
    if (this.isLiveryUnlocked(jetId, livery)) {
      this.save.selectedLiveries[jetId] = livery;
      persistSave(this.save);
      this.engine.syncSave(this.save);
      audio.playUiClick();
      this.syncJetBlueprintPreview();
      return true;
    }
    const spec = LIVERIES[livery];
    if (this.save.merit < spec.unlockCost) {
      this.showToast(
        `功勋不足：解锁「${spec.name}」需 ${spec.unlockCost} 功勋（当前 ${this.save.merit}），或达成对应勋章免费解锁`,
      );
      return false;
    }
    this.save.merit -= spec.unlockCost;
    const key = getLiveryKey(jetId, livery);
    if (!this.save.unlockedLiveries.includes(key)) {
      this.save.unlockedLiveries.push(key);
    }
    this.save.selectedLiveries[jetId] = livery;
    persistSave(this.save);
    this.engine.syncSave(this.save);
    audio.playUpgradeConfirm();
    this.syncSidebarSummary();
    this.syncJetBlueprintPreview();
    this.showToast(`已解锁并换装：${JET_SPECS[jetId].code} · ${spec.name}`, true);
    return true;
  }

  private unlockJetIfAffordable(jetId: JetId): boolean {
    audio.unlock();
    const jet = JET_SPECS[jetId];
    if (this.save.unlockedJets.includes(jetId)) {
      this.save.selectedJet = jetId;
      this.previewJetId = jetId;
      persistSave(this.save);
      this.engine.syncSave(this.save);
      audio.playUiClick();
      this.syncJetBlueprintPreview();
      return true;
    }
    if (this.save.merit < jet.unlockCost) {
      this.showToast(`功勋不足：列装 ${jet.code} 需要 ${jet.unlockCost} 功勋（当前 ${this.save.merit}）`);
      return false;
    }
    this.save.merit -= jet.unlockCost;
    this.save.unlockedJets.push(jetId);
    this.save.selectedJet = jetId;
    this.previewJetId = jetId;
    persistSave(this.save);
    this.engine.syncSave(this.save);
    audio.playUpgradeConfirm();
    this.syncSidebarSummary();
    this.syncJetBlueprintPreview();
    this.showToast(`已列装联队座机：${jet.code} ${jet.name}`, true);
    return true;
  }

  // =========================================================================
  // Desktop 3-Column Tactical MFD Shell Mounting
  // =========================================================================

  private mountShell(): void {
    this.root.innerHTML = `
      <div class="hud-shell">
        <!-- Left MFD: AIRFRAME // 机身态势 -->
        <aside class="side-panel panel-left">
          <div class="panel-header">
            <span class="panel-title">AIRFRAME // 机身态势</span>
            <span class="panel-sub" id="hud-merit-top">MERIT ${this.save.merit}</span>
          </div>

          <div class="pilot-rank-strip" id="hud-pilot-rank-slot"></div>

          <div class="jet-blueprint-card">
            <div class="jet-blueprint-thumb">
              <img id="hud-jet-thumb" alt="当前座机预览" />
            </div>
            <div class="jet-meta">
              <div class="jet-meta-top">
                <span class="callsign" id="hud-jet-callsign">SKY-01</span>
                <span class="livery-code-pill" id="hud-jet-livery">STD-01</span>
              </div>
              <h3 id="hud-jet-name">J-20B 威龙隐身型</h3>
              <div class="role" id="hud-jet-role">隐身制空 / 极速多锁</div>
            </div>
          </div>

          <div class="bar-group">
            <div class="meter-row">
              <div class="meter-label">
                <span><span class="k-code">SHLD</span>偏导护盾</span>
                <span class="val" id="hud-shield-val">88 / 88</span>
              </div>
              <div class="meter-track"><div class="meter-fill fill-shield" id="hud-shield-fill" style="width:100%"></div></div>
            </div>
            <div class="meter-row">
              <div class="meter-label">
                <span><span class="k-code">HULL</span>结构装甲</span>
                <span class="val" id="hud-hull-val">100 / 100</span>
              </div>
              <div class="meter-track"><div class="meter-fill fill-hull" id="hud-hull-fill" style="width:100%"></div></div>
            </div>
            <div class="meter-row">
              <div class="meter-label">
                <span><span class="k-code">OVRD</span><span id="hud-od-name">战术超载</span></span>
                <span class="val" id="hud-od-val">0%</span>
              </div>
              <div class="meter-track"><div class="meter-fill fill-overdrive" id="hud-od-fill" style="width:0%"></div></div>
              <button type="button" class="od-trigger-btn hidden" id="btn-hud-od-trigger">
                <span>${renderIcon('bolt', 13)} <span id="hud-od-trigger-text">启动超载</span></span>
                <kbd>E</kbd>
              </button>
            </div>
          </div>

          <div class="sys-grid">
            <div class="sys-box" id="hud-lock-box">
              <span class="k">${renderIcon('radar', 11)} LOCK <span class="sp-code-chip" id="hud-sp-code">4AAM</span></span>
              <span class="v green" id="hud-lock-val">0 / 6</span>
            </div>
            <div class="sys-box">
              <span class="k">${renderIcon('flare', 11)} FLARE 桶滚热焰</span>
              <span class="v amber" id="hud-flare-val">READY</span>
            </div>
            <div class="sys-box">
              <span class="k">${renderIcon('ciws', 11)} CIWS 近防系统</span>
              <span class="v" id="hud-ciws-val">OFFLINE</span>
            </div>
            <div class="sys-box">
              <span class="k">${renderIcon('wingman', 11)} WING 隐身僚机</span>
              <span class="v" id="hud-wing-val">0 架</span>
            </div>
          </div>

          <div class="fc-status-row">
            <button type="button" class="salvo-toggle-btn" id="btn-salvo-toggle" title="切换导弹齐射模式 (快捷键 M)">
              <span>火控齐射</span>
              <span class="salvo-pill" id="hud-salvo-pill">手动齐射</span>
            </button>
            <div class="rwr-indicator" id="hud-rwr-ind">
              ${renderIcon('radar', 11)}<span>RWR CLEAR</span>
            </div>
          </div>

          <div class="synergy-strip hidden" id="hud-synergy-strip">
            <div class="synergy-strip-head">
              <span>${renderIcon('synergy', 11)} SYNERGY // 联队协同协议</span>
              <span id="hud-synergy-count">0</span>
            </div>
            <div class="synergy-badges" id="hud-synergy-badges"></div>
          </div>

          <div class="modules-section">
            <div class="panel-header">
              <span class="panel-title">LOADOUT // 挂载模块</span>
              <span class="panel-sub" id="hud-modules-count">0 项</span>
            </div>
            <div class="modules-list" id="hud-modules-list">
              <div class="empty-hint">每波击破敌群后接收战术空投模块，双模块组合可触发联队协同协议。</div>
            </div>
          </div>

          <div class="keybinds-strip">
            <span><kbd>WASD</kbd>机动</span>
            <span><kbd>RMB</kbd>/<kbd>J</kbd>齐射</span>
            <span><kbd>SPACE</kbd>桶滚</span>
            <span><kbd>E</kbd>超载</span>
            <span><kbd>1-6</kbd>空投</span>
            <span><kbd>P</kbd>暂停</span>
          </div>
        </aside>

        <!-- Center Combat Stage -->
        <main class="stage-column">
          <div class="stage-frame">
            <canvas id="game-canvas"></canvas>

            <!-- Mobile Compact Top HUD (hidden until active combat) -->
            <div class="mobile-top-hud hidden" id="mobile-top-hud">
              <div class="mobile-top-row">
                <div class="mobile-bars">
                  <div class="m-bar-item">
                    <span class="m-bar-lbl">SHD</span>
                    <div class="meter-track slim"><div class="meter-fill fill-shield" id="m-shield-fill" style="width:100%"></div></div>
                  </div>
                  <div class="m-bar-item">
                    <span class="m-bar-lbl">HUL</span>
                    <div class="meter-track slim"><div class="meter-fill fill-hull" id="m-hull-fill" style="width:100%"></div></div>
                  </div>
                  <div class="m-bar-item">
                    <span class="m-bar-lbl">OVD</span>
                    <div class="meter-track slim"><div class="meter-fill fill-overdrive" id="m-od-fill" style="width:0%"></div></div>
                  </div>
                </div>
                <div class="mobile-score">
                  <span class="s" id="m-score">0</span>
                  <span class="w" id="m-wave">T1 · W1/5</span>
                </div>
              </div>
            </div>

            <!-- Stage Top-Right Crisp MFD Switches -->
            <div class="stage-top-bar">
              <button type="button" class="icon-btn" id="btn-fullscreen" title="全屏" aria-label="全屏"></button>
              <button type="button" class="icon-btn" id="btn-stage-settings" title="战术设置" aria-label="战术设置">
                ${renderIcon('settings', 15)}
              </button>
              <button type="button" class="icon-btn" id="btn-mute" title="音频静音" aria-label="音频静音"></button>
              <button type="button" class="icon-btn hidden" id="btn-pause" title="暂停/继续" aria-label="暂停/继续">
                ${renderIcon('pause', 15)}
              </button>
            </div>

            <!-- Boss Multi-Part HUD Banner -->
            <div class="boss-hud-banner hidden" id="boss-hud-banner">
              <div class="boss-hud-title">
                <span class="boss-hud-left">
                  <span class="tac-tag tag-red boss-badge">${renderIcon('warning', 10)} 旗舰威胁</span>
                  <span id="boss-hud-name">BOSS</span>
                </span>
                <span class="boss-hud-right">
                  <span class="boss-hud-code" id="boss-hud-code">CODE</span>
                  <span class="boss-phase-badge" id="boss-hud-phase">PHASE 1</span>
                </span>
              </div>
              <div class="boss-hp-track"><div class="boss-hp-fill" id="boss-hp-fill" style="width:100%"></div></div>
              <div class="boss-parts-row" id="boss-parts-row"></div>
            </div>

            <!-- HVT Timed Bounty Strip -->
            <div class="hvt-hud-banner hidden" id="hvt-hud-banner">
              <div class="hvt-hud-row">
                <span class="hvt-hud-left">
                  ${renderIcon('crosshair', 11)}
                  <span class="tac-tag tag-amber">HVT 悬赏拦截</span>
                  <span class="hvt-hud-name" id="hvt-hud-name">绯刃</span>
                </span>
                <span class="hvt-hud-time" id="hvt-hud-time">12.0s</span>
              </div>
              <div class="hvt-hp-track"><div class="hvt-hp-fill" id="hvt-hp-fill" style="width:100%"></div></div>
            </div>

            <!-- Mobile Bottom-Right Touch Action Pad -->
            <div class="mobile-action-pad hidden" id="mobile-action-pad">
              <button type="button" class="touch-mfd-btn overdrive hidden" id="btn-mobile-od">
                ${renderIcon('bolt', 14)}
                <span>超载</span>
                <span class="sub" id="m-od-sub">READY</span>
              </button>
              <button type="button" class="touch-mfd-btn" id="btn-mobile-salvo">
                ${renderIcon('missile', 14)}
                <span>齐射</span>
                <span class="sub" id="m-salvo-sub">0/6</span>
              </button>
              <button type="button" class="touch-mfd-btn flare" id="btn-mobile-flare">
                ${renderIcon('flare', 14)}
                <span>热焰</span>
                <span class="sub" id="m-flare-sub">READY</span>
              </button>
            </div>

            <!-- In-Stage Overlay Deck -->
            <div class="stage-overlay" id="stage-overlay"></div>
          </div>
        </main>

        <!-- Right MFD: THEATER // 战区电台 -->
        <aside class="side-panel panel-right">
          <div class="panel-header">
            <span class="panel-title">THEATER // 战区电台</span>
            <div class="right-panel-tools">
              <button type="button" class="icon-btn" id="btn-desk-fullscreen" title="全屏" aria-label="全屏"></button>
              <button type="button" class="icon-btn" id="btn-desk-settings" title="战术设置" aria-label="战术设置">
                ${renderIcon('settings', 13)}
              </button>
              <button type="button" class="icon-btn" id="btn-desk-mute" title="音频静音" aria-label="音频静音"></button>
              <button type="button" class="icon-btn hidden" id="btn-desk-pause" title="暂停/继续" aria-label="暂停/继续">
                ${renderIcon('pause', 13)}
              </button>
            </div>
          </div>

          <div class="theater-strip">
            <div class="theater-top-line">
              <span class="theater-code" id="hud-theater-code">OP-01 OCEAN SHIELD</span>
              <span style="display:inline-flex;align-items:center;gap:5px;flex-shrink:0;">
                <span class="panel-sub" id="hud-wave-label">W1/5 (#1)</span>
                <span class="mode-diff-pill" id="hud-mode-diff">战役 · 标准</span>
              </span>
            </div>
            <div class="theater-name-line">
              <span class="theater-name-wrap">
                <span class="theater-name" id="hud-theater-name">远洋航母截击</span>
                <span class="corridor-micro-tag hidden" id="hud-corridor-tag">常规航道</span>
              </span>
              <span class="theater-alt" id="hud-theater-alt">FL240 · 7,300m</span>
            </div>
            <div class="meter-row">
              <div class="meter-label">
                <span>波次推进进度</span>
                <span class="val" id="hud-time-val">0:00</span>
              </div>
              <div class="meter-track"><div class="meter-fill fill-wave" id="hud-wave-fill" style="width:0%"></div></div>
            </div>
          </div>

          <div class="score-hero reticle-frame">
            <div class="score-hero-top">
              <div class="score-hero-left">
                <div class="lbl">TACTICAL SCORE</div>
                <div class="score-num-row">
                  <div class="num" id="hud-score-val">0</div>
                  <div class="combo-pill" id="hud-combo-val">0 HIT</div>
                </div>
              </div>
              <div class="style-meter-box" id="hud-style-box" style="--style-color:#7c93ad;">
                <div class="style-rank-stamp" id="hud-style-rank">D</div>
                <div class="style-meta-col">
                  <span class="style-mult" id="hud-style-mult">×1.00</span>
                  <span class="style-label" id="hud-style-label">巡航接敌</span>
                </div>
              </div>
            </div>
            <div class="style-decay-track">
              <div class="style-decay-fill" id="hud-style-fill" style="width:0%;background:#7c93ad;"></div>
            </div>
          </div>

          <div class="telemetry-tri">
            <div class="sys-box">
              <span class="k">击落</span>
              <span class="v" id="hud-kills-val">0</span>
            </div>
            <div class="sys-box">
              <span class="k">擦弹</span>
              <span class="v green" id="hud-graze-val">0</span>
            </div>
            <div class="sys-box">
              <span class="k">本局功勋</span>
              <span class="v amber" id="hud-merit-run">+0</span>
            </div>
          </div>

          <div class="awacs-box">
            <div class="awacs-head">
              <span class="awacs-head-left">
                <span class="live-dot"></span>
                <span>AWACS 战术电台</span>
              </span>
              <span class="awacs-head-left">
                <span class="vhf-bars" id="hud-vhf-bars"><i></i><i></i><i></i><i></i></span>
                <span class="awacs-ch" id="hud-awacs-ch">CH-07</span>
              </span>
            </div>
            <div class="awacs-feed" id="hud-awacs-feed"></div>
          </div>

          <div class="cmd-grid panel-nav-grid">
            <button type="button" class="cmd-btn" id="nav-hangar">
              ${renderIcon('hangar', 14)}
              <span>机库改装</span>
            </button>
            <button type="button" class="cmd-btn" id="nav-medals">
              ${renderIcon('medal', 14)}
              <span>勋章成就</span>
              <span class="cmd-sub" id="nav-medals-sub">0/${MEDALS.length}</span>
            </button>
            <button type="button" class="cmd-btn" id="nav-codex">
              ${renderIcon('codex', 14)}
              <span>敌情图鉴</span>
            </button>
            <button type="button" class="cmd-btn" id="nav-logs">
              ${renderIcon('logs', 14)}
              <span>王牌日志</span>
            </button>
            <button type="button" class="cmd-btn" id="nav-settings">
              ${renderIcon('settings', 14)}
              <span>战术设置</span>
            </button>
            <button type="button" class="cmd-btn" id="nav-save">
              ${renderIcon('save', 14)}
              <span>存档管理</span>
            </button>
          </div>

          <div class="panel-footer">
            <span>SKYFANG ACE v2.0</span>
            <span>TACTICAL AIR SUPERIORITY</span>
          </div>
        </aside>
      </div>

      <!-- Shared Modal Sheet -->
      <div class="modal-backdrop hidden" id="modal-backdrop">
        <div class="modal-sheet">
          <div class="modal-head">
            <h2 id="modal-title">面板</h2>
            <button type="button" class="icon-btn" id="modal-close" aria-label="关闭窗口">关闭</button>
          </div>
          <div class="modal-body" id="modal-body"></div>
        </div>
      </div>

      <div class="toast-float" id="toast-float"></div>
    `;

    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel)!;
    this.els = {
      meritTop: q('#hud-merit-top'),
      pilotRankSlot: q('#hud-pilot-rank-slot'),
      jetThumb: q<HTMLImageElement>('#hud-jet-thumb'),
      jetCallsign: q('#hud-jet-callsign'),
      jetLiveryPill: q('#hud-jet-livery'),
      jetName: q('#hud-jet-name'),
      jetRole: q('#hud-jet-role'),
      shieldVal: q('#hud-shield-val'),
      shieldFill: q('#hud-shield-fill'),
      hullVal: q('#hud-hull-val'),
      hullFill: q('#hud-hull-fill'),
      odName: q('#hud-od-name'),
      odVal: q('#hud-od-val'),
      odFill: q('#hud-od-fill'),
      odTriggerBtn: q<HTMLButtonElement>('#btn-hud-od-trigger'),
      odTriggerText: q('#hud-od-trigger-text'),
      lockBox: q('#hud-lock-box'),
      spCode: q('#hud-sp-code'),
      lockVal: q('#hud-lock-val'),
      flareVal: q('#hud-flare-val'),
      ciwsVal: q('#hud-ciws-val'),
      wingVal: q('#hud-wing-val'),
      salvoModePill: q('#hud-salvo-pill'),
      rwrIndicator: q('#hud-rwr-ind'),
      synergyStrip: q('#hud-synergy-strip'),
      synergyCount: q('#hud-synergy-count'),
      synergyBadges: q('#hud-synergy-badges'),
      modulesCount: q('#hud-modules-count'),
      modulesList: q('#hud-modules-list'),
      theaterCode: q('#hud-theater-code'),
      modeDiffPill: q('#hud-mode-diff'),
      corridorTag: q('#hud-corridor-tag'),
      theaterName: q('#hud-theater-name'),
      theaterAlt: q('#hud-theater-alt'),
      waveLabel: q('#hud-wave-label'),
      timeVal: q('#hud-time-val'),
      waveFill: q('#hud-wave-fill'),
      scoreVal: q('#hud-score-val'),
      comboVal: q('#hud-combo-val'),
      styleBox: q('#hud-style-box'),
      styleRank: q('#hud-style-rank'),
      styleLabel: q('#hud-style-label'),
      styleMult: q('#hud-style-mult'),
      styleFill: q('#hud-style-fill'),
      killsVal: q('#hud-kills-val'),
      grazeVal: q('#hud-graze-val'),
      meritRunVal: q('#hud-merit-run'),
      vhfBars: q('#hud-vhf-bars'),
      awacsChannel: q('#hud-awacs-ch'),
      awacsFeed: q('#hud-awacs-feed'),
      bossBanner: q('#boss-hud-banner'),
      bossName: q('#boss-hud-name'),
      bossCode: q('#boss-hud-code'),
      bossPhase: q('#boss-hud-phase'),
      bossHpFill: q('#boss-hp-fill'),
      bossPartsRow: q('#boss-parts-row'),
      hvtBanner: q('#hvt-hud-banner'),
      hvtName: q('#hvt-hud-name'),
      hvtTime: q('#hvt-hud-time'),
      hvtHpFill: q('#hvt-hp-fill'),
      stageFrame: q('.stage-frame'),
      hudShell: q('.hud-shell'),
      fsBtn: q<HTMLButtonElement>('#btn-fullscreen'),
      stageSettingsBtn: q<HTMLButtonElement>('#btn-stage-settings'),
      muteBtn: q<HTMLButtonElement>('#btn-mute'),
      pauseBtn: q<HTMLButtonElement>('#btn-pause'),
      deskFsBtn: q<HTMLButtonElement>('#btn-desk-fullscreen'),
      deskSettingsBtn: q<HTMLButtonElement>('#btn-desk-settings'),
      deskMuteBtn: q<HTMLButtonElement>('#btn-desk-mute'),
      deskPauseBtn: q<HTMLButtonElement>('#btn-desk-pause'),
      navHangar: q<HTMLButtonElement>('#nav-hangar'),
      navMedals: q<HTMLButtonElement>('#nav-medals'),
      navMedalsSub: q('#nav-medals-sub'),
      navCodex: q<HTMLButtonElement>('#nav-codex'),
      navLogs: q<HTMLButtonElement>('#nav-logs'),
      navSettings: q<HTMLButtonElement>('#nav-settings'),
      navSave: q<HTMLButtonElement>('#nav-save'),
      stageOverlay: q('#stage-overlay'),
      modalBackdrop: q('#modal-backdrop'),
      modalTitle: q('#modal-title'),
      modalBody: q('#modal-body'),
      toast: q('#toast-float'),
      mTopHud: q('#mobile-top-hud'),
      mShieldFill: q('#m-shield-fill'),
      mHullFill: q('#m-hull-fill'),
      mOdFill: q('#m-od-fill'),
      mScore: q('#m-score'),
      mWave: q('#m-wave'),
      mActionPad: q('#mobile-action-pad'),
      mOdBtn: q<HTMLButtonElement>('#btn-mobile-od'),
      mOdSub: q('#m-od-sub'),
      mSalvoBtn: q<HTMLButtonElement>('#btn-mobile-salvo'),
      mSalvoSub: q('#m-salvo-sub'),
      mFlareBtn: q<HTMLButtonElement>('#btn-mobile-flare'),
      mFlareSub: q('#m-flare-sub'),
    };

    // Bind static controls
    q('#btn-salvo-toggle').addEventListener('click', () => this.toggleAutoSalvo());
    this.els.odTriggerBtn.addEventListener('click', () => {
      audio.unlock();
      this.engine.triggerOverdriveManual();
    });
    const onFsClick = () => {
      audio.unlock();
      audio.playUiClick();
      void toggleFullscreen();
    };
    const onSettingsClick = () => this.openModal('settings');
    const onMuteClick = () => this.toggleMute();
    const onPauseClick = () => {
      audio.unlock();
      const m = this.engine.getMode();
      if (m === 'playing' || m === 'paused') {
        audio.playUiClick();
        this.engine.togglePause();
      }
    };

    this.els.fsBtn.addEventListener('click', onFsClick);
    this.els.deskFsBtn.addEventListener('click', onFsClick);
    this.els.stageSettingsBtn.addEventListener('click', onSettingsClick);
    this.els.deskSettingsBtn.addEventListener('click', onSettingsClick);
    this.els.muteBtn.addEventListener('click', onMuteClick);
    this.els.deskMuteBtn.addEventListener('click', onMuteClick);
    this.els.pauseBtn.addEventListener('click', onPauseClick);
    this.els.deskPauseBtn.addEventListener('click', onPauseClick);

    this.els.navHangar.addEventListener('click', () => this.openModal('hangar'));
    this.els.navMedals.addEventListener('click', () => this.openModal('medals'));
    this.els.navCodex.addEventListener('click', () => this.openModal('codex'));
    this.els.navLogs.addEventListener('click', () => this.openModal('logs'));
    this.els.navSettings.addEventListener('click', () => this.openModal('settings'));
    this.els.navSave.addEventListener('click', () => this.openModal('save'));

    q('#modal-close').addEventListener('click', () => this.closeModal());
    this.els.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === this.els.modalBackdrop) this.closeModal();
    });

    // Mobile action buttons (instant touchstart + click fallback)
    const fireOd = (e: Event) => {
      e.preventDefault();
      audio.unlock();
      this.engine.triggerOverdriveManual();
    };
    const fireSalvo = (e: Event) => {
      e.preventDefault();
      audio.unlock();
      this.engine.triggerMissileSalvo();
    };
    const fireFlare = (e: Event) => {
      e.preventDefault();
      audio.unlock();
      this.engine.triggerBarrelRoll();
    };
    this.els.mOdBtn.addEventListener('touchstart', fireOd, { passive: false });
    this.els.mOdBtn.addEventListener('click', fireOd);
    this.els.mSalvoBtn.addEventListener('touchstart', fireSalvo, { passive: false });
    this.els.mSalvoBtn.addEventListener('click', fireSalvo);
    this.els.mFlareBtn.addEventListener('touchstart', fireFlare, { passive: false });
    this.els.mFlareBtn.addEventListener('click', fireFlare);

    this.syncMuteIcon();
    this.syncSalvoModeLabel();
    this.syncFullscreenButton();
    this.unbindFullscreen = onFullscreenChange(() => {
      this.syncFullscreenButton();
      this.engine.resizeCanvas();
    });
  }

  private syncFullscreenButton(): void {
    const supported = isFullscreenSupported();
    const active = supported && isFullscreenActive();
    const label = active ? '退出全屏' : '全屏';
    this.els.stageFrame.classList.toggle('has-fs-btn', supported);
    for (const btn of [this.els.fsBtn, this.els.deskFsBtn]) {
      btn.classList.toggle('hidden', !supported);
      if (supported) {
        btn.innerHTML = getFullscreenIconSvg(active);
        btn.classList.toggle('is-active', active);
        btn.title = label;
        btn.setAttribute('aria-label', label);
      }
    }
    const pauseFsBtn = this.els.stageOverlay.querySelector<HTMLButtonElement>('#btn-pause-fullscreen');
    if (pauseFsBtn) {
      pauseFsBtn.innerHTML = `${getFullscreenIconSvg(active)} <span>${active ? '退出全屏' : '全屏显示'}</span>`;
    }
  }

  private clearToast(): void {
    window.clearTimeout(this.toastTimer);
    this.els.toast.classList.remove('show');
  }

  private showToast(text: string, highlight = false): void {
    this.els.toast.textContent = text;
    this.els.toast.classList.toggle('gold', highlight);
    this.els.toast.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.els.toast.classList.remove('show');
    }, highlight ? 3000 : 2200);
  }

  private handleLiveMedalUnlocked(medal: MedalDef): void {
    this.showToast(`勋章达成 [${medal.code}] ${medal.name} (+${medal.meritReward} 功勋)`, true);
  }

  private handleLiveSynergyUnlocked(synergy: SynergyDef): void {
    this.showToast(`联队协同激活 [${synergy.code}] ${synergy.name}`, true);
  }

  private toggleAutoSalvo(): void {
    audio.unlock();
    audio.playUiClick();
    this.save.autoSalvo = !this.save.autoSalvo;
    persistSave(this.save);
    this.engine.setAutoSalvo(this.save.autoSalvo);
    this.syncSalvoModeLabel();
    this.showToast(this.save.autoSalvo ? '火控已切换：自动齐射' : '火控已切换：手动齐射');
  }

  private syncSalvoModeLabel(): void {
    this.els.salvoModePill.textContent = this.save.autoSalvo ? '自动齐射' : '手动齐射';
    this.els.salvoModePill.classList.toggle('auto', this.save.autoSalvo);
  }

  private toggleMute(): void {
    audio.unlock();
    this.save.muted = !this.save.muted;
    persistSave(this.save);
    audio.setMuted(this.save.muted);
    if (!this.save.muted) audio.playUiClick();
    this.syncMuteIcon();
  }

  private syncMuteIcon(): void {
    const iconId: IconId = this.save.muted ? 'sound_off' : 'sound_on';
    const title = this.save.muted ? '取消静音' : '静音';
    this.els.muteBtn.innerHTML = renderIcon(iconId, 15);
    this.els.deskMuteBtn.innerHTML = renderIcon(iconId, 13);
    for (const btn of [this.els.muteBtn, this.els.deskMuteBtn]) {
      btn.classList.toggle('is-active', !this.save.muted);
      btn.title = title;
    }
  }

  private syncSidebarSummary(): void {
    const meritRun =
      this.latestHud?.mode === 'playing' ||
      this.latestHud?.mode === 'paused' ||
      this.latestHud?.mode === 'airdrop'
        ? this.latestHud.meritRun
        : 0;
    this.els.meritTop.textContent = `MERIT ${this.save.merit + meritRun}`;
    this.els.navMedalsSub.textContent = `${this.save.unlockedMedals.length}/${MEDALS.length}`;
    this.els.modeDiffPill.textContent = `${MODE_META[this.save.gameMode].short} · ${DIFF_META[this.save.difficulty].short}`;

    const rankInfo = getPilotRank(this.save.pilotXp);
    const pct = Math.round(rankInfo.progress * 100);
    const xpLabel = rankInfo.next ? `${Math.floor(this.save.pilotXp)}/${rankInfo.next.minXp}` : 'MAX';
    this.els.pilotRankSlot.innerHTML = `
      <span class="pilot-rank-strip-left">
        <span class="pilot-rank-k">RANK</span>
        ${this.renderPilotRankPill(this.save.pilotXp, true)}
      </span>
      <span class="pilot-rank-xp-wrap" title="军衔经验进度 ${pct}%">
        <span class="pilot-rank-track"><span class="pilot-rank-fill" style="width:${pct}%"></span></span>
        <span class="pilot-rank-xp-val">${xpLabel}</span>
      </span>
    `;
  }

  private syncJetBlueprintPreview(): void {
    const inRun =
      this.latestHud &&
      (this.latestHud.mode === 'playing' ||
        this.latestHud.mode === 'paused' ||
        this.latestHud.mode === 'airdrop');
    const jetId = inRun ? this.latestHud!.jetId : this.previewJetId;
    const livery = inRun ? this.latestHud!.livery : this.getSelectedLivery(jetId);
    const spId: SpWeaponId =
      inRun && this.latestHud!.spWeaponId && SP_WEAPONS[this.latestHud!.spWeaponId]
        ? this.latestHud!.spWeaponId
        : this.getSelectedSpWeapon();
    const jet = JET_SPECS[jetId];
    const liverySpec = LIVERIES[livery];
    const spSpec = SP_WEAPONS[spId];

    this.els.jetThumb.src = assetManager.getJetPreviewDataUrl(jetId, livery);
    this.els.jetCallsign.textContent = jet.callsign;
    this.els.jetLiveryPill.textContent = liverySpec.code;
    this.els.jetLiveryPill.className = `livery-code-pill livery-${livery}`;
    this.els.jetName.textContent = `${jet.code} ${jet.name}`;
    this.els.jetRole.textContent = jet.role;
    this.els.odName.textContent = jet.overdriveName;

    if (this.lastSpCode !== spSpec.code) {
      this.lastSpCode = spSpec.code;
      this.els.spCode.textContent = spSpec.code;
      this.els.spCode.title = `${spSpec.code} ${spSpec.name} · ${spSpec.role}`;
    }

    if (!inRun) {
      const mastery = getJetMastery(this.save.jetMasteryXp[jetId] ?? 0);
      const previewHull = jet.baseHull + this.save.hangar.armor * 18;
      const previewShield = jet.baseShield + this.save.hangar.shield * 16;
      const baseLocks = Math.min(12, jet.maxLocks + this.save.hangar.radar + mastery.extraLocks);
      const previewLocks = Math.max(1, Math.min(14, Math.round(baseLocks * spSpec.lockCapMult)));
      this.els.shieldVal.textContent = `${previewShield} / ${previewShield}`;
      this.els.shieldFill.style.width = '100%';
      this.els.hullVal.textContent = `${previewHull} / ${previewHull}`;
      this.els.hullFill.style.width = '100%';
      this.els.hullFill.classList.remove('mid', 'low');
      this.els.lockVal.textContent = `0 / ${previewLocks}`;
      this.els.wingVal.textContent = `${jet.startingWingmen} 架`;
    }
  }

  // =========================================================================
  // Live 12fps HUD Telemetry Handler
  // =========================================================================

  private handleHudUpdate(snap: HudSnapshot): void {
    const prevMode = this.lastRenderedMode;
    this.latestHud = snap;
    this.syncJetBlueprintPreview();

    const shieldPct = Math.max(0, Math.min(100, (snap.shield / Math.max(1, snap.maxShield)) * 100));
    const hullPct = Math.max(0, Math.min(100, (snap.hull / Math.max(1, snap.maxHull)) * 100));
    const odPct = Math.max(0, Math.min(100, snap.overdriveCharge));

    // Bars (in title mode, keep Left MFD synced to the inspected jet preview)
    if (snap.mode !== 'title') {
      this.els.shieldVal.textContent = `${snap.shield} / ${snap.maxShield}${snap.shieldRecharging ? ' +' : ''}`;
      this.els.shieldFill.style.width = `${shieldPct}%`;

      this.els.hullVal.textContent = `${snap.hull} / ${snap.maxHull}`;
      this.els.hullFill.style.width = `${hullPct}%`;
      this.els.hullFill.classList.toggle('mid', hullPct >= 30 && hullPct < 55);
      this.els.hullFill.classList.toggle('low', hullPct < 30);
    }

    const odReady = snap.overdriveCharge >= 100 && !snap.overdriveActive;
    this.els.odName.textContent = snap.overdriveName || JET_SPECS[snap.jetId].overdriveName;
    this.els.odVal.textContent = snap.overdriveActive
      ? 'ACTIVE'
      : odReady
        ? 'READY'
        : `${Math.round(odPct)}%`;
    this.els.odFill.style.width = `${odPct}%`;
    this.els.odFill.classList.toggle('ready', odReady);
    this.els.odFill.classList.toggle('active', snap.overdriveActive);

    const showOdBtn = snap.mode === 'playing' && odReady;
    this.els.odTriggerBtn.classList.toggle('hidden', !showOdBtn);
    if (showOdBtn) {
      this.els.odTriggerText.textContent = `启动 · ${snap.overdriveName || JET_SPECS[snap.jetId].overdriveName}`;
    }

    // 2x2 Systems Grid
    if (snap.mode !== 'title') {
      this.els.lockBox.classList.toggle('jammed', snap.ecmJammed);
      this.els.lockVal.className = `v ${snap.ecmJammed ? 'red' : 'green'}`;
      this.els.lockVal.textContent = snap.ecmJammed
        ? `ECM JAM (${snap.locksCount}/${snap.maxLocks})`
        : `${snap.locksCount} / ${snap.maxLocks}`;

      this.els.wingVal.className = `v ${snap.wingmanCount > 0 ? 'ice' : ''}`;
      this.els.wingVal.textContent = `${snap.wingmanCount} 架`;
    } else {
      this.els.lockBox.classList.remove('jammed');
      this.els.lockVal.className = 'v green';
    }

    this.els.flareVal.className = `v ${snap.flareCooldown <= 0 ? 'green' : 'amber'}`;
    this.els.flareVal.textContent =
      snap.flareCooldown <= 0 ? 'READY' : `${snap.flareCooldown.toFixed(1)}s`;

    this.els.ciwsVal.className = `v ${snap.ciwsLevel > 0 ? 'green' : ''}`;
    this.els.ciwsVal.textContent = snap.ciwsLevel > 0 ? `LV.${snap.ciwsLevel} ONLINE` : 'OFFLINE';

    // RWR Status
    const hasThreat = snap.rwrThreatCount > 0 && snap.mode === 'playing';
    this.els.rwrIndicator.classList.toggle('threat', hasThreat);
    this.els.rwrIndicator.innerHTML = hasThreat
      ? `${renderIcon('warning', 11)}<span>RWR MSL ×${snap.rwrThreatCount}</span>`
      : `${renderIcon('radar', 11)}<span>RWR CLEAR</span>`;

    // Active Synergies Strip (diff-gated)
    const synKey = snap.activeSynergies.join(',');
    if (synKey !== this.lastSynergyKey) {
      this.lastSynergyKey = synKey;
      if (snap.activeSynergies.length === 0) {
        this.els.synergyStrip.classList.add('hidden');
      } else {
        this.els.synergyStrip.classList.remove('hidden');
        this.els.synergyCount.textContent = `${snap.activeSynergies.length}`;
        this.els.synergyBadges.innerHTML = snap.activeSynergies
          .map((synId) => {
            const def = SYNERGY_MAP.get(synId);
            const icon: IconId = def?.icon ?? 'synergy';
            const label = def ? `${def.name}` : synId;
            return `<span class="syn-badge" title="${escapeHtml(def?.summary ?? '')}">${renderIcon(icon, 11)}<span>${escapeHtml(label)}</span></span>`;
          })
          .join('');
      }
    }

    // Equipped Modules List (diff-gated, highlight Lv.3 Apex Awakened modules)
    const apexSet = new Set<string>(snap.apexUpgrades ?? []);
    const modKey = snap.equippedUpgrades
      .map((m) => `${m.id}:${m.count}:${m.apex || apexSet.has(m.id) ? 1 : 0}`)
      .join('|');
    if (modKey !== this.lastModulesKey) {
      this.lastModulesKey = modKey;
      this.els.modulesCount.textContent = `${snap.equippedUpgrades.length} 项`;
      if (snap.equippedUpgrades.length === 0) {
        this.els.modulesList.innerHTML =
          '<div class="empty-hint">每波击破敌群后接收战术空投模块，双模块组合可触发联队协同协议。</div>';
      } else {
        this.els.modulesList.innerHTML = snap.equippedUpgrades
          .map((m) => {
            const isApex = Boolean(m.apex || apexSet.has(m.id));
            const def = UPGRADE_MAP.get(m.id);
            const titleAttr = isApex && def?.apexName
              ? ` title="${escapeHtml(`满阶觉醒: ${def.apexName} · ${def.apexDesc ?? ''}`)}"`
              : '';
            return `<span class="mod-chip ${m.rarity}${isApex ? ' is-apex' : ''}"${titleAttr}>${
              isApex ? renderIcon('star', 10, 'apex-star-ico') : renderIcon(m.icon, 11)
            }<span>${escapeHtml(m.name)}</span><span class="mod-cnt">×${m.count}</span></span>`;
          })
          .join('');
      }
    }

    // Right MFD Telemetry
    const activeRun =
      snap.mode === 'playing' || snap.mode === 'paused' || snap.mode === 'airdrop';
    this.els.meritTop.textContent = `MERIT ${this.save.merit + (activeRun ? snap.meritRun : 0)}`;
    this.els.theaterCode.textContent = snap.dailyCode || snap.theaterCode || 'OP-01 OCEAN SHIELD';
    this.els.modeDiffPill.textContent = `${MODE_META[snap.gameMode].short} · ${DIFF_META[snap.difficulty].short}`;
    this.els.theaterName.textContent = snap.endlessMode
      ? `无尽 · ${snap.theaterName}`
      : snap.theaterName;
    this.els.theaterAlt.textContent = snap.theaterAltitude;
    this.els.waveLabel.textContent = `W${snap.waveInTheater}/5 (#${snap.globalWave})`;
    this.els.waveFill.style.width = `${Math.round(snap.waveProgress * 100)}%`;
    this.els.timeVal.textContent = formatDuration(snap.durationSec);

    // Active Corridor micro-tag in Right MFD Theater header during combat
    const corridorKind: CorridorNodeKind =
      snap.corridorKind && CORRIDOR_SPECS[snap.corridorKind] ? snap.corridorKind : 'standard';
    const corridorKey = `${activeRun ? 1 : 0}:${corridorKind}`;
    if (corridorKey !== this.lastCorridorKey) {
      this.lastCorridorKey = corridorKey;
      if (activeRun) {
        const cSpec = CORRIDOR_SPECS[corridorKind];
        this.els.corridorTag.textContent = CORRIDOR_SHORT_LABELS[corridorKind];
        this.els.corridorTag.className = `corridor-micro-tag risk-${cSpec.risk}`;
        this.els.corridorTag.title = `${cSpec.name} · ${cSpec.summary}`;
      } else {
        this.els.corridorTag.className = 'corridor-micro-tag hidden';
      }
    }

    // Tactical Score & Live Style Rank MFD Meter
    this.els.scoreVal.textContent = snap.score.toLocaleString();
    this.els.comboVal.textContent = `${snap.combo} HIT`;
    this.els.comboVal.className = `combo-pill${snap.combo >= 50 ? ' ace' : snap.combo >= 20 ? ' hot' : ''}`;

    const styleRank: StyleRank =
      snap.styleRank && STYLE_RANK_CONFIG[snap.styleRank] ? snap.styleRank : 'D';
    const styleCfg = STYLE_RANK_CONFIG[styleRank];
    const styleMult =
      typeof snap.styleMult === 'number' && Number.isFinite(snap.styleMult)
        ? snap.styleMult
        : styleCfg.scoreMult;
    const styleProg =
      typeof snap.styleProgress === 'number' && Number.isFinite(snap.styleProgress)
        ? Math.max(0, Math.min(1, snap.styleProgress))
        : 0;
    if (this.lastStyleRank !== styleRank) {
      this.lastStyleRank = styleRank;
      this.els.styleBox.style.setProperty('--style-color', styleCfg.color);
      this.els.styleRank.textContent = styleRank;
      this.els.styleLabel.textContent = styleCfg.label;
      this.els.styleFill.style.background = styleCfg.color;
    }
    this.els.styleMult.textContent = `×${styleMult.toFixed(2)}`;
    this.els.styleFill.style.width = `${Math.round(styleProg * 100)}%`;

    this.els.killsVal.textContent = `${snap.kills}`;
    this.els.grazeVal.textContent = `${snap.grazeCount}`;
    this.els.meritRunVal.textContent = `+${snap.meritRun}`;

    // AWACS VHF Radio Feed (diff-gated)
    const awacsKey = snap.awacsFeed.map((m) => m.id).join(',');
    if (awacsKey !== this.lastAwacsKey) {
      this.lastAwacsKey = awacsKey;
      const latestMsg = snap.awacsFeed[0];
      this.els.awacsChannel.textContent = latestMsg?.channel || 'CH-07';
      this.els.vhfBars.classList.toggle('tx', Boolean(latestMsg) && snap.mode === 'playing');
      this.els.awacsFeed.innerHTML = snap.awacsFeed
        .map(
          (m) => `
          <div class="awacs-msg ${m.level}">
            <div class="awacs-meta">
              <span>[${escapeHtml(m.timeText)}] ${escapeHtml(m.sender)}</span>
              <span class="awacs-ch">${escapeHtml(m.channel || 'CH-07')}</span>
            </div>
            <div>${renderRichCopy(m.text)}</div>
          </div>`,
        )
        .join('');
    }

    // Boss Multi-Part HUD Banner
    if (snap.bossActive && snap.mode === 'playing') {
      this.els.bossBanner.classList.remove('hidden');
      this.els.bossName.textContent = snap.bossName;
      this.els.bossCode.textContent = snap.bossCodename;
      this.els.bossPhase.textContent = `PHASE ${Math.max(1, snap.bossPhase)}`;
      this.els.bossHpFill.style.width = `${Math.round(snap.bossHpRatio * 100)}%`;

      const partsKey = snap.bossParts
        .map((p) => `${p.id}:${p.destroyed ? 'X' : Math.round(p.hpRatio * 100)}`)
        .join('|');
      if (partsKey !== this.lastBossPartsKey) {
        this.lastBossPartsKey = partsKey;
        this.els.bossPartsRow.innerHTML = snap.bossParts
          .map(
            (p) =>
              `<span class="boss-part-pill ${p.destroyed ? 'broken' : ''} ${p.isCore ? 'core' : ''}">${escapeHtml(p.name)} ${
                p.destroyed ? '已摧毁' : `${Math.round(p.hpRatio * 100)}%`
              }</span>`,
          )
          .join('');
      }
    } else {
      this.els.bossBanner.classList.add('hidden');
    }

    // HVT Timed Bounty Strip (below Boss Banner or top of stage)
    if (snap.hvtActive && snap.mode === 'playing') {
      this.els.hvtBanner.classList.remove('hidden');
      this.els.hvtBanner.classList.toggle('below-boss', snap.bossActive);
      this.els.hvtName.textContent = snap.hvtName || '敌方王牌目标';
      const tLeft = Math.max(0, snap.hvtTimeLeft ?? 0);
      this.els.hvtTime.textContent = `${tLeft.toFixed(1)}s`;
      this.els.hvtTime.classList.toggle('urgent', tLeft <= 4.0);
      this.els.hvtHpFill.style.width = `${Math.max(0, Math.min(100, Math.round((snap.hvtHpRatio ?? 0) * 100)))}%`;
    } else {
      this.els.hvtBanner.classList.add('hidden');
    }

    // Decouple Title vs Combat Sidebars & Top Stage Controls
    this.els.hudShell.classList.toggle('in-combat', activeRun);
    this.els.navHangar.disabled = activeRun;
    this.els.navMedals.disabled = activeRun;
    this.els.navCodex.disabled = activeRun;
    this.els.navLogs.disabled = activeRun;
    this.els.navSave.disabled = activeRun;
    // Settings is allowed on title, paused, debrief — only blocked during active combat/airdrop
    const settingsDisabled = snap.mode === 'playing' || snap.mode === 'airdrop';
    this.els.navSettings.disabled = settingsDisabled;
    this.els.stageSettingsBtn.disabled = settingsDisabled;
    this.els.deskSettingsBtn.disabled = settingsDisabled;

    const showPauseBtn = snap.mode === 'playing' || snap.mode === 'paused';
    const pauseIconId: IconId = snap.mode === 'paused' ? 'play' : 'pause';
    this.els.pauseBtn.innerHTML = renderIcon(pauseIconId, 15);
    this.els.deskPauseBtn.innerHTML = renderIcon(pauseIconId, 13);
    for (const btn of [this.els.pauseBtn, this.els.deskPauseBtn]) {
      btn.classList.toggle('hidden', !showPauseBtn);
      btn.disabled = !showPauseBtn;
    }

    // Mobile Compact HUD & Touch Pad (strictly playing-only so zero bleed-through on Title/Airdrop/Pause/Debrief)
    this.els.mTopHud.classList.toggle('hidden', snap.mode !== 'playing');
    this.els.mShieldFill.style.width = `${shieldPct}%`;
    this.els.mHullFill.style.width = `${hullPct}%`;
    this.els.mHullFill.classList.toggle('low', hullPct < 30);
    this.els.mOdFill.style.width = `${odPct}%`;
    this.els.mScore.textContent = snap.score.toLocaleString();
    this.els.mWave.textContent = `T${snap.theaterIndex + 1} · W${snap.waveInTheater}/5`;

    this.els.mActionPad.classList.toggle('hidden', snap.mode !== 'playing');
    const showMobileOd = snap.mode === 'playing' && (odReady || snap.overdriveActive);
    this.els.mOdBtn.classList.toggle('hidden', !showMobileOd);
    this.els.mOdSub.textContent = snap.overdriveActive ? 'ACTIVE' : 'READY';
    this.els.mSalvoSub.textContent = `${snap.locksCount}/${snap.maxLocks}`;
    this.els.mSalvoBtn.classList.toggle('ready-glow', snap.locksCount > 0 && snap.salvoCooldown <= 0);
    this.els.mFlareSub.textContent =
      snap.flareCooldown <= 0 ? 'READY' : `${snap.flareCooldown.toFixed(1)}s`;

    // Stage Overlay Mode Transitions (only rebuild pause DOM when entering pause!)
    if (snap.mode === 'playing') {
      this.confirmAbortPending = false;
      this.els.stageOverlay.classList.add('hidden');
      this.els.stageOverlay.classList.remove('is-title');
    } else if (snap.mode === 'paused' && prevMode !== 'paused') {
      this.renderPauseOverlay();
    }
    this.lastRenderedMode = snap.mode;
  }

  // =========================================================================
  // Title Screen / Hangar Briefing Deck
  // =========================================================================

  private renderTitleOverlay(): void {
    this.lastRenderedMode = 'title';
    this.els.stageOverlay.classList.remove('hidden');
    this.els.stageOverlay.classList.add('is-title');
    this.els.hudShell.classList.remove('in-combat');
    this.els.mTopHud.classList.add('hidden');
    this.els.pauseBtn.classList.add('hidden');
    this.els.deskPauseBtn.classList.add('hidden');

    const jetId = this.previewJetId;
    const jet = JET_SPECS[jetId];
    const jetUnlocked = this.save.unlockedJets.includes(jetId);
    const activeLivery = this.getSelectedLivery(jetId);
    const activeSpId = this.getSelectedSpWeapon();
    const activeSpSpec = SP_WEAPONS[activeSpId];
    const previewUrl = assetManager.getJetPreviewDataUrl(jetId, activeLivery);
    const pilotRankPillHtml = this.renderPilotRankPill(this.save.pilotXp, true);
    const jetMasteryHtml = this.renderJetMasteryStrip(jetId, true);

    const spPillsHtml = SP_WEAPON_ORDER.map((spId) => {
      const spec = SP_WEAPONS[spId];
      const unlocked = this.isSpWeaponUnlocked(spId);
      const isCur = activeSpId === spId;
      const tip = unlocked
        ? `${spec.code} ${spec.name} · ${spec.role}\n${spec.summary}`
        : `${spec.code} ${spec.name}（需 ${spec.unlockCost} 功勋解锁）· ${spec.role}\n${spec.summary}`;
      return `
        <button
          type="button"
          class="sp-pill ${isCur ? 'active' : ''} ${unlocked ? '' : 'locked'}"
          data-title-sp="${spId}"
          title="${escapeHtml(tip)}"
        >
          <span class="sp-pill-code">${spec.code}</span>
          ${unlocked ? '' : `<span class="sp-pill-cost">${renderIcon('lock', 8)}${spec.unlockCost}</span>`}
        </button>
      `;
    }).join('');

    const modeTabsHtml = (['campaign', 'endless', 'boss_rush', 'daily'] as GameModeType[])
      .map((mode) => {
        const meta = MODE_META[mode];
        const active = this.save.gameMode === mode;
        return `
          <button type="button" class="mode-tab ${active ? 'active' : ''}" data-mode="${mode}">
            ${renderIcon(meta.icon, 12)}
            <span>${meta.label}</span>
          </button>
        `;
      })
      .join('');

    let dailyBannerHtml = '';
    const daily = getTodayDailyBriefing();
    if (this.save.gameMode === 'daily') {
      const clearedToday = this.save.dailyClearedDates.includes(daily.dateKey);
      const modsHtml = daily.modifiers
        .map(
          (m) =>
            `<span class="daily-mod-pill ${m.kind}" title="${escapeHtml(m.description)}">${escapeHtml(m.name)}</span>`,
        )
        .join('');
      dailyBannerHtml = `
        <div class="daily-brief-bar">
          <div class="daily-brief-top">
            <span class="daily-op-code">${renderIcon('calendar', 11)} ${escapeHtml(daily.operationCode)} · +${daily.bonusMerit} 功勋</span>
            <span class="daily-status-tag ${clearedToday ? 'cleared' : ''}">${clearedToday ? '今日已通关' : '待命出击'}</span>
          </div>
          <div class="daily-mods-row">${modsHtml}</div>
        </div>
      `;
    }

    const diffPillsHtml = (['standard', 'ace', 'realistic'] as DifficultyId[])
      .map((diff) => {
        const meta = DIFF_META[diff];
        const active = this.save.difficulty === diff;
        return `<button type="button" class="diff-pill ${active ? 'active' : ''}" data-diff="${diff}">${meta.label}</button>`;
      })
      .join('');

    const fleetHtml = JET_ORDER.map((id) => {
      const item = JET_SPECS[id];
      const unlocked = this.save.unlockedJets.includes(id);
      const selected = jetId === id;
      const liv = this.getSelectedLivery(id);
      const thumb = assetManager.getJetPreviewDataUrl(id, liv);
      return `
        <button type="button" class="fleet-tile ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-jet="${id}">
          ${
            unlocked
              ? ''
              : `<span class="fleet-lock-badge">${renderIcon('lock', 9)}${item.unlockCost}</span>`
          }
          <span class="fleet-tile-thumb">
            <img class="fleet-tile-img" src="${thumb}" alt="${escapeHtml(item.name)}" />
          </span>
          <span class="fleet-tile-code">${item.code}</span>
          <span class="fleet-tile-name">${escapeHtml(item.name)}</span>
        </button>
      `;
    }).join('');

    const liveryPillsHtml = LIVERY_ORDER.map((liv) => {
      const spec = LIVERIES[liv];
      const unlocked = this.isLiveryUnlocked(jetId, liv);
      const isCur = activeLivery === liv && jetUnlocked;
      const swatchColor =
        liv === 'standard' ? '#6d8398' : liv === 'arctic' ? '#cde5f5' : '#d64538';
      return `
        <button
          type="button"
          class="livery-pill ${isCur ? 'active' : ''} ${unlocked ? '' : 'locked'}"
          data-title-livery="${liv}"
          title="${escapeHtml(spec.unlockHint)}"
        >
          <span class="livery-swatch" style="background:${swatchColor};"></span>
          <span>${LIVERY_SHORT_NAMES[liv]}</span>
          ${unlocked ? '' : `${renderIcon('lock', 9)}<span>${spec.unlockCost}</span>`}
        </button>
      `;
    }).join('');

    const theaterBriefHtml = (() => {
      const firstTheater = THEATERS[0];
      if (this.save.gameMode === 'endless') {
        return `
          <div class="theater-brief-strip">
            <div class="theater-brief-head">
              <span>ENDLESS // 六大战区循环升阶</span>
              <span class="theater-brief-meta">无限波次 · 实时气象</span>
            </div>
            <div class="theater-brief-desc">六大高空战区与动态气象轮换递增，持续叠加无限军工超频与双模块协同冲击极限战绩。</div>
          </div>
        `;
      }
      if (this.save.gameMode === 'boss_rush') {
        return `
          <div class="theater-brief-strip">
            <div class="theater-brief-head">
              <span>BOSS RUSH // 六大敌军旗舰连战</span>
              <span class="theater-brief-meta">战前 4 组整备 · 6 旗舰</span>
            </div>
            <div class="theater-brief-desc">起飞前连续挂载 4 组初始战术模块，逐一正面迎击海神、赤狐双煞、白鲸、蝎尾狮、夜枭与苍穹霸主。</div>
          </div>
        `;
      }
      if (this.save.gameMode === 'daily') {
        const routeNames = daily.theaterOrder
          .map((tid) => THEATERS.find((t) => t.id === tid)?.name ?? tid)
          .join(' → ');
        return `
          <div class="theater-brief-strip">
            <div class="theater-brief-head">
              <span>DAILY ROUTE // 今日三战区作战序列</span>
              <span class="theater-brief-meta">${escapeHtml(daily.dateKey)}</span>
            </div>
            <div class="theater-brief-desc">航线：${escapeHtml(routeNames)}。完成今日全部战区额外颁发 +${daily.bonusMerit} 战备功勋。</div>
          </div>
        `;
      }
      return `
        <div class="theater-brief-strip">
          <div class="theater-brief-head">
            <span>OP-01 ${escapeHtml(firstTheater.name)} · 6 大战区 30 波</span>
            <span class="theater-brief-meta">实时气象 · 6 旗舰</span>
          </div>
          <div class="theater-brief-desc">${escapeHtml(firstTheater.briefing)}</div>
        </div>
      `;
    })();

    const ctaHtml = jetUnlocked
      ? `
        <button type="button" class="btn btn-sortie-main" id="btn-sortie">
          ${renderIcon('play', 14)}
          <span>启动出击任务 · ${jet.code} ${escapeHtml(jet.name)}</span>
        </button>
      `
      : `
        <button type="button" class="btn btn-sortie-main unlock-mode" id="btn-unlock-preview-jet">
          ${renderIcon('lock', 14)}
          <span>解锁并列装 ${jet.code}（消耗 ${jet.unlockCost} 功勋 · 当前 ${this.save.merit}）</span>
        </button>
      `;

    this.els.stageOverlay.innerHTML = `
      <div class="title-deck">
        <div class="title-top-block">
          <div class="title-brand">
            <div class="title-brand-text">
              <div class="title-kicker-row">
                <span class="title-kicker">SKY-TAC // 联合防空拦截指挥部</span>
                ${pilotRankPillHtml}
              </div>
              <h1>苍穹截击 · SKYFANG ACE</h1>
            </div>
          </div>

          <div class="title-controls-row">
            <div class="mode-tabs">${modeTabsHtml}</div>
            <div class="diff-row">
              <div class="diff-pills">${diffPillsHtml}</div>
            </div>
          </div>
          ${dailyBannerHtml}
        </div>

        <div class="title-main-split">
          <div class="fleet-grid">${fleetHtml}</div>

          <div class="dossier-card reticle-frame">
            <div class="dossier-head">
              <div class="dossier-thumb">
                <img src="${previewUrl}" alt="${escapeHtml(jet.name)}" />
              </div>
              <div class="dossier-id">
                <div class="dossier-callsign-row">
                  <span class="dossier-callsign">${escapeHtml(jet.callsign)} · ${escapeHtml(jet.squadron)}</span>
                </div>
                <div class="dossier-title">${jet.code} ${escapeHtml(jet.name)}</div>
                <div class="dossier-role">${escapeHtml(jet.role)}</div>
                ${jetMasteryHtml}
                <div class="livery-row">${liveryPillsHtml}</div>
              </div>
            </div>

            <div class="dossier-stats">
              <div class="stat-mini">
                <span class="stat-mini-lbl">机动</span>
                <div class="stat-mini-track"><div class="stat-mini-fill" style="width:${jet.stats.mobility}%"></div></div>
                <span class="stat-mini-val">${jet.stats.mobility}</span>
              </div>
              <div class="stat-mini">
                <span class="stat-mini-lbl">火力</span>
                <div class="stat-mini-track"><div class="stat-mini-fill amber" style="width:${jet.stats.firepower}%"></div></div>
                <span class="stat-mini-val">${jet.stats.firepower}</span>
              </div>
              <div class="stat-mini">
                <span class="stat-mini-lbl">锁定</span>
                <div class="stat-mini-track"><div class="stat-mini-fill ice" style="width:${jet.stats.radar}%"></div></div>
                <span class="stat-mini-val">${jet.stats.radar}</span>
              </div>
              <div class="stat-mini">
                <span class="stat-mini-lbl">防护</span>
                <div class="stat-mini-track"><div class="stat-mini-fill" style="width:${jet.stats.survival}%"></div></div>
                <span class="stat-mini-val">${jet.stats.survival}</span>
              </div>
            </div>

            <div class="sp-hardpoint-strip">
              <div class="sp-strip-head">
                <span class="sp-strip-k">${renderIcon(activeSpSpec.icon, 11)} SP HARDPOINT · ${activeSpSpec.code} ${escapeHtml(activeSpSpec.shortName)}</span>
                <span class="sp-strip-role">${escapeHtml(activeSpSpec.role)}</span>
              </div>
              <div class="sp-pill-grid">${spPillsHtml}</div>
            </div>

            <div class="overdrive-dossier-box">
              <div class="od-box-head">
                ${renderIcon('bolt', 12)}
                <span class="od-box-tag">专属超载技</span>
                <span>${escapeHtml(jet.overdriveName)}</span>
              </div>
              <div class="od-box-desc">${escapeHtml(jet.overdriveDesc)}</div>
            </div>
          </div>

          ${theaterBriefHtml}
        </div>

        <div class="title-cta-block">
          ${ctaHtml}
          <div class="mobile-nav-grid">
            <button type="button" class="btn" data-mnav="hangar">${renderIcon('hangar', 12)}<span>机库</span></button>
            <button type="button" class="btn" data-mnav="medals">${renderIcon('medal', 12)}<span>勋章</span></button>
            <button type="button" class="btn" data-mnav="codex">${renderIcon('codex', 12)}<span>图鉴</span></button>
            <button type="button" class="btn" data-mnav="logs">${renderIcon('logs', 12)}<span>日志</span></button>
            <button type="button" class="btn" data-mnav="settings">${renderIcon('settings', 12)}<span>设置</span></button>
            <button type="button" class="btn" data-mnav="save">${renderIcon('save', 12)}<span>存档</span></button>
          </div>
          <div class="title-meta-row">
            <span>最高战绩 ${this.save.bestScore.toLocaleString()} · W${this.save.bestWave} · 功勋 ${this.save.merit}</span>
            <button type="button" class="salvo-meta-btn ${this.save.autoSalvo ? 'auto' : ''}" id="btn-title-salvo" title="切换导弹齐射火控模式 (快捷键 M)">
              ${renderIcon('missile', 11)}<span>齐射: ${this.save.autoSalvo ? '自动齐射' : '手动齐射'}</span>
            </button>
          </div>
        </div>
      </div>
    `;

    // Bind mode tabs
    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.playUiClick();
        this.save.gameMode = btn.dataset.mode as GameModeType;
        persistSave(this.save);
        this.engine.syncSave(this.save);
        this.syncSidebarSummary();
        this.renderTitleOverlay();
      });
    });

    // Bind difficulty pills
    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.playUiClick();
        this.save.difficulty = btn.dataset.diff as DifficultyId;
        persistSave(this.save);
        this.engine.syncSave(this.save);
        this.syncSidebarSummary();
        this.renderTitleOverlay();
      });
    });

    // Bind fleet tiles
    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-jet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.playUiClick();
        const id = btn.dataset.jet as JetId;
        this.previewJetId = id;
        if (this.save.unlockedJets.includes(id)) {
          this.save.selectedJet = id;
          persistSave(this.save);
          this.engine.syncSave(this.save);
        }
        this.syncJetBlueprintPreview();
        this.renderTitleOverlay();
      });
    });

    // Bind livery switcher pills
    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-title-livery]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const liv = btn.dataset.titleLivery as LiveryId;
        if (this.handleLiverySelect(jetId, liv)) {
          this.renderTitleOverlay();
        }
      });
    });

    // Bind SP Hardpoint pills
    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-title-sp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spId = btn.dataset.titleSp as SpWeaponId;
        if (this.handleSpWeaponSelect(spId)) {
          this.renderTitleOverlay();
        }
      });
    });

    // Bind primary Sortie CTA or Unlock CTA
    this.els.stageOverlay.querySelector('#btn-sortie')?.addEventListener('click', () => {
      audio.unlock();
      audio.playUiClick();
      this.startSortieNow();
    });

    this.els.stageOverlay.querySelector('#btn-unlock-preview-jet')?.addEventListener('click', () => {
      if (this.unlockJetIfAffordable(jetId)) {
        this.renderTitleOverlay();
      }
    });

    // Bind Salvo mini toggle
    this.els.stageOverlay.querySelector('#btn-title-salvo')?.addEventListener('click', () => {
      this.toggleAutoSalvo();
      this.renderTitleOverlay();
    });

    // Bind Mobile nav buttons
    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-mnav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.openModal(btn.dataset.mnav as ModalKind);
      });
    });
  }

  private startSortieNow(): void {
    this.clearToast();
    const jetId = this.save.selectedJet;
    const livery = this.getSelectedLivery(jetId);
    const spWeaponId = this.getSelectedSpWeapon();
    this.previewJetId = jetId;
    this.lastModulesKey = '';
    this.lastSynergyKey = '';
    this.lastBossPartsKey = '';
    this.lastStyleRank = null;
    this.lastCorridorKey = '';
    this.engine.startNewSortie(jetId, this.save, {
      gameMode: this.save.gameMode,
      difficulty: this.save.difficulty,
      livery,
      spWeaponId,
    });
  }

  // =========================================================================
  // Rich Tactical Airdrop Selection Overlay
  // =========================================================================

  private findCompletableSynergy(
    upgradeId: string,
    ownedSet: ReadonlySet<string>,
    activeSynergies: readonly string[],
  ): SynergyDef | null {
    for (const syn of SYNERGIES) {
      if (activeSynergies.includes(syn.id)) continue;
      if (syn.requires[0] === upgradeId && ownedSet.has(syn.requires[1])) {
        return syn;
      }
      if (syn.requires[1] === upgradeId && ownedSet.has(syn.requires[0])) {
        return syn;
      }
    }
    return null;
  }

  private findSynergyHint(
    upgradeId: string,
    activeSynergies: readonly string[],
  ): { partnerName: string; synergyName: string; summary: string } | null {
    for (const syn of SYNERGIES) {
      if (activeSynergies.includes(syn.id)) continue;
      if (syn.requires[0] === upgradeId || syn.requires[1] === upgradeId) {
        const partnerId = syn.requires[0] === upgradeId ? syn.requires[1] : syn.requires[0];
        const partner = UPGRADE_MAP.get(partnerId);
        return {
          partnerName: partner?.name ?? partnerId,
          synergyName: syn.name,
          summary: syn.summary,
        };
      }
    }
    return null;
  }

  private renderAirdropOverlay(payload: AirdropPromptPayload): void {
    this.clearToast();
    this.lastRenderedMode = 'airdrop';
    this.els.stageOverlay.classList.remove('hidden', 'is-title');
    this.els.mTopHud.classList.add('hidden');

    const ownedSet = new Set<string>(payload.ownedIds);
    const ownedCounts = payload.ownedCounts ?? {};
    const packStep = Math.max(1, Math.min(4, 5 - (payload.packRemaining ?? 1)));
    const kickerText = payload.isBossRushPack
      ? `BOSS RUSH 初始挂载 ${packStep}/4`
      : payload.isBlackMarket
        ? 'BLACK MARKET // 走私黑市军火商空投'
        : 'TACTICAL AIRDROP // 战术空投整备';
    const headingText = payload.isBossRushPack
      ? '配置 BOSS 攻坚初始武装模块'
      : payload.isBlackMarket
        ? '接收黑市违禁改装或战术组件'
        : '选择 1 项战机战术空投改装';

    const gridColsClass = payload.choices.length >= 5 ? 'cols-2' : 'cols-1';

    const cardsHtml = payload.choices
      .map((u, idx) => {
        const curStack = ownedCounts[u.id] ?? 0;
        const willAwakenApex = Boolean(u.apexName && u.maxStacks > 0 && curStack === u.maxStacks - 1);
        const stackTagHtml =
          u.maxStacks > 0 && curStack > 0
            ? `<span class="stack-progress-tag${willAwakenApex ? ' apex-next' : ''}">LV.${curStack}→${curStack + 1}</span>`
            : '';

        const synMatch = this.findCompletableSynergy(u.id, ownedSet, payload.activeSynergies);
        const synHint = !synMatch ? this.findSynergyHint(u.id, payload.activeSynergies) : null;
        const rarityText = RARITY_LABELS[u.rarity];
        const apexCalloutHtml = willAwakenApex
          ? `
            <div class="apex-callout">
              <div class="apex-callout-head">${renderIcon('star', 11)}<span>满阶觉醒: ${escapeHtml(u.apexName!)}</span></div>
              ${u.apexDesc ? `<div class="apex-callout-desc">${renderRichCopy(u.apexDesc)}</div>` : ''}
            </div>
          `
          : '';
        const synCalloutHtml = synMatch
          ? `<div class="synergy-callout">${renderIcon('synergy', 12)}<span>可立即激活协同: ${escapeHtml(synMatch.name)}</span></div>`
          : synHint
            ? `<div class="synergy-hint-tag" title="${escapeHtml(`${synHint.synergyName}: ${synHint.summary}`)}">${renderIcon('synergy', 11)}<span>协同配方: + ${escapeHtml(synHint.partnerName)}</span></div>`
            : '';
        return `
          <button
            type="button"
            class="airdrop-card ${u.rarity} ${synMatch ? 'has-synergy' : ''} ${willAwakenApex ? 'has-apex' : ''}"
            data-pick="${idx}"
          >
            <div class="airdrop-top-row">
              <div class="airdrop-hotkey">${idx + 1}</div>
              <div class="airdrop-icon-badge ${u.rarity}">${renderIcon(u.icon, 18)}</div>
              <div class="airdrop-title-wrap">
                <div class="airdrop-title-line">
                  <h4><span>${escapeHtml(u.name)}</span>${stackTagHtml}</h4>
                  <span class="rarity-stamp ${u.rarity}">${rarityText}</span>
                </div>
              </div>
            </div>
            ${apexCalloutHtml}
            ${synCalloutHtml}
            <div class="airdrop-body">
              ${renderEffectList(u.effects, true)}
            </div>
          </button>
        `;
      })
      .join('');

    const shopOffers = payload.shopOffers ?? [];
    const fieldShopHtml =
      !payload.isBossRushPack && shopOffers.length > 0
        ? `
          <div class="field-shop-strip${payload.isBlackMarket ? ' black-market' : ''}">
            <div class="intermission-strip-head">
              <span class="intermission-strip-title">
                ${renderIcon('shop', 11)}
                <span>战地功勋采购</span>
                ${payload.isBlackMarket ? '<span class="tac-tag tag-red">黑市折扣</span>' : ''}
              </span>
              <span class="field-shop-merit">本局功勋 <strong class="num-hl">${payload.runMerit}</strong></span>
            </div>
            <div class="field-shop-grid">
              ${shopOffers
                .map((offer) => {
                  const disabled = offer.purchased || payload.runMerit < offer.cost;
                  return `
                    <button
                      type="button"
                      class="field-shop-btn${offer.purchased ? ' purchased' : ''}"
                      data-shop-offer="${offer.id}"
                      title="${escapeHtml(offer.desc)}"
                      ${disabled ? 'disabled' : ''}
                    >
                      <span class="shop-btn-top">
                        ${renderIcon(offer.icon, 12)}
                        <span class="shop-btn-name">${escapeHtml(offer.name)}</span>
                      </span>
                      <span class="shop-btn-cost">${offer.purchased ? '已购' : `${offer.cost} 功勋`}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        : '';

    const corridorChoices = payload.corridorChoices ?? [];
    const activeCorridorId: CorridorNodeKind | undefined =
      payload.selectedCorridorId ?? corridorChoices[0]?.id;
    const corridorSelectorHtml =
      !payload.isBossRushPack && corridorChoices.length > 0
        ? `
          <div class="corridor-strip">
            <div class="intermission-strip-head">
              <span class="intermission-strip-title">${renderIcon('route', 11)}<span>选择下一航段战术路线</span></span>
              <span class="corridor-hint">选定路线后点击上方模块升空</span>
            </div>
            <div class="corridor-grid${corridorChoices.length === 1 ? ' single' : ''}">
              ${corridorChoices
                .map((c) => {
                  const isSel = activeCorridorId === c.id;
                  const riskMeta = CORRIDOR_RISK_META[c.risk];
                  const tooltip = `${c.name} (${c.code})\n${c.summary}\n收益：${c.rewards.join('；')}\n威胁：${c.hazards.join('；')}`;
                  return `
                    <button
                      type="button"
                      class="corridor-card risk-${c.risk}${isSel ? ' selected' : ''}"
                      data-corridor="${c.id}"
                      title="${escapeHtml(tooltip)}"
                    >
                      <div class="corridor-card-head">
                        <span class="corridor-card-name">${renderIcon(c.icon, 12)}<span>${escapeHtml(c.name)}</span></span>
                        <span class="corridor-card-tags">
                          <span class="tac-tag ${riskMeta.tag}">${riskMeta.label}</span>
                          ${isSel ? '<span class="corridor-sel-dot">已选</span>' : ''}
                        </span>
                      </div>
                      <div class="corridor-bullets">
                        <span class="corridor-reward">+ ${escapeHtml(c.rewards[0] ?? c.tag)}</span>
                        <span class="corridor-hazard">! ${escapeHtml(c.hazards[0] ?? '')}</span>
                      </div>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        : '';

    const fallbackHtml = payload.isBossRushPack
      ? ''
      : `
        <button type="button" class="btn btn-amber" id="btn-airdrop-fallback">
          ${renderIcon('repair', 13)}
          <span>紧急战地整备：+35%装甲 · 满护盾 · +15%超载</span>
        </button>
      `;

    this.els.stageOverlay.innerHTML = `
      <div class="airdrop-shell">
        <div class="airdrop-wrap${payload.isBlackMarket ? ' is-blackmarket' : ''}">
          <div class="airdrop-header">
            <div class="title-kicker${payload.isBlackMarket ? ' bm-kicker' : ''}">${escapeHtml(kickerText)}</div>
            <h2>${headingText}</h2>
            <p>${escapeHtml(payload.waveLabel)} · 点击卡片或按数字键 <strong class="num-hl">1 ~ ${payload.choices.length}</strong> 快速挂载。</p>
          </div>

          <div class="airdrop-grid ${gridColsClass}">${cardsHtml}</div>
          ${fieldShopHtml}
          ${corridorSelectorHtml}

          <div class="airdrop-footer">
            <button type="button" class="btn btn-primary" id="btn-airdrop-reroll" ${
              payload.rerollsLeft <= 0 ? 'disabled' : ''
            }>
              ${renderIcon('reroll', 13)}
              <span>战术重掷（剩余 ${payload.rerollsLeft}）</span>
              <kbd>R</kbd>
            </button>
            ${fallbackHtml}
          </div>
        </div>
      </div>
    `;

    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.playUiClick();
        this.engine.pickAirdropUpgrade(Number(btn.dataset.pick));
      });
    });

    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-shop-offer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.playUiClick();
        const offerId = btn.dataset.shopOffer as FieldShopOffer['id'];
        this.engine.buyFieldShopOffer(offerId);
      });
    });

    this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-corridor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.playUiClick();
        const kind = btn.dataset.corridor as CorridorNodeKind;
        this.engine.selectNextCorridor(kind);
        this.els.stageOverlay.querySelectorAll<HTMLButtonElement>('[data-corridor]').forEach((el) => {
          const matched = el.dataset.corridor === kind;
          el.classList.toggle('selected', matched);
          const tagsWrap = el.querySelector('.corridor-card-tags');
          const existingDot = tagsWrap?.querySelector('.corridor-sel-dot');
          if (matched && tagsWrap && !existingDot) {
            const dot = document.createElement('span');
            dot.className = 'corridor-sel-dot';
            dot.textContent = '已选';
            tagsWrap.appendChild(dot);
          } else if (!matched && existingDot) {
            existingDot.remove();
          }
        });
      });
    });

    this.els.stageOverlay.querySelector('#btn-airdrop-reroll')?.addEventListener('click', () => {
      audio.unlock();
      audio.playUiClick();
      this.engine.rerollAirdrop();
    });

    this.els.stageOverlay.querySelector('#btn-airdrop-fallback')?.addEventListener('click', () => {
      audio.unlock();
      audio.playUiClick();
      this.engine.pickFieldRepairFallback();
    });
  }

  // =========================================================================
  // Pause Menu Overlay
  // =========================================================================

  private renderPauseOverlay(): void {
    this.els.stageOverlay.classList.remove('hidden', 'is-title');
    this.els.mTopHud.classList.add('hidden');
    const snap = this.latestHud;
    const pendingMerit = snap?.meritRun ?? 0;
    const modeLabel = snap ? MODE_META[snap.gameMode].label : MODE_META[this.save.gameMode].label;
    const diffLabel = snap ? DIFF_META[snap.difficulty].short : DIFF_META[this.save.difficulty].short;

    const abortConfirmHtml = this.confirmAbortPending
      ? `
        <div class="pause-confirm-box">
          <div class="pause-confirm-title">${renderIcon('warning', 13)} 确认终止本次出击并返航基地？</div>
          <p class="pause-confirm-desc">
            返航将立即结算本局已获功勋（<strong class="num-hl">+${pendingMerit} 功勋</strong>）并写入敌情图鉴击落记录，当前波次与局内挂载进度不会保留。
          </p>
          <div class="pause-confirm-actions">
            <button type="button" class="btn btn-danger" id="btn-abort-confirm">确认返航结算</button>
            <button type="button" class="btn" id="btn-abort-cancel">取消</button>
          </div>
        </div>
      `
      : '';

    this.els.stageOverlay.innerHTML = `
      <div class="pause-panel reticle-frame">
        <div class="pause-head">
          <div class="title-kicker">TACTICAL PAUSE // 作战暂停</div>
          <h2>空中待机整备</h2>
          <div class="pause-sub">
            ${escapeHtml(modeLabel)} · ${diffLabel} · ${escapeHtml(snap?.theaterName ?? '')} W${snap?.waveInTheater ?? 1}/5
          </div>
        </div>

        <div class="pause-actions-grid">
          <button type="button" class="btn btn-primary btn-wide" id="btn-resume">
            ${renderIcon('play', 14)}<span>继续作战</span>
          </button>
          <button type="button" class="btn" id="btn-pause-settings">
            ${renderIcon('settings', 13)}<span>战术设置</span>
          </button>
          <button type="button" class="btn" id="btn-pause-salvo">
            ${renderIcon('missile', 13)}<span>火控:${this.save.autoSalvo ? '自动齐射' : '手动齐射'}</span>
          </button>
          <button type="button" class="btn" id="btn-pause-mute">
            ${renderIcon(this.save.muted ? 'sound_off' : 'sound_on', 13)}<span>音频:${this.save.muted ? '静音' : '开启'}</span>
          </button>
          ${
            isFullscreenSupported()
              ? `<button type="button" class="btn" id="btn-pause-fullscreen">${getFullscreenIconSvg(
                  isFullscreenActive(),
                )}<span>${isFullscreenActive() ? '退出全屏' : '全屏显示'}</span></button>`
              : ''
          }
          ${
            this.confirmAbortPending
              ? ''
              : `<button type="button" class="btn btn-danger btn-wide" id="btn-abort">${renderIcon('warning', 13)}<span>终止出击并返航结算</span></button>`
          }
        </div>
        ${abortConfirmHtml}
      </div>
    `;

    this.els.stageOverlay.querySelector('#btn-resume')?.addEventListener('click', () => {
      audio.unlock();
      audio.playUiClick();
      this.confirmAbortPending = false;
      this.engine.togglePause();
    });
    this.els.stageOverlay.querySelector('#btn-pause-settings')?.addEventListener('click', () => {
      this.openModal('settings');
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
      audio.unlock();
      audio.playUiClick();
      void toggleFullscreen();
    });
    this.els.stageOverlay.querySelector('#btn-abort')?.addEventListener('click', () => {
      audio.playUiClick();
      this.confirmAbortPending = true;
      this.renderPauseOverlay();
    });
    this.els.stageOverlay.querySelector('#btn-abort-cancel')?.addEventListener('click', () => {
      audio.playUiClick();
      this.confirmAbortPending = false;
      this.renderPauseOverlay();
    });
    this.els.stageOverlay.querySelector('#btn-abort-confirm')?.addEventListener('click', () => {
      audio.playUiClick();
      const summary = this.engine.getAbortSummary();
      this.save = commitAbortedSortie(this.save, summary);
      this.confirmAbortPending = false;
      this.engine.syncSave(this.save);
      this.engine.returnToTitle();
      audio.setMusicState('hangar');
      this.syncSidebarSummary();
      this.renderTitleOverlay();
      if (summary.meritEarned > 0) {
        this.showToast(`已返航基地，结算功勋 +${summary.meritEarned} 并更新敌情图鉴`);
      } else {
        this.showToast('已返航基地机库');
      }
    });
  }

  // =========================================================================
  // Run Debriefing Overlay
  // =========================================================================

  private handleRunFinished(payload: RunFinishPayload): void {
    this.save = recordFlightLog(this.save, payload.log, payload.extras);
    this.engine.syncSave(this.save);
    this.syncSidebarSummary();
    audio.setMusicState('hangar');
    this.renderDebriefOverlay(payload);
  }

  private renderDebriefOverlay(payload: RunFinishPayload): void {
    const {
      log,
      clearedCampaign,
      unlockedMedals,
      pilotXpEarned,
      jetMasteryXpEarned,
      masteryLeveledUp,
      rankLeveledUp,
    } = payload;
    this.lastRenderedMode = clearedCampaign ? 'campaign_clear' : 'gameover';
    this.els.stageOverlay.classList.remove('hidden', 'is-title');
    this.els.hudShell.classList.remove('in-combat');
    this.els.mTopHud.classList.add('hidden');
    this.els.pauseBtn.classList.add('hidden');
    this.els.deskPauseBtn.classList.add('hidden');

    const mode: GameModeType = log.gameMode ?? (log.endlessMode ? 'endless' : 'campaign');
    const diff: DifficultyId = log.difficulty ?? 'standard';
    const livery: LiveryId = log.livery ?? 'standard';
    const spWeaponId: SpWeaponId =
      log.spWeaponId && SP_WEAPONS[log.spWeaponId] ? log.spWeaponId : 'aam_std';
    const spSpec = SP_WEAPONS[spWeaponId];
    const peakStyle: StyleRank =
      log.maxStyleRank && STYLE_RANK_CONFIG[log.maxStyleRank] ? log.maxStyleRank : 'D';
    const peakStyleCfg = STYLE_RANK_CONFIG[peakStyle];
    const canContinueEndless = clearedCampaign && mode === 'campaign' && !log.endlessMode;

    const heading = clearedCampaign
      ? mode === 'boss_rush'
        ? 'BOSS 攻坚全歼告捷'
        : mode === 'daily'
          ? '每日联合作战达成'
          : '六大战区制空权夺取'
      : '出击任务黑匣结算';

    const sub = clearedCampaign
      ? canContinueEndless
        ? '六大战区全数肃清，可携当前满配构筑直入无尽王牌模式冲击极限波次。'
        : `作战目标圆满完成，总功勋与战绩档案已同步写入联队记录。`
      : `止步于「${log.theaterName}」第 ${log.wave} 波，战功已入库可用于机库永久改装。`;

    const medalBonus = unlockedMedals.reduce((sum, m) => sum + m.meritReward, 0);

    const medalsStripHtml =
      unlockedMedals.length > 0
        ? `
          <div class="debrief-medals-strip">
            <div class="synergy-strip-head">
              <span>${renderIcon('trophy', 12)} 本局新授勋章 (${unlockedMedals.length})</span>
              <span>+${medalBonus} 额外功勋</span>
            </div>
            <div class="debrief-medals-list">
              ${unlockedMedals
                .map((m) => {
                  const livHint = m.liveryUnlock
                    ? ` · 涂装:${JET_SPECS[m.liveryUnlock.jetId].code}`
                    : '';
                  return `<span class="debrief-medal-pill">${renderIcon(m.icon, 11)}<span>${escapeHtml(m.name)} (+${m.meritReward}${escapeHtml(livHint)})</span></span>`;
                })
                .join('')}
            </div>
          </div>
        `
        : '';

    const synIds = log.synergies ?? [];
    const synHtml =
      synIds.length > 0
        ? `
          <div class="synergy-badges">
            ${synIds
              .map((id) => {
                const def = SYNERGY_MAP.get(id);
                return `<span class="syn-badge">${renderIcon(def?.icon ?? 'synergy', 11)}<span>${escapeHtml(def?.name ?? id)}</span></span>`;
              })
              .join('')}
          </div>
        `
        : '';

    const modHtml =
      log.upgrades.length === 0
        ? '<span class="empty-hint">原厂标准挂载</span>'
        : log.upgrades
            .map((u) => {
              const isApex = Boolean(u.apex);
              return `<span class="mod-chip ${u.rarity}${isApex ? ' is-apex' : ''}">${
                isApex ? renderIcon('star', 10, 'apex-star-ico') : renderIcon(u.icon, 11)
              }<span>${escapeHtml(u.name)}</span><span class="mod-cnt">×${u.count}</span></span>`;
            })
            .join('');

    const damageChartHtml = this.renderDamageBreakdownBar(log.damageBreakdown, false);

    const rankInfo = getPilotRank(this.save.pilotXp);
    const rankPct = Math.round(rankInfo.progress * 100);
    const mastery = getJetMastery(this.save.jetMasteryXp[log.jetId] ?? 0);
    const masteryPct = Math.round(this.getMasteryProgress(mastery) * 100);
    const jetCode = JET_SPECS[log.jetId]?.code ?? log.jetId.toUpperCase();

    const xpSectionHtml = `
      <div class="debrief-xp-grid">
        <div class="debrief-xp-card${rankLeveledUp ? ' leveled-up' : ''}">
          <div class="debrief-xp-top">
            ${this.renderPilotRankPill(this.save.pilotXp, true)}
            <span class="debrief-xp-gain">+${pilotXpEarned ?? 0} 军衔经验</span>
          </div>
          ${
            rankLeveledUp
              ? `<div class="debrief-levelup-tag">${renderIcon('star', 10)} 晋升 ${escapeHtml(rankLeveledUp)}!</div>`
              : ''
          }
          <div class="meter-track slim"><div class="meter-fill fill-hull" style="width:${rankPct}%"></div></div>
        </div>
        <div class="debrief-xp-card${masteryLeveledUp ? ' leveled-up' : ''}">
          <div class="debrief-xp-top">
            <span class="mastery-badge">${renderIcon('star', 9)}<span>${jetCode} 熟练度 LV.${mastery.level}</span></span>
            <span class="debrief-xp-gain">+${jetMasteryXpEarned ?? 0} 座机熟练度</span>
          </div>
          ${
            masteryLeveledUp
              ? `<div class="debrief-levelup-tag">${renderIcon('star', 10)} 熟练度升至 LV.${masteryLeveledUp}!</div>`
              : `<div class="debrief-mastery-sub">${escapeHtml(mastery.unlockedTitle)}</div>`
          }
          <div class="meter-track slim"><div class="meter-fill fill-overdrive" style="width:${masteryPct}%"></div></div>
        </div>
      </div>
    `;

    this.els.stageOverlay.innerHTML = `
      <div class="debrief-wrap">
        <div class="debrief-col-stats">
          <div class="debrief-grade-row reticle-frame">
            <div style="min-width:0;">
              <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-bottom:3px;">
                <span class="tac-tag tag-hud">${MODE_META[mode].label}</span>
                <span class="tac-tag ${DIFF_META[diff].tag}">${DIFF_META[diff].short}</span>
                <span class="tac-tag tag-steel">${escapeHtml(LIVERIES[livery].code)}</span>
                <span class="tac-tag tag-ice">${spSpec.code}</span>
              </div>
              <div style="font-size:12px;font-weight:700;color:var(--text-main);">${escapeHtml(log.jetName)}</div>
              <div class="debrief-score">${log.score.toLocaleString()} PTS</div>
              <div class="debrief-merit">
                任务功勋 +${log.meritEarned}${medalBonus > 0 ? ` · 勋章 +${medalBonus}` : ''}（当前总功勋 ${this.save.merit}）
              </div>
            </div>
            <div class="debrief-stamps-col">
              <div class="debrief-grade-badge">${log.grade}</div>
              <div class="debrief-style-stamp" style="--style-color:${peakStyleCfg.color};" title="本局最高战技风格评级 ${peakStyle} (${peakStyleCfg.label})">
                RANK ${peakStyle}
              </div>
            </div>
          </div>

          <div class="debrief-stats-grid">
            <div class="sys-box"><span class="k">推进波次</span><span class="v">W${log.wave}</span></div>
            <div class="sys-box"><span class="k">击落敌机</span><span class="v">${log.kills} 架</span></div>
            <div class="sys-box"><span class="k">最高连击</span><span class="v amber">${log.maxCombo} HIT</span></div>
            <div class="sys-box"><span class="k">极限擦弹</span><span class="v green">${log.grazeCount} 次</span></div>
            <div class="sys-box"><span class="k">空战时长</span><span class="v">${formatDuration(log.durationSec)}</span></div>
            <div class="sys-box"><span class="k">空投模块</span><span class="v">${log.upgrades.length} 项</span></div>
          </div>

          ${damageChartHtml}
          ${xpSectionHtml}
          ${medalsStripHtml}
          ${synHtml}
          <div class="debrief-mods-box">${modHtml}</div>
        </div>

        <div class="debrief-col-actions">
          <div class="pause-head">
            <div class="title-kicker">${clearedCampaign ? 'MISSION ACCOMPLISHED' : 'SORTIE DEBRIEFING'}</div>
            <h2>${heading}</h2>
            <div class="pause-sub">${escapeHtml(sub)}</div>
          </div>

          ${
            canContinueEndless
              ? `<button type="button" class="btn btn-amber" id="btn-endless" style="padding:10px;font-size:13px;">
                  ${renderIcon('infinity', 14)}<span>携带当前构筑进入无尽王牌模式</span>
                </button>`
              : ''
          }

          <button type="button" class="btn btn-sortie-main" id="btn-retry">
            ${renderIcon('play', 14)}<span>再次出击</span>
          </button>

          <div class="cta-row">
            <button type="button" class="btn" id="btn-debrief-hangar">${renderIcon('hangar', 12)}<span>机库</span></button>
            <button type="button" class="btn" id="btn-debrief-medals">${renderIcon('medal', 12)}<span>勋章</span></button>
            <button type="button" class="btn" id="btn-debrief-logs">${renderIcon('logs', 12)}<span>日志</span></button>
            <button type="button" class="btn" id="btn-debrief-title">${renderIcon('jet', 12)}<span>大厅</span></button>
          </div>
        </div>
      </div>
    `;

    this.els.stageOverlay.querySelector('#btn-endless')?.addEventListener('click', () => {
      audio.unlock();
      audio.playUiClick();
      this.clearToast();
      this.engine.continueEndlessMode();
    });
    this.els.stageOverlay.querySelector('#btn-retry')?.addEventListener('click', () => {
      audio.unlock();
      audio.playUiClick();
      this.startSortieNow();
    });
    this.els.stageOverlay.querySelector('#btn-debrief-hangar')?.addEventListener('click', () => {
      this.engine.returnToTitle();
      this.renderTitleOverlay();
      this.openModal('hangar');
    });
    this.els.stageOverlay.querySelector('#btn-debrief-medals')?.addEventListener('click', () => {
      this.engine.returnToTitle();
      this.renderTitleOverlay();
      this.openModal('medals');
    });
    this.els.stageOverlay.querySelector('#btn-debrief-logs')?.addEventListener('click', () => {
      this.expandedLogId = log.id;
      this.openModal('logs');
    });
    this.els.stageOverlay.querySelector('#btn-debrief-title')?.addEventListener('click', () => {
      audio.playUiClick();
      this.engine.returnToTitle();
      this.renderTitleOverlay();
    });
  }

  // =========================================================================
  // Shared Modal Controller (All 6 Modals)
  // =========================================================================

  private openModal(kind: ModalKind): void {
    audio.unlock();
    const mode = this.engine.getMode();
    if (mode === 'playing' || mode === 'airdrop') return;
    if (mode === 'paused' && kind !== 'settings') return;

    audio.playUiClick();
    this.activeModal = kind;
    this.saveFeedback = null;
    this.confirmResetPending = false;
    this.els.modalBackdrop.classList.remove('hidden');
    this.renderModalContent();
  }

  private closeModal(): void {
    audio.playUiClick();
    this.activeModal = 'none';
    this.els.modalBackdrop.classList.add('hidden');
    if (this.engine.getMode() === 'title') {
      this.renderTitleOverlay();
    } else if (this.engine.getMode() === 'paused') {
      this.renderPauseOverlay();
    }
  }

  private renderModalContent(): void {
    switch (this.activeModal) {
      case 'hangar':
        this.renderHangarModal();
        break;
      case 'medals':
        this.renderMedalsModal();
        break;
      case 'codex':
        this.renderCodexModal();
        break;
      case 'logs':
        this.renderLogsModal();
        break;
      case 'settings':
        this.renderSettingsModal();
        break;
      case 'save':
        this.renderSaveModal();
        break;
      case 'none':
        break;
    }
  }

  // =========================================================================
  // Modal 1: Hangar (8 Jets + 6 SP Weapons + 10 Permanent Upgrades)
  // =========================================================================

  private renderHangarModal(): void {
    this.els.modalTitle.innerHTML = `${renderIcon('hangar', 15)}<span>机库改装 // 可用功勋 ${this.save.merit}</span>`;

    const totalUpgradeLevels = HANGAR_UPGRADES.reduce((sum, u) => sum + this.save.hangar[u.id], 0);
    const maxUpgradeLevels = HANGAR_UPGRADES.reduce((sum, u) => sum + u.maxLevel, 0);
    const activeSpId = this.getSelectedSpWeapon();
    const rankInfo = getPilotRank(this.save.pilotXp);
    const rankPct = Math.round(rankInfo.progress * 100);
    const rankXpText = rankInfo.next
      ? `${Math.floor(this.save.pilotXp)} / ${rankInfo.next.minXp} XP`
      : `${Math.floor(this.save.pilotXp)} XP (MAX)`;

    const jetCardsHtml = JET_ORDER.map((id) => {
      const jet = JET_SPECS[id];
      const unlocked = this.save.unlockedJets.includes(id);
      const selected = this.save.selectedJet === id;
      const curLivery = this.getSelectedLivery(id);
      const thumb = assetManager.getJetPreviewDataUrl(id, curLivery);
      const masteryStrip = this.renderJetMasteryStrip(id, false);

      const liveryHtml = LIVERY_ORDER.map((liv) => {
        const spec = LIVERIES[liv];
        const livUnlocked = this.isLiveryUnlocked(id, liv);
        const isActive = unlocked && curLivery === liv;
        const swatch = liv === 'standard' ? '#6d8398' : liv === 'arctic' ? '#cde5f5' : '#d64538';
        return `
          <button
            type="button"
            class="livery-pill ${isActive ? 'active' : ''} ${livUnlocked ? '' : 'locked'}"
            data-hangar-livery="${id}:${liv}"
            title="${escapeHtml(spec.unlockHint)}"
          >
            <span class="livery-swatch" style="background:${swatch};"></span>
            <span>${LIVERY_SHORT_NAMES[liv]}</span>
            ${livUnlocked ? '' : `${renderIcon('lock', 9)}${spec.unlockCost}`}
          </button>
        `;
      }).join('');

      return `
        <div class="hangar-card ${selected ? 'selected-jet' : ''}">
          <div class="dossier-head">
            <div class="hangar-jet-thumb">
              <img src="${thumb}" alt="${escapeHtml(jet.name)}" />
            </div>
            <div class="jet-meta">
              <div class="dossier-callsign">${jet.code} · ${escapeHtml(jet.role)}</div>
              <h3>${escapeHtml(jet.name)}</h3>
              <div class="livery-row" style="margin-top:4px;">${liveryHtml}</div>
            </div>
          </div>
          ${masteryStrip}
          <div style="font-size:11px;color:var(--text-dim);">
            <span class="tac-tag tag-amber">超载</span> ${escapeHtml(jet.overdriveName)} ·
            护盾 <strong class="num-hl">${jet.baseShield}</strong> ·
            装甲 <strong class="num-hl">${jet.baseHull}</strong> ·
            锁定 <strong class="num-hl">${jet.maxLocks}</strong>
          </div>
          <button
            type="button"
            class="btn ${selected ? 'btn-primary' : unlocked ? '' : 'btn-amber'}"
            style="margin-top:auto;"
            data-hangar-jet="${id}"
            ${!unlocked && this.save.merit < jet.unlockCost ? 'disabled' : ''}
          >
            ${
              selected
                ? '当前出击主战机'
                : unlocked
                  ? '切换为主战机'
                  : `${renderIcon('lock', 12)} 解锁列装（${jet.unlockCost} 功勋）`
            }
          </button>
        </div>
      `;
    }).join('');

    const spCardsHtml = SP_WEAPON_ORDER.map((spId) => {
      const spec = SP_WEAPONS[spId];
      const unlocked = this.isSpWeaponUnlocked(spId);
      const selected = activeSpId === spId;
      return `
        <div class="hangar-card sp-weapon-card ${selected ? 'selected-jet' : ''}">
          <div class="hangar-card-head">
            <span class="hangar-card-title">
              ${renderIcon(spec.icon, 14)}
              <span class="sp-card-code">${spec.code}</span>
              <span>${escapeHtml(spec.name)}</span>
            </span>
            <span class="tac-tag ${selected ? 'tag-hud' : 'tag-ice'}">${escapeHtml(spec.shortName)}</span>
          </div>
          <div class="sp-card-meta-row">
            <span class="tac-tag tag-steel">锁定 ×${spec.lockCapMult.toFixed(2)}</span>
            <span class="tac-tag tag-amber">伤害 ×${spec.damageMult.toFixed(2)}</span>
            <span class="tac-tag tag-steel">冷却 ×${spec.cooldownMult.toFixed(2)}</span>
            ${spec.pierceShields ? '<span class="tac-tag tag-ice">穿盾</span>' : ''}
            ${spec.clearsBulletsOnBlast ? '<span class="tac-tag tag-hud">清弹</span>' : ''}
            ${spec.isRailgunBeam ? '<span class="tac-tag tag-gold">纵列轨束</span>' : ''}
            ${spec.isEwWave ? '<span class="tac-tag tag-ice">电战脉冲</span>' : ''}
          </div>
          <div class="medal-desc">${escapeHtml(spec.summary)}</div>
          ${renderEffectList(spec.traits, true)}
          <button
            type="button"
            class="btn ${selected ? 'btn-primary' : unlocked ? '' : 'btn-amber'}"
            style="margin-top:auto;"
            data-hangar-sp="${spId}"
            ${!unlocked && this.save.merit < spec.unlockCost ? 'disabled' : ''}
          >
            ${
              selected
                ? '当前挂载外挂武器'
                : unlocked
                  ? '装配此挂架武器'
                  : `${renderIcon('lock', 12)} 解锁并挂载（${spec.unlockCost} 功勋）`
            }
          </button>
        </div>
      `;
    }).join('');

    const upgCardsHtml = HANGAR_UPGRADES.map((def) => {
      const lv = this.save.hangar[def.id];
      const maxed = lv >= def.maxLevel;
      const cost = getHangarCost(def, lv);

      const pipsHtml = Array.from({ length: def.maxLevel }, (_, i) =>
        `<span class="pip-seg ${i < lv ? 'filled' : ''}"></span>`,
      ).join('');

      return `
        <div class="hangar-card">
          <div class="hangar-card-head">
            <span class="hangar-card-title">${renderIcon(def.icon, 14)}<span>${escapeHtml(def.name)}</span></span>
            ${renderBadgeChip(def.badge)}
          </div>
          <div class="pip-row">
            <div class="pip-bar" aria-label="等级 ${lv}/${def.maxLevel}">${pipsHtml}</div>
            <span class="pip-label">LV.${lv}/${def.maxLevel}</span>
          </div>
          <div style="font-size:11px;color:var(--hud-green);font-family:var(--font-mono);">
            当前生效：${escapeHtml(def.perLevelLabel(lv))}
          </div>
          ${renderEffectList(def.effects, true)}
          <button
            type="button"
            class="btn ${maxed ? '' : 'btn-primary'}"
            style="margin-top:auto;"
            data-hangar-upg="${def.id}"
            ${maxed || this.save.merit < cost ? 'disabled' : ''}
          >
            ${maxed ? '已达上限 MAX' : `永久升级（${cost} 功勋）`}
          </button>
        </div>
      `;
    }).join('');

    this.els.modalBody.innerHTML = `
      <div class="modal-summary-strip hangar-summary-strip">
        <div class="hangar-rank-block">
          <span class="pilot-rank-k">RANK</span>
          ${this.renderPilotRankPill(this.save.pilotXp, false)}
          <div class="hangar-rank-xp">
            <div class="meter-track slim"><div class="meter-fill fill-hull" style="width:${rankPct}%"></div></div>
            <span class="pilot-rank-xp-val">${rankXpText}</span>
          </div>
        </div>
        <div class="hangar-counts-row">
          <span>可用功勋：<strong class="num-hl" style="color:var(--hud-amber);">${this.save.merit}</strong></span>
          <span>联队战机：<strong class="num-hl">${this.save.unlockedJets.length} / ${JET_ORDER.length}</strong></span>
          <span>外挂武器：<strong class="num-hl">${this.save.unlockedSpWeapons.length} / ${SP_WEAPON_ORDER.length}</strong></span>
          <span>永久改装：<strong class="num-hl">${totalUpgradeLevels} / ${maxUpgradeLevels}</strong></span>
        </div>
      </div>
      <div class="panel-title">FLEET HANGAR // 8 架联队战机、熟练度与涂装</div>
      <div class="hangar-grid">${jetCardsHtml}</div>
      <div class="panel-title" style="margin-top:4px;">SP HARDPOINT // 外挂特殊武器挂架 (${SP_WEAPON_ORDER.length} 项)</div>
      <div class="hangar-grid">${spCardsHtml}</div>
      <div class="panel-title" style="margin-top:4px;">PERMANENT UPGRADES // 10 项永久机库改装</div>
      <div class="hangar-grid">${upgCardsHtml}</div>
    `;

    this.els.modalBody.querySelectorAll<HTMLButtonElement>('[data-hangar-jet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.hangarJet as JetId;
        if (this.unlockJetIfAffordable(id)) {
          this.renderHangarModal();
        }
      });
    });

    this.els.modalBody.querySelectorAll<HTMLButtonElement>('[data-hangar-sp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spId = btn.dataset.hangarSp as SpWeaponId;
        if (this.handleSpWeaponSelect(spId)) {
          this.renderHangarModal();
        }
      });
    });

    this.els.modalBody
      .querySelectorAll<HTMLButtonElement>('[data-hangar-livery]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const [jId, liv] = (btn.dataset.hangarLivery ?? '').split(':') as [JetId, LiveryId];
          if (jId && liv && this.handleLiverySelect(jId, liv)) {
            this.renderHangarModal();
          }
        });
      });

    this.els.modalBody.querySelectorAll<HTMLButtonElement>('[data-hangar-upg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.hangarUpg as HangarUpgradeKey;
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
        this.syncSidebarSummary();
        this.showToast(`${def.name} 升至 LV.${lv + 1}`);
        this.renderHangarModal();
      });
    });
  }

  // =========================================================================
  // Modal 2: Medals & Commendations (24 Medals)
  // =========================================================================

  private renderMedalsModal(): void {
    const unlockedSet = new Set(this.save.unlockedMedals);
    const unlockedCount = unlockedSet.size;
    const totalCount = MEDALS.length;
    const pct = Math.round((unlockedCount / Math.max(1, totalCount)) * 100);

    this.els.modalTitle.innerHTML = `${renderIcon('medal', 15)}<span>勋章成就 // 已获 ${unlockedCount} / ${totalCount} 枚</span>`;

    const filtered = MEDALS.filter((m) => {
      if (this.medalFilter === 'unlocked') return unlockedSet.has(m.id);
      if (this.medalFilter === 'locked') return !unlockedSet.has(m.id);
      return true;
    });

    const filterBtns: Array<[MedalFilter, string]> = [
      ['all', `全部 (${totalCount})`],
      ['unlocked', `已解锁 (${unlockedCount})`],
      ['locked', `未解锁 (${totalCount - unlockedCount})`],
    ];

    const cardsHtml =
      filtered.length === 0
        ? '<div class="empty-hint" style="padding:18px;text-align:center;">该筛选条件下暂无勋章记录。</div>'
        : filtered
            .map((m) => {
              const unlocked = unlockedSet.has(m.id);
              const liveryRewardHtml = m.liveryUnlock
                ? `<span class="tac-tag tag-ice">涂装:${JET_SPECS[m.liveryUnlock.jetId].code} ${LIVERY_SHORT_NAMES[m.liveryUnlock.livery]}</span>`
                : '';
              return `
                <div class="medal-card tier-${m.tier} ${unlocked ? 'unlocked' : 'locked'}">
                  <div class="medal-emblem">${renderIcon(m.icon, 18)}</div>
                  <div class="medal-info">
                    <div class="medal-top">
                      <span class="medal-code">${m.code} · ${MEDAL_TIER_LABELS[m.tier]}</span>
                      <span class="tac-tag ${unlocked ? 'tag-hud' : 'tag-steel'}">${unlocked ? '已授勋' : '未达成'}</span>
                    </div>
                    <div class="medal-name">${escapeHtml(m.name)}</div>
                    <div class="medal-desc">${escapeHtml(m.description)}</div>
                    <div class="medal-rewards">
                      <span class="tac-tag tag-amber">+${m.meritReward} 功勋</span>
                      ${liveryRewardHtml}
                    </div>
                  </div>
                </div>
              `;
            })
            .join('');

    this.els.modalBody.innerHTML = `
      <div class="modal-summary-strip">
        <span>联队授勋完成度：<strong class="num-hl" style="color:var(--hud-green);">${unlockedCount} / ${totalCount} (${pct}%)</strong></span>
        <div style="flex:1;min-width:120px;max-width:260px;">
          <div class="meter-track"><div class="meter-fill fill-hull" style="width:${pct}%"></div></div>
        </div>
      </div>
      <div class="modal-tabs">
        ${filterBtns
          .map(
            ([k, label]) =>
              `<button type="button" class="btn ${this.medalFilter === k ? 'btn-primary' : ''}" data-medal-filter="${k}">${label}</button>`,
          )
          .join('')}
      </div>
      <div class="medals-grid">${cardsHtml}</div>
    `;

    this.els.modalBody
      .querySelectorAll<HTMLButtonElement>('[data-medal-filter]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          audio.playUiClick();
          this.medalFilter = btn.dataset.medalFilter as MedalFilter;
          this.renderMedalsModal();
        });
      });
  }

  // =========================================================================
  // Modal 3: Tactical Codex (17 Enemies + 10 Synergies)
  // =========================================================================

  private renderCodexModal(): void {
    const encounteredCount = CODEX_ENTRIES.filter((entry) => {
      const key = entry.isBoss && entry.bossId ? entry.bossId : entry.kind;
      return (this.save.codexKills[key] ?? 0) > 0;
    }).length;

    this.els.modalTitle.innerHTML = `${renderIcon('codex', 15)}<span>敌情图鉴与联队协同协议</span>`;

    let bodyHtml = '';
    if (this.codexTab === 'enemies') {
      const enemyCards = CODEX_ENTRIES.map((entry) => {
        const key = entry.isBoss && entry.bossId ? entry.bossId : entry.kind;
        const kills = this.save.codexKills[key] ?? 0;
        const discovered = kills > 0;
        const threatHtml = Array.from({ length: 5 }, (_, i) =>
          `<span class="threat-bar ${i < entry.threat ? 'on' : ''}"></span>`,
        ).join('');
        const spriteUrl = `./assets/enemies/${entry.spriteKey}.png`;

        return `
          <div class="codex-card ${entry.isBoss ? 'is-boss' : ''} ${discovered ? '' : 'classified'}">
            <div class="codex-card-top">
              <div class="codex-thumb">
                <img src="${spriteUrl}" alt="${discovered ? escapeHtml(entry.name) : '加密档案目标'}" />
              </div>
              <div style="flex:1;min-width:0;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                  <span class="codex-code">${entry.code}${entry.isBoss ? ' // FLAGSHIP' : ''}</span>
                  <span class="tac-tag ${discovered ? 'tag-hud' : 'tag-steel'}">${
                    discovered ? `击落 ${kills}` : '加密档案'
                  }</span>
                </div>
                <div class="medal-name" style="margin:2px 0;">${
                  discovered ? escapeHtml(entry.name) : '未解密目标'
                }</div>
                <div class="codex-class">
                  <span>${escapeHtml(entry.classification)}</span>
                  <span>威胁 <span class="threat-bars">${threatHtml}</span></span>
                </div>
              </div>
            </div>
            ${
              discovered
                ? `<div class="medal-desc">${escapeHtml(entry.summary)}</div>
                   <div class="codex-tactics"><strong>战术弱点分析：</strong>${escapeHtml(entry.tactics)}</div>`
                : `<div class="codex-locked-cue">${
                    entry.isBoss ? '战区旗舰 · 击毁后解密弱点' : '状态：未接敌 · 击落目标后解密弱点'
                  }</div>`
            }
          </div>
        `;
      }).join('');

      bodyHtml = `
        <div class="codex-intel-notice">
          ${renderIcon('radar', 13)}
          <span>实战黑匣子数据库：在对应战区击落目标即可自动解密机体参数与反制建议。</span>
        </div>
        <div class="modal-summary-strip">
          <span>敌军图鉴解密：<strong class="num-hl" style="color:var(--hud-green);">${encounteredCount} / ${CODEX_ENTRIES.length}</strong>（含 6 大战区旗舰）</span>
          <span>历史总击落：<strong class="num-hl">${this.save.totalKills}</strong> · 击毁旗舰：<strong class="num-hl">${this.save.totalBossKills}</strong></span>
        </div>
        <div class="codex-grid">${enemyCards}</div>
      `;
    } else {
      const synCards = SYNERGIES.map((syn) => {
        const modA = UPGRADE_MAP.get(syn.requires[0]);
        const modB = UPGRADE_MAP.get(syn.requires[1]);
        return `
          <div class="synergy-card">
            <div class="hangar-card-head">
              <span class="hangar-card-title">${renderIcon(syn.icon, 14)}<span>${escapeHtml(syn.name)}</span></span>
              <span class="codex-code">${syn.code}</span>
            </div>
            <div class="synergy-recipe-row">
              <span class="mod-chip ${modA?.rarity ?? 'standard'}">${renderIcon(modA?.icon ?? 'bolt', 11)}<span>${escapeHtml(modA?.name ?? syn.requires[0])}</span></span>
              <span class="synergy-plus">+</span>
              <span class="mod-chip ${modB?.rarity ?? 'standard'}">${renderIcon(modB?.icon ?? 'bolt', 11)}<span>${escapeHtml(modB?.name ?? syn.requires[1])}</span></span>
            </div>
            <div class="medal-desc">${escapeHtml(syn.summary)}</div>
            ${renderEffectList(syn.effects, true)}
          </div>
        `;
      }).join('');

      bodyHtml = `
        <div class="modal-summary-strip">
          <span>单次出击同时挂载以下任意一对核心空投模块，将自动激活对应的联队协同协议。</span>
        </div>
        <div class="codex-grid">${synCards}</div>
      `;
    }

    this.els.modalBody.innerHTML = `
      <div class="modal-tabs">
        <button type="button" class="btn ${this.codexTab === 'enemies' ? 'btn-primary' : ''}" data-codex-tab="enemies">
          ${renderIcon('crosshair', 13)}<span>敌军档案 (${CODEX_ENTRIES.length})</span>
        </button>
        <button type="button" class="btn ${this.codexTab === 'synergies' ? 'btn-primary' : ''}" data-codex-tab="synergies">
          ${renderIcon('synergy', 13)}<span>联队协同协议 (${SYNERGIES.length})</span>
        </button>
      </div>
      ${bodyHtml}
    `;

    this.els.modalBody.querySelectorAll<HTMLButtonElement>('[data-codex-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.playUiClick();
        this.codexTab = btn.dataset.codexTab as CodexTab;
        this.renderCodexModal();
      });
    });
  }

  // =========================================================================
  // Modal 4: Ace Flight Logs (Top 50 + PNG Dossier Poster Export)
  // =========================================================================

  private renderLogsModal(): void {
    this.els.modalTitle.innerHTML = `${renderIcon('logs', 15)}<span>Top 50 王牌飞行日志</span>`;

    const logs = [...this.save.flightLogs];
    logs.sort((a, b) => {
      if (this.logSort === 'wave') return b.wave - a.wave || b.score - a.score;
      if (this.logSort === 'kills') return b.kills - a.kills || b.score - a.score;
      if (this.logSort === 'date') return b.dateIso.localeCompare(a.dateIso);
      return b.score - a.score;
    });

    const sortBtns: Array<[LogSortKey, string]> = [
      ['score', '按得分'],
      ['wave', '按波次'],
      ['kills', '按击落'],
      ['date', '按日期'],
    ];

    const listHtml =
      logs.length === 0
        ? '<div class="empty-hint" style="padding:20px;text-align:center;">尚无飞行日志记录，完成一次出击后将自动归档至 Top 50 战绩库。</div>'
        : logs
            .map((entry: FlightLogEntry, idx: number) => {
              const expanded = this.expandedLogId === entry.id;
              const mode: GameModeType = entry.gameMode ?? (entry.endlessMode ? 'endless' : 'campaign');
              const diff: DifficultyId = entry.difficulty ?? 'standard';
              const liv: LiveryId = entry.livery ?? 'standard';
              const spCode =
                entry.spWeaponId && SP_WEAPONS[entry.spWeaponId]
                  ? SP_WEAPONS[entry.spWeaponId].code
                  : null;
              const styleRank =
                entry.maxStyleRank && STYLE_RANK_CONFIG[entry.maxStyleRank]
                  ? entry.maxStyleRank
                  : null;
              const styleColor = styleRank ? STYLE_RANK_CONFIG[styleRank].color : '';
              const syns = entry.synergies ?? [];

              const modsHtml =
                entry.upgrades.length === 0
                  ? '<span class="empty-hint">原厂标准挂载</span>'
                  : entry.upgrades
                      .map((u) => {
                        const isApex = Boolean(u.apex);
                        return `<span class="mod-chip ${u.rarity}${isApex ? ' is-apex' : ''}">${
                          isApex ? renderIcon('star', 10, 'apex-star-ico') : renderIcon(u.icon, 11)
                        }<span>${escapeHtml(u.name)}</span><span class="mod-cnt">×${u.count}</span></span>`;
                      })
                      .join('');

              const synsHtml =
                syns.length > 0
                  ? `<div class="synergy-badges">${syns
                      .map((sid) => {
                        const def = SYNERGY_MAP.get(sid);
                        return `<span class="syn-badge">${renderIcon(def?.icon ?? 'synergy', 11)}<span>${escapeHtml(def?.name ?? sid)}</span></span>`;
                      })
                      .join('')}</div>`
                  : '';

              const damageMiniHtml = this.renderDamageBreakdownBar(entry.damageBreakdown, true);

              return `
                <div class="log-row">
                  <div class="log-row-main" data-log-toggle="${entry.id}">
                    <span class="log-rank">#${idx + 1}</span>
                    <span class="log-grade">${entry.grade}</span>
                    <div style="min-width:0;">
                      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:12.5px;font-weight:800;">
                        <span>${escapeHtml(entry.jetName)}</span>
                        <span class="tac-tag tag-steel">${LIVERIES[liv].code}</span>
                        ${spCode ? `<span class="tac-tag tag-ice">${spCode}</span>` : ''}
                        <span class="tac-tag tag-hud">${MODE_META[mode].short}</span>
                        <span class="tac-tag ${DIFF_META[diff].tag}">${DIFF_META[diff].short}</span>
                        ${
                          styleRank
                            ? `<span class="log-style-chip" style="--style-color:${styleColor};">RANK ${styleRank}</span>`
                            : ''
                        }
                        ${entry.clearedCampaign ? '<span class="tac-tag tag-gold">通关</span>' : ''}
                      </div>
                      <div style="font-size:10.5px;color:var(--text-muted);font-family:var(--font-mono);margin-top:2px;">
                        ${escapeHtml(entry.theaterName)} · W${entry.wave} · 击落 ${entry.kills} · 连击 ${entry.maxCombo} · 擦弹 ${entry.grazeCount} · ${new Date(entry.dateIso).toLocaleDateString('zh-CN')}
                      </div>
                    </div>
                    <div class="num-val" style="font-family:var(--font-mono);font-size:14.5px;font-weight:900;color:var(--hud-amber);">
                      ${entry.score.toLocaleString()}
                    </div>
                    <span style="font-family:var(--font-mono);font-size:10px;color:var(--hud-green);">${expanded ? '[-]' : '[+]'}</span>
                  </div>
                  ${
                    expanded
                      ? `<div class="log-detail">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                            <span style="font-size:11px;color:var(--text-dim);font-family:var(--font-mono);">
                              时长 ${formatDuration(entry.durationSec)} · 获功勋 +${entry.meritEarned} · 模块 ${entry.upgrades.length} 项${
                                spCode ? ` · 外挂 ${spCode}` : ''
                              }${styleRank ? ` · 峰值评级 ${styleRank}` : ''}
                            </span>
                            <button type="button" class="btn-subtle-sm" data-log-poster="${entry.id}">
                              ${renderIcon('download', 12)}<span>导出战报档案 PNG</span>
                            </button>
                          </div>
                          ${damageMiniHtml}
                          ${synsHtml}
                          <div style="display:flex;flex-wrap:wrap;gap:4px;">${modsHtml}</div>
                        </div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('');

    const bestRushText =
      this.save.bestBossRushSec > 0 ? formatDuration(this.save.bestBossRushSec) : '--:--';

    this.els.modalBody.innerHTML = `
      <div class="modal-summary-strip">
        <span>累计出击 <strong class="num-hl">${this.save.totalSorties}</strong></span>
        <span>总击落 <strong class="num-hl">${this.save.totalKills}</strong></span>
        <span>总擦弹 <strong class="num-hl">${this.save.totalGrazes}</strong></span>
        <span>击毁旗舰 <strong class="num-hl">${this.save.totalBossKills}</strong></span>
        <span>BOSS攻坚最快 <strong class="num-hl">${bestRushText}</strong></span>
      </div>
      <div class="modal-tabs">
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
        audio.playUiClick();
        this.logSort = btn.dataset.sort as LogSortKey;
        this.renderLogsModal();
      });
    });

    this.els.modalBody.querySelectorAll<HTMLElement>('[data-log-toggle]').forEach((row) => {
      row.addEventListener('click', () => {
        audio.playUiClick();
        const id = row.dataset.logToggle!;
        this.expandedLogId = this.expandedLogId === id ? null : id;
        this.renderLogsModal();
      });
    });

    this.els.modalBody.querySelectorAll<HTMLButtonElement>('[data-log-poster]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick();
        const found = this.save.flightLogs.find((x) => x.id === btn.dataset.logPoster);
        if (found) {
          exportCombatPosterPng(found);
          this.showToast('已导出 1200×720 空战战术战报档案 PNG');
        }
      });
    });
  }

  // =========================================================================
  // Modal 5: Tactical Settings (Audio Mixer + Visual & Combat Preferences)
  // =========================================================================

  private renderSettingsModal(): void {
    const st = this.save.settings;
    this.els.modalTitle.innerHTML = `${renderIcon('settings', 15)}<span>战术航电设置</span>`;

    const pct = (v: number) => `${Math.round(v * 100)}%`;

    this.els.modalBody.innerHTML = `
      <div class="settings-section">
        <div class="panel-header">
          <span class="panel-title">AUDIO MIXER // 音频通道混音</span>
          <button type="button" class="btn-subtle-sm" id="btn-test-audio">
            ${renderIcon('sound_on', 12)}<span>试听提示音</span>
          </button>
        </div>
        <div class="slider-row">
          <span class="slider-lbl">主音量 MASTER</span>
          <input type="range" class="mfd-range" min="0" max="100" value="${Math.round(st.masterVolume * 100)}" data-setting-range="masterVolume" />
          <span class="slider-val" data-val-for="masterVolume">${pct(st.masterVolume)}</span>
        </div>
        <div class="slider-row">
          <span class="slider-lbl">战术配乐 MUSIC</span>
          <input type="range" class="mfd-range" min="0" max="100" value="${Math.round(st.musicVolume * 100)}" data-setting-range="musicVolume" />
          <span class="slider-val" data-val-for="musicVolume">${pct(st.musicVolume)}</span>
        </div>
        <div class="slider-row">
          <span class="slider-lbl">战斗音效 SFX</span>
          <input type="range" class="mfd-range" min="0" max="100" value="${Math.round(st.sfxVolume * 100)}" data-setting-range="sfxVolume" />
          <span class="slider-val" data-val-for="sfxVolume">${pct(st.sfxVolume)}</span>
        </div>
        <div class="slider-row">
          <span class="slider-lbl">预警电台 RADIO</span>
          <input type="range" class="mfd-range" min="0" max="100" value="${Math.round(st.radioVolume * 100)}" data-setting-range="radioVolume" />
          <span class="slider-val" data-val-for="radioVolume">${pct(st.radioVolume)}</span>
        </div>
      </div>

      <div class="settings-section">
        <div class="panel-header">
          <span class="panel-title">AVIONICS & DISPLAY // 画面与座舱遥测</span>
        </div>
        <div class="slider-row">
          <span class="slider-lbl">镜头震动强度</span>
          <input type="range" class="mfd-range" min="0" max="100" value="${Math.round(st.shakeStrength * 100)}" data-setting-range="shakeStrength" />
          <span class="slider-val" data-val-for="shakeStrength">${pct(st.shakeStrength)}</span>
        </div>

        <div class="toggle-row">
          <div class="toggle-info">
            <span class="toggle-title">降低画面闪烁</span>
            <span class="toggle-desc">减弱爆闪、雷电与受击瞬态全屏闪光强度</span>
          </div>
          <button type="button" class="mfd-switch ${st.reduceFlashing ? 'on' : ''}" data-setting-toggle="reduceFlashing">
            ${st.reduceFlashing ? 'ON' : 'OFF'}
          </button>
        </div>

        <div class="toggle-row">
          <div class="toggle-info">
            <span class="toggle-title">显示战斗伤害浮标</span>
            <span class="toggle-desc">命中与暴击时在敌机上方显示实时伤害数字</span>
          </div>
          <button type="button" class="mfd-switch ${st.showDamageNumbers ? 'on' : ''}" data-setting-toggle="showDamageNumbers">
            ${st.showDamageNumbers ? 'ON' : 'OFF'}
          </button>
        </div>

        <div class="toggle-row">
          <div class="toggle-info">
            <span class="toggle-title">显示座舱高度 / 航速标尺</span>
            <span class="toggle-desc">在战斗画布两侧绘制低可视度 HUD 航速与高度刻度带</span>
          </div>
          <button type="button" class="mfd-switch ${st.showHudTapes ? 'on' : ''}" data-setting-toggle="showHudTapes">
            ${st.showHudTapes ? 'ON' : 'OFF'}
          </button>
        </div>

        <div class="toggle-row">
          <div class="toggle-info">
            <span class="toggle-title">自动满锁齐射</span>
            <span class="toggle-desc">雷达锁定达到上限时自动触发导弹齐射（快捷键 M 随时切换）</span>
          </div>
          <button type="button" class="mfd-switch ${this.save.autoSalvo ? 'on' : ''}" data-setting-toggle="autoSalvo">
            ${this.save.autoSalvo ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      <div style="display:flex;justify-content:flex-end;">
        <button type="button" class="btn" id="btn-reset-settings">
          ${renderIcon('reroll', 13)}<span>恢复默认航电设置</span>
        </button>
      </div>
    `;

    // Real-time slider binding (zero DOM rebuild on drag)
    this.els.modalBody
      .querySelectorAll<HTMLInputElement>('[data-setting-range]')
      .forEach((input) => {
        input.addEventListener('input', () => {
          const key = input.dataset.settingRange as
            | 'masterVolume'
            | 'musicVolume'
            | 'sfxVolume'
            | 'radioVolume'
            | 'shakeStrength';
          const num = Math.max(0, Math.min(1, Number(input.value) / 100));
          this.save.settings[key] = num;
          persistSave(this.save);
          audio.applySettings(this.save.settings);
          this.engine.applySettings(this.save.settings);
          const lbl = this.els.modalBody.querySelector<HTMLElement>(`[data-val-for="${key}"]`);
          if (lbl) lbl.textContent = `${Math.round(num * 100)}%`;
        });
      });

    // Toggle switches
    this.els.modalBody
      .querySelectorAll<HTMLButtonElement>('[data-setting-toggle]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          audio.unlock();
          audio.playUiClick();
          const key = btn.dataset.settingToggle as
            | 'reduceFlashing'
            | 'showDamageNumbers'
            | 'showHudTapes'
            | 'autoSalvo';
          if (key === 'autoSalvo') {
            this.save.autoSalvo = !this.save.autoSalvo;
            this.engine.setAutoSalvo(this.save.autoSalvo);
            this.syncSalvoModeLabel();
            btn.classList.toggle('on', this.save.autoSalvo);
            btn.textContent = this.save.autoSalvo ? 'ON' : 'OFF';
          } else {
            this.save.settings[key] = !this.save.settings[key];
            this.engine.applySettings(this.save.settings);
            btn.classList.toggle('on', this.save.settings[key]);
            btn.textContent = this.save.settings[key] ? 'ON' : 'OFF';
          }
          persistSave(this.save);
        });
      });

    this.els.modalBody.querySelector('#btn-test-audio')?.addEventListener('click', () => {
      audio.unlock();
      audio.playUiClick();
    });

    this.els.modalBody.querySelector('#btn-reset-settings')?.addEventListener('click', () => {
      audio.unlock();
      audio.playUiClick();
      this.save.settings = createDefaultSettings();
      persistSave(this.save);
      audio.applySettings(this.save.settings);
      this.engine.applySettings(this.save.settings);
      this.showToast('已恢复默认航电与音频设置');
      this.renderSettingsModal();
    });
  }

  // =========================================================================
  // Modal 6: Cross-Device Save Manager (SKYFANG2 / SKYFANG1 / .json)
  // =========================================================================

  private renderSaveModal(): void {
    this.els.modalTitle.innerHTML = `${renderIcon('save', 15)}<span>跨设备存档管理（FNV-1a 防篡改校验）</span>`;
    const seq = ++this.saveRenderSeq;
    const codePromise = encodeSaveCodeAsync(this.save);

    const feedbackHtml = this.saveFeedback
      ? `<div class="status-banner ${this.saveFeedback.kind}">${escapeHtml(this.saveFeedback.text)}</div>`
      : '';

    const theatersSummary = THEATERS.map((t) => t.name).join(' / ');

    this.els.modalBody.innerHTML = `
      <div style="font-size:12px;color:var(--text-dim);line-height:1.5;">
        支持在桌面与移动端浏览器之间无损迁移功勋、8 架战机、6 项外挂特殊武器、军衔与座机熟练度、涂装、${MEDALS.length} 枚勋章、敌情图鉴、航电设置与 Top 50 飞行日志。采用压缩格式 <code style="color:var(--hud-green);">SKYFANG2:</code>（兼容旧版 <code style="color:var(--hud-green);">SKYFANG1:</code> 与 <code style="color:var(--hud-green);">.json</code>），自动拦截跨游戏或被篡改的数据。
      </div>
      ${feedbackHtml}

      <div class="panel-title" id="save-export-title">导出当前存档（生成中...）</div>
      <textarea class="save-textarea" id="save-export-box" readonly></textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" id="btn-copy-save">
          ${renderIcon('copy', 13)}<span>一键复制存档码</span>
        </button>
        <button type="button" class="btn" id="btn-dl-json">
          ${renderIcon('download', 13)}<span>导出 .json 备份文件</span>
        </button>
      </div>

      <div class="panel-title" style="margin-top:4px;">导入存档（SKYFANG2: / SKYFANG1: / .json）</div>
      <textarea class="save-textarea" id="save-import-box" placeholder="在此粘贴 SKYFANG2:... 或旧版 SKYFANG1:... 单行存档码，或直接粘贴官方导出的 JSON 内容"></textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="btn btn-amber" id="btn-apply-import">
          ${renderIcon('upload', 13)}<span>校验并导入存档</span>
        </button>
        <label class="btn" style="cursor:pointer;">
          ${renderIcon('folder', 13)}<span>读取 .json 文件</span>
          <input type="file" id="input-import-file" accept=".json,.txt" style="display:none;" />
        </label>
      </div>

      <div style="margin-top:8px;padding-top:10px;border-top:1px solid var(--line-hair);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <span style="font-size:11px;color:var(--text-muted);">涵盖六大战区：${escapeHtml(theatersSummary)}</span>
        ${
          this.confirmResetPending
            ? `<div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-danger" id="btn-confirm-reset">确认清空全部本地进度</button>
                <button type="button" class="btn" id="btn-cancel-reset">取消</button>
              </div>`
            : `<button type="button" class="btn btn-danger" id="btn-ask-reset">${renderIcon('warning', 13)}<span>重置本地存档</span></button>`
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
      audio.playUiClick();
      const { code, version } = await codePromise;
      if (seq !== this.saveRenderSeq) return;
      const prefixLabel = version === 2 ? 'SKYFANG2:' : 'SKYFANG1:';
      try {
        await navigator.clipboard.writeText(code);
        this.saveFeedback = {
          kind: 'ok',
          text: `已复制 ${prefixLabel} 单行存档码（${code.length} 字符）到剪贴板。`,
        };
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
      audio.playUiClick();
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
      this.previewJetId = this.save.selectedJet;
      persistSave(this.save);
      audio.applySettings(this.save.settings);
      audio.setMuted(this.save.muted);
      this.syncMuteIcon();
      this.syncSalvoModeLabel();
      this.engine.syncSave(this.save);
      this.engine.applySettings(this.save.settings);
      this.syncSidebarSummary();
      this.syncJetBlueprintPreview();
      audio.playUpgradeConfirm();
      this.saveFeedback = {
        kind: 'ok',
        text: `存档导入成功！已恢复 ${this.save.merit} 功勋、${this.save.unlockedJets.length} 架战机、${this.save.unlockedMedals.length} 枚勋章与 ${this.save.flightLogs.length} 条飞行日志。`,
      };
      this.renderSaveModal();
    };

    this.els.modalBody.querySelector('#btn-apply-import')?.addEventListener('click', () => {
      audio.playUiClick();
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
      audio.playUiClick();
      this.confirmResetPending = true;
      this.renderSaveModal();
    });
    this.els.modalBody.querySelector('#btn-cancel-reset')?.addEventListener('click', () => {
      audio.playUiClick();
      this.confirmResetPending = false;
      this.renderSaveModal();
    });
    this.els.modalBody.querySelector('#btn-confirm-reset')?.addEventListener('click', () => {
      audio.playUiClick();
      this.save = createDefaultSave();
      this.previewJetId = this.save.selectedJet;
      persistSave(this.save);
      audio.applySettings(this.save.settings);
      audio.setMuted(this.save.muted);
      this.engine.syncSave(this.save);
      this.engine.applySettings(this.save.settings);
      this.confirmResetPending = false;
      this.syncMuteIcon();
      this.syncSalvoModeLabel();
      this.syncSidebarSummary();
      this.syncJetBlueprintPreview();
      this.saveFeedback = { kind: 'ok', text: '本地存档已重置为初始状态。' };
      this.renderSaveModal();
    });
  }
}
