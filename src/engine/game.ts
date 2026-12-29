import type {
  AwacsMessage,
  DailyBriefing,
  DifficultyId,
  EquippedUpgradeEntry,
  FlightLogEntry,
  GameModeState,
  GameModeType,
  HudSnapshot,
  JetId,
  LiveryId,
  MedalDef,
  PickupKind,
  PlayerBuildState,
  RunMedalContext,
  SaveDataV1,
  TheaterId,
  TheaterSpec,
  UpgradeDef,
  UserSettings,
} from '../types';
import { JET_SPECS, getLiveryKey } from '../data/jets';
import { THEATERS, getTheaterById } from '../data/theaters';
import { getActiveSynergies } from '../data/synergies';
import { buildWaveSchedule, type WaveSpawnEvent } from '../data/waves';
import { createSeededRng, getTodayDailyBriefing } from '../data/daily';
import { evaluateRunMedals } from '../data/medals';
import { pickRadioLine, type RadioLine } from '../data/radio';
import { audio, type CannonSoundStyle } from './audio';
import { GameFeelController } from './feel';
import { WeatherSystem } from './weather';
import type { FlightLogRecordExtras } from './storage';
import {
  DIFFICULTY_CONFIGS,
  PLAYFIELD_W,
  type AirdropPromptPayload,
  type BossPartState,
  type BurnZone,
  type CombatRenderContext,
  type CruiseTelegraph,
  type DifficultyConfig,
  type EnemyBullet,
  type EnemyEntity,
  type ExecuteMarkState,
  type Flare,
  type GameCallbacks,
  type HomingMissile,
  type LaserBeam,
  type LockEntry,
  type PickupEntity,
  type PlayerBullet,
  type RunFinishPayload,
  type WarningTelegraph,
} from './combatTypes';
import { CombatVfxSystem } from './combatVfx';
import {
  BASE_SALVO_COOLDOWN,
  applyDailyBuildModifiers,
  computeInitialBuild,
  computeRunGrade,
  rollAirdropChoices,
  rollDroppedPickupKind,
} from './loadoutSystem';
import { CombatInputController } from './inputController';
import {
  stepSignatureOverdrive,
  triggerSignatureOverdriveStart,
  type OverdriveHost,
  type OverdriveState,
} from './overdriveSystem';
import {
  checkBossPhaseTransition,
  createBossEntity,
  createEnemyEntity,
  getBossPartPosition,
  updateBossEntity,
  updateNonBossEnemy,
  type EnemyBehaviorCallbacks,
} from './enemyBehaviors';
import { renderCombatFrame } from './combatRenderer';

export { PLAYFIELD_W };
export type { AirdropPromptPayload, RunFinishPayload, GameCallbacks };

export class SkyfangGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: GameCallbacks;
  private resizeObserver: ResizeObserver | null = null;
  private rafId = 0;
  private lastTs = 0;
  private fpsSmooth = 60;

  // Strict 1:1 uniform pixel scaling metrics
  private uniformScale = 1;
  private worldH = 800;
  private offsetX = 0;

  // Modular subsystems
  private feel = new GameFeelController();
  private weather = new WeatherSystem();
  private vfx = new CombatVfxSystem();
  private input: CombatInputController;
  private settings: UserSettings;

  // Session & Mode state
  private mode: GameModeState = 'title';
  private gameMode: GameModeType = 'campaign';
  private difficulty: DifficultyId = 'standard';
  private jetId: JetId = 'j20';
  private livery: LiveryId = 'standard';
  private saveRef: SaveDataV1;
  private build!: PlayerBuildState;
  private runRng: () => number = Math.random;
  private dailyBriefing: DailyBriefing | null = null;
  private dailyMods = new Set<string>();
  private theaterSequence: TheaterId[] = THEATERS.map((t) => t.id);
  private theaterSeqIdx = 0;
  private bossRushPacksRemaining = 0;

  // Player state
  private px = PLAYFIELD_W / 2;
  private py = 672;
  private pvx = 0;
  private pvy = 0;
  private bankAngle = 0;
  private hitJitter = 0;
  private cannonBarrelToggle = 0;
  private cannonShotSeq = 0;
  private hull = 100;
  private shield = 88;
  private timeSinceHit = 10;
  private hitInvuln = 0;
  private rollTimer = 0;
  private readonly rollDuration = 0.58;
  private flareCooldown = 0;
  private cannonTimer = 0;
  private wingmanFireTimer = 0;
  private ciwsTimer = 0;
  private empTimer = 8;
  private salvoCooldown = 0;
  private salvoCooldownMax = BASE_SALVO_COOLDOWN;
  private overdriveCharge = 0;
  private overdriveTimer = 0;
  private overdriveState: OverdriveState = { pulseTimer: 0, wavesRemaining: 0, durationActive: 6.5 };
  private rapidAmmoTimer = 0;
  private stealthAlpha = 1;
  private shieldFlash = 0;
  private hullFlash = 0;
  private bossEcmJamTimer = 0;
  private ecmJammed = false;
  private rwrThreats: Array<{ angle: number; urgency: number }> = [];
  private autoSalvo = false;

  // Contrails
  private contrailLeft: Array<{ x: number; y: number; alpha: number }> = [];
  private contrailRight: Array<{ x: number; y: number; alpha: number }> = [];

  // Progression, Telemetry & Codex/Medal tracking
  private score = 0;
  private meritRun = 0;
  private combo = 0;
  private comboTimer = 0;
  private maxCombo = 0;
  private grazeCount = 0;
  private kills = 0;
  private bossKillsInRun = 0;
  private bossDamagedPlayer = false;
  private flawlessBossKilled = false;
  private durationSec = 0;
  private timeSec = 0;
  private theaterIndex = 0;
  private waveInTheater = 1;
  private globalWave = 1;
  private endlessMode = false;
  private waveSpawnQueue: WaveSpawnEvent[] = [];
  private waveElapsed = 0;
  private waveTotalEnemies = 1;
  private waveClearedCount = 0;
  private waveTransitionDelay = 0;
  private rerollsLeft = 1;
  private codexKillsDelta: Record<string, number> = {};
  private theatersCleared = new Set<TheaterId>();
  private runUnlockedMedals: MedalDef[] = [];
  private runAwardedMedalIds = new Set<string>();
  private comboMilestonesHit = new Set<number>();
  private lowHullWarned = false;

  // Core combat entities
  private nextId = 1;
  private enemies: EnemyEntity[] = [];
  private playerBullets: PlayerBullet[] = [];
  private missiles: HomingMissile[] = [];
  private enemyBullets: EnemyBullet[] = [];
  private flares: Flare[] = [];
  private warnings: WarningTelegraph[] = [];
  private cruiseTelegraphs: CruiseTelegraph[] = [];
  private lasers: LaserBeam[] = [];
  private pickups: PickupEntity[] = [];
  private burnZones: BurnZone[] = [];
  private locks: LockEntry[] = [];
  private lockScanAccum = 0;
  private radarSweepPhase = 0;
  private executeMark: ExecuteMarkState | null = null;
  private executeMarkCooldown = 1.5;

  // Upgrades & AWACS
  private upgradeCounts = new Map<string, number>();
  private equippedUpgrades: EquippedUpgradeEntry[] = [];
  private pendingAirdropChoices: UpgradeDef[] = [];
  private awacsFeed: AwacsMessage[] = [];
  private awacsSeq = 1;

  // Environment
  private scrollY = 0;
  private hudEmitTimer = 0;
  private lastMusicState: 'hangar' | 'combat' | 'boss' | 'overdrive' = 'hangar';

  constructor(canvas: HTMLCanvasElement, save: SaveDataV1, callbacks: GameCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
    this.saveRef = save;
    this.settings = { ...save.settings };
    this.autoSalvo = save.autoSalvo;
    this.jetId = save.selectedJet;
    this.livery = save.selectedLiveries[this.jetId] ?? 'standard';
    this.difficulty = save.difficulty;
    this.gameMode = save.gameMode;
    this.callbacks = callbacks;

    this.applySettings(save.settings);
    audio.setMuted(save.muted);

    this.resizeCanvas();
    this.px = PLAYFIELD_W / 2;
    this.py = this.worldH - 124;

    this.vfx.initClouds(this.worldH);
    this.weather.configure(THEATERS[0].weatherType, PLAYFIELD_W, this.worldH);
    this.build = computeInitialBuild(this.jetId, this.saveRef, this.difficulty);
    this.hull = this.build.maxHull;
    this.shield = this.build.maxShield;

    this.input = new CombatInputController(this.canvas, {
      getMode: () => this.mode,
      toLogical: (cx, cy) => {
        const rect = this.canvas.getBoundingClientRect();
        const s = this.uniformScale || rect.width / PLAYFIELD_W || 1;
        return { x: (cx - rect.left) / s - this.offsetX, y: (cy - rect.top) / s };
      },
      onBarrelRoll: () => {
        this.triggerBarrelRoll();
      },
      onMissileSalvo: () => {
        this.triggerMissileSalvo();
      },
      onOverdrive: () => {
        this.triggerOverdriveManual();
      },
      onTogglePause: () => this.togglePause(),
      onToggleAutoSalvo: () => {
        this.autoSalvo = !this.autoSalvo;
        this.emitHud(true);
      },
      onAirdropPick: (idx) => this.pickAirdropUpgrade(idx),
      onAirdropReroll: () => {
        this.rerollAirdrop();
      },
      onTouchDelta: (dx, dy) => {
        this.px = Math.max(28, Math.min(PLAYFIELD_W - 28, this.px + dx * 1.15));
        this.py = Math.max(60, Math.min(this.worldH - 44, this.py + dy * 1.15));
        this.pvx = dx * 28;
      },
    });
    this.input.resetTarget(this.px, this.py);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
      this.resizeObserver.observe(this.canvas);
    }

    this.pushAwacs('AWACS 天眼', 'CH-01 战术总频', 'info', '战术数据链已连通。请选定座机准备升空截击。');
    audio.setMusicState('hangar');
  }

  public syncSave(save: SaveDataV1): void {
    this.saveRef = save;
    this.autoSalvo = save.autoSalvo;
    this.applySettings(save.settings);
    audio.setMuted(save.muted);

    if (this.mode === 'title') {
      this.jetId = save.selectedJet;
      this.livery = save.selectedLiveries[this.jetId] ?? 'standard';
      this.difficulty = save.difficulty;
      this.gameMode = save.gameMode;
      this.build = computeInitialBuild(this.jetId, save, this.difficulty);
      this.hull = this.build.maxHull;
      this.shield = this.build.maxShield;
      this.emitHud(true);
    }
  }

  public applySettings(settings: UserSettings): void {
    this.settings = { ...settings };
    this.feel.applySettings(this.settings);
    audio.applySettings(this.settings);
  }

  public setAutoSalvo(enabled: boolean): void {
    this.autoSalvo = enabled;
    this.emitHud(true);
  }

  public getMode(): GameModeState {
    return this.mode;
  }

  public startLoop(): void {
    if (this.rafId) return;
    this.lastTs = performance.now();
    const tick = (ts: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.fpsSmooth = this.fpsSmooth * 0.9 + (1 / rawDt) * 0.1;

      this.update(rawDt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.resizeObserver?.disconnect();
    this.input.destroy();
  }

  public resizeCanvas(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const minLandscapeWorldH = 520;
    const widthScale = rect.width / PLAYFIELD_W;
    if (rect.height / widthScale < minLandscapeWorldH) {
      this.uniformScale = rect.height / minLandscapeWorldH;
      this.worldH = minLandscapeWorldH;
      this.offsetX = Math.max(0, (rect.width / this.uniformScale - PLAYFIELD_W) / 2);
    } else {
      this.uniformScale = widthScale;
      this.worldH = Math.max(480, rect.height / this.uniformScale);
      this.offsetX = 0;
    }
    const s = dpr * this.uniformScale;
    this.ctx.setTransform(s, 0, 0, s, this.offsetX * s, 0);

    this.py = Math.max(66, Math.min(this.worldH - 44, this.py));
  }

  private getDifficultyConfig(): DifficultyConfig {
    return DIFFICULTY_CONFIGS[this.difficulty] ?? DIFFICULTY_CONFIGS.standard;
  }

  private getActiveTheater(): TheaterSpec {
    const id = this.theaterSequence[this.theaterSeqIdx % this.theaterSequence.length] ?? 'ocean';
    return getTheaterById(id);
  }

  private hasSynergy(id: string): boolean {
    return this.build.activeSynergies.includes(id);
  }

  public startNewSortie(
    jetId: JetId,
    save: SaveDataV1,
    options?: { gameMode?: GameModeType; difficulty?: DifficultyId; livery?: LiveryId },
  ): void {
    audio.unlock();
    this.resizeCanvas();
    this.saveRef = save;
    this.applySettings(save.settings);
    audio.setMuted(save.muted);

    this.jetId = jetId;
    this.gameMode = options?.gameMode ?? save.gameMode ?? 'campaign';
    this.difficulty = options?.difficulty ?? save.difficulty ?? 'standard';
    this.livery = options?.livery ?? save.selectedLiveries[jetId] ?? 'standard';
    this.autoSalvo = save.autoSalvo;

    this.dailyBriefing = null;
    this.dailyMods.clear();
    this.bossRushPacksRemaining = 0;
    this.endlessMode = this.gameMode === 'endless';

    if (this.gameMode === 'daily') {
      const briefing = getTodayDailyBriefing();
      this.dailyBriefing = briefing;
      this.runRng = createSeededRng(briefing.seed);
      this.theaterSequence = [...briefing.theaterOrder];
      for (const m of briefing.modifiers) this.dailyMods.add(m.id);
    } else {
      this.runRng = Math.random;
      this.theaterSequence = THEATERS.map((t) => t.id);
    }

    this.build = computeInitialBuild(jetId, save, this.difficulty);
    this.salvoCooldownMax = applyDailyBuildModifiers(this.build, this.dailyMods).salvoCooldownMax;

    this.feel.reset();
    this.px = PLAYFIELD_W / 2;
    this.py = this.worldH - 124;
    this.input.resetTarget(this.px, this.py);
    this.pvx = 0;
    this.pvy = 0;
    this.bankAngle = 0;
    this.hitJitter = 0;
    this.cannonBarrelToggle = 0;
    this.cannonShotSeq = 0;
    this.hull = this.build.maxHull;
    this.shield = this.build.maxShield;
    this.timeSinceHit = 10;
    this.hitInvuln = 0;
    this.rollTimer = 0;
    this.flareCooldown = 0;
    this.cannonTimer = 0;
    this.wingmanFireTimer = 0;
    this.ciwsTimer = 0;
    this.empTimer = 6;
    this.salvoCooldown = 0;
    this.overdriveCharge = 0;
    this.overdriveTimer = 0;
    this.overdriveState = { pulseTimer: 0, wavesRemaining: 0, durationActive: this.build.overdriveDuration };
    this.rapidAmmoTimer = 0;
    this.stealthAlpha = 1;
    this.shieldFlash = 0;
    this.hullFlash = 0;
    this.bossEcmJamTimer = 0;
    this.ecmJammed = false;
    this.rwrThreats = [];

    this.score = 0;
    this.meritRun = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.grazeCount = 0;
    this.kills = 0;
    this.bossKillsInRun = 0;
    this.bossDamagedPlayer = false;
    this.flawlessBossKilled = false;
    this.durationSec = 0;
    this.theaterSeqIdx = 0;
    const firstTheater = this.getActiveTheater();
    this.theaterIndex = firstTheater.index;
    this.waveInTheater = this.gameMode === 'boss_rush' ? 5 : 1;
    this.globalWave = 1;
    this.waveTransitionDelay = 0;
    this.rerollsLeft = 1 + (save.hangar.rerolls ?? 0);
    this.codexKillsDelta = {};
    this.theatersCleared.clear();
    this.runUnlockedMedals = [];
    this.runAwardedMedalIds.clear();
    this.comboMilestonesHit.clear();
    this.lowHullWarned = false;

    this.clearCombatEntities();
    this.upgradeCounts.clear();
    this.equippedUpgrades = [];
    this.pendingAirdropChoices = [];
    this.awacsFeed = [];

    this.weather.configure(firstTheater.weatherType, PLAYFIELD_W, this.worldH);
    this.pushRadio(pickRadioLine('sortie_start', jetId));

    if (this.gameMode === 'daily' && this.dailyBriefing) {
      this.pushRadio(pickRadioLine('daily_start'));
      this.feel.pushBanner(
        `DAILY BRIEFING · ${this.dailyBriefing.dateKey}`,
        this.dailyBriefing.operationCode,
        this.dailyBriefing.modifiers.map((m) => m.name).join(' / '),
        'amber',
        3.5,
      );
    } else if (this.gameMode === 'boss_rush') {
      this.pushRadio(pickRadioLine('boss_rush_start'));
      this.feel.pushBanner(
        'OPERATION DECAPITATION · 6 BOSSES',
        '联队斩首行动 · 战前整备',
        '连续选装 4 项战术模块，随后迎战全部六大战区旗舰',
        'alert',
        3.5,
      );
      this.bossRushPacksRemaining = 4;
      this.syncMusicState();
      this.openAirdropSelection(true);
      return;
    } else if (this.gameMode === 'endless') {
      this.feel.pushBanner(
        'ENDLESS INTERCEPT · +35% MERIT',
        '无尽防空巡航启动',
        `${firstTheater.code} · ${firstTheater.name}`,
        'hud',
        3.2,
      );
    }

    this.mode = 'playing';
    this.setupWave(this.theaterSeqIdx, this.waveInTheater, this.globalWave);
    this.syncMusicState();
    this.emitHud(true);
  }

  private clearCombatEntities(): void {
    this.vfx.clearCombat();
    this.enemies = [];
    this.playerBullets = [];
    this.missiles = [];
    this.enemyBullets = [];
    this.flares = [];
    this.warnings = [];
    this.cruiseTelegraphs = [];
    this.lasers = [];
    this.pickups = [];
    this.burnZones = [];
    this.locks = [];
    this.contrailLeft = [];
    this.contrailRight = [];
    this.executeMark = null;
  }

  public continueEndlessMode(): void {
    if (this.mode !== 'campaign_clear') return;
    this.endlessMode = true;
    this.globalWave += 1;
    this.theaterSequence = THEATERS.map((t) => t.id);
    this.theaterSeqIdx = (this.theaterSeqIdx + 1) % this.theaterSequence.length;
    this.waveInTheater = 1;
    this.shield = this.build.maxShield;
    this.hull = Math.min(this.build.maxHull, this.hull + Math.round(this.build.maxHull * 0.35));
    this.mode = 'playing';
    this.pushAwacs(
      'AWACS 天眼',
      'CH-01 战术总频',
      'ace',
      '已切入【无尽王牌模式】！敌军精锐源源不绝，军工超频全面开放！',
    );
    this.feel.pushBanner(
      'ENDLESS PROTOCOL ACTIVE',
      '切入无尽深空巡航',
      '敌军强度持续攀升 · 功勋收益 +35%',
      'hud',
      3.0,
    );
    this.setupWave(this.theaterSeqIdx, this.waveInTheater, this.globalWave);
    this.syncMusicState();
    this.emitHud(true);
  }

  public getAbortSummary(): {
    meritEarned: number;
    score: number;
    wave: number;
    kills: number;
    grazeCount: number;
    bossKills: number;
    codexKillsDelta: Record<string, number>;
  } {
    return {
      meritEarned: Math.round(this.meritRun),
      score: this.score,
      wave: this.globalWave,
      kills: this.kills,
      grazeCount: this.grazeCount,
      bossKills: this.bossKillsInRun,
      codexKillsDelta: { ...this.codexKillsDelta },
    };
  }

  public returnToTitle(): void {
    this.mode = 'title';
    this.jetId = this.saveRef.selectedJet;
    this.livery = this.saveRef.selectedLiveries[this.jetId] ?? 'standard';
    this.difficulty = this.saveRef.difficulty;
    this.gameMode = this.saveRef.gameMode;
    this.build = computeInitialBuild(this.jetId, this.saveRef, this.difficulty);
    this.hull = this.build.maxHull;
    this.shield = this.build.maxShield;
    this.timeSinceHit = 10;
    this.hitInvuln = 0;
    this.rollTimer = 0;
    this.flareCooldown = 0;
    this.salvoCooldown = 0;
    this.overdriveCharge = 0;
    this.overdriveTimer = 0;
    this.rapidAmmoTimer = 0;
    this.stealthAlpha = 1;
    this.shieldFlash = 0;
    this.hullFlash = 0;
    this.bossEcmJamTimer = 0;
    this.ecmJammed = false;
    this.rwrThreats = [];
    this.bossRushPacksRemaining = 0;

    this.score = 0;
    this.meritRun = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.grazeCount = 0;
    this.kills = 0;
    this.bossKillsInRun = 0;
    this.durationSec = 0;
    this.theaterSequence = THEATERS.map((t) => t.id);
    this.theaterSeqIdx = 0;
    this.theaterIndex = 0;
    this.waveInTheater = 1;
    this.globalWave = 1;
    this.endlessMode = false;
    this.waveSpawnQueue = [];
    this.waveClearedCount = 0;
    this.waveTotalEnemies = 1;
    this.waveTransitionDelay = 0;
    this.codexKillsDelta = {};

    this.feel.reset();
    this.weather.configure(THEATERS[0].weatherType, PLAYFIELD_W, this.worldH);
    this.clearCombatEntities();
    this.upgradeCounts.clear();
    this.equippedUpgrades = [];
    this.pendingAirdropChoices = [];
    this.awacsFeed = [];
    this.pushAwacs('AWACS 天眼', 'CH-01 战术总频', 'info', '已返航基地机库待命，功勋与武装配置已同步。');
    this.syncMusicState();
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.emitHud(true);
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      this.emitHud(true);
    }
  }

  public triggerMissileSalvo(): boolean {
    if (this.mode !== 'playing' || this.salvoCooldown > 0) return false;

    const readyLocks = this.locks.filter((l) => l.progress >= 1);
    if (readyLocks.length === 0) {
      if (this.enemies.length === 0) return false;
      const targets = this.collectValidTargets().slice(0, Math.min(4, this.build.maxLocks));
      if (targets.length === 0) return false;
      this.launchMissilesAt(targets);
      return true;
    }

    this.launchMissilesAt(readyLocks.map((l) => ({ enemyId: l.enemyId, partId: l.partId })));
    this.locks = [];
    return true;
  }

  public triggerBarrelRoll(): boolean {
    if (this.mode !== 'playing' || this.flareCooldown > 0 || this.rollTimer > 0) return false;

    this.rollTimer = this.rollDuration;
    this.flareCooldown = this.build.flareCooldown;
    audio.playFlareRoll();

    const count = 8 + this.build.flareBlastLevel * 2;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2);
      this.flares.push({
        id: this.nextId++,
        x: this.px + side * (10 + tier * 2),
        y: this.py + 18 + tier * 4,
        vx: side * (88 + tier * 24) + (Math.random() - 0.5) * 22,
        vy: 108 + tier * 24 + Math.random() * 30,
        life: 1.45,
        maxLife: 1.45,
        smokeAccum: 0,
        blastPending: this.build.flareBlastLevel > 0,
      });
    }

    let deflected = 0;
    for (const eb of this.enemyBullets) {
      if (eb.kind === 'missile' && this.flares.length > 0) {
        const flare = this.flares[Math.floor(Math.random() * this.flares.length)];
        eb.luredByFlareId = flare.id;
        deflected += 1;
      }
    }
    if (deflected > 0) {
      this.addScore(deflected * 120);
      this.feel.spawnCallout(this.px, this.py - 34, `FLARE ×${deflected}`, '#ffd078', 1, 0.7);
      this.pushAwacs(
        'AWACS 天眼',
        'CH-01 战术总频',
        'info',
        `红外热焰弹成功诱偏 ${deflected} 枚敌方来袭导弹！`,
      );
    }

    if (this.hasSynergy('syn_thermal_emp')) {
      this.triggerEmpShockwave(240, true);
      this.feel.spawnCallout(this.px, this.py - 46, 'THERMAL EMP', '#ff9f4d', 1.15, 0.85);
    }

    this.emitHud(true);
    return true;
  }

  public triggerOverdriveManual(): boolean {
    if (this.mode !== 'playing' || this.overdriveTimer > 0 || this.overdriveCharge < 100) {
      return false;
    }
    this.activateOverdrive();
    return true;
  }

  public pickAirdropUpgrade(index: number): void {
    if (this.mode !== 'airdrop') return;
    const def = this.pendingAirdropChoices[index];
    if (!def) return;

    const prevMaxHull = this.build.maxHull;
    const prevMaxShield = this.build.maxShield;
    def.apply(this.build);

    this.hull =
      this.build.maxHull > prevMaxHull
        ? Math.min(this.build.maxHull, this.hull + (this.build.maxHull - prevMaxHull) + 12)
        : Math.min(this.build.maxHull, this.hull);
    this.shield =
      this.build.maxShield > prevMaxShield
        ? Math.min(this.build.maxShield, this.shield + (this.build.maxShield - prevMaxShield))
        : Math.min(this.build.maxShield, this.shield);
    this.hull = Math.min(this.build.maxHull, this.hull + 10);
    this.shield = this.build.maxShield;

    const nextCount = (this.upgradeCounts.get(def.id) ?? 0) + 1;
    this.upgradeCounts.set(def.id, nextCount);
    const existing = this.equippedUpgrades.find((e) => e.id === def.id);
    if (existing) {
      existing.count = nextCount;
    } else {
      this.equippedUpgrades.push({
        id: def.id,
        name: def.name,
        count: nextCount,
        rarity: def.rarity,
        icon: def.icon,
      });
    }

    audio.playUpgradeConfirm();
    this.pushAwacs('地勤整备', 'CH-03 后勤空投', 'info', `战术模块【${def.name}】挂载完成！`);
    this.pendingAirdropChoices = [];

    const prevSyns = new Set(this.build.activeSynergies);
    const activeDefs = getActiveSynergies(this.upgradeCounts);
    this.build.activeSynergies = activeDefs.map((s) => s.id);
    for (const syn of activeDefs) {
      if (!prevSyns.has(syn.id)) {
        audio.playSynergyActivate();
        this.pushRadio(pickRadioLine('synergy_online', syn.id));
        this.feel.pushBanner(`SYNERGY ONLINE · ${syn.code}`, syn.name, syn.summary, 'synergy', 3.4);
        this.callbacks.onSynergyUnlocked?.(syn);
      }
    }

    this.checkMidRunMedals();
    this.continueAfterAirdropChoice();
    this.emitHud(true);
  }

  public rerollAirdrop(): boolean {
    if (this.mode !== 'airdrop' || this.rerollsLeft <= 0) return false;
    this.rerollsLeft -= 1;
    audio.playUiClick();
    const excludeIds = new Set(this.pendingAirdropChoices.map((u) => u.id));
    this.openAirdropSelection(this.bossRushPacksRemaining > 0, excludeIds);
    return true;
  }

  public pickFieldRepairFallback(): void {
    if (this.mode !== 'airdrop') return;
    const healAmt = Math.max(30, Math.round(this.build.maxHull * 0.35));
    this.hull = Math.min(this.build.maxHull, this.hull + healAmt);
    this.shield = this.build.maxShield;
    this.addOverdriveCharge(15);
    audio.playPickup('repair');
    this.feel.spawnCallout(this.px, this.py - 32, `+${healAmt} HULL`, '#5ee09b', 1.1, 0.85);
    this.pushAwacs(
      '地勤整备',
      'CH-03 后勤空投',
      'info',
      `执行战地紧急抢修：修复 ${healAmt} 点装甲、护盾满充并补充超载能量！`,
    );
    this.pendingAirdropChoices = [];
    this.continueAfterAirdropChoice();
    this.emitHud(true);
  }

  private continueAfterAirdropChoice(): void {
    if (this.bossRushPacksRemaining > 0) {
      this.bossRushPacksRemaining -= 1;
      if (this.bossRushPacksRemaining > 0) {
        this.openAirdropSelection(true);
        return;
      }
      this.mode = 'playing';
      this.setupWave(this.theaterSeqIdx, 5, this.globalWave);
      this.syncMusicState();
      return;
    }

    this.globalWave += 1;
    if (this.gameMode === 'boss_rush') {
      this.theaterSeqIdx += 1;
      this.waveInTheater = 5;
    } else if (this.waveInTheater >= 5) {
      this.waveInTheater = 1;
      this.theaterSeqIdx = (this.theaterSeqIdx + 1) % this.theaterSequence.length;
    } else {
      this.waveInTheater += 1;
    }

    this.mode = 'playing';
    this.setupWave(this.theaterSeqIdx, this.waveInTheater, this.globalWave);
    this.syncMusicState();
  }

  private setupWave(theaterSeqIdx: number, waveInTheater: number, globalWave: number): void {
    const theater = getTheaterById(
      this.theaterSequence[theaterSeqIdx % this.theaterSequence.length] ?? 'ocean',
    );
    const prevTheaterIdx = this.theaterIndex;
    this.theaterIndex = theater.index;

    if (prevTheaterIdx !== theater.index || globalWave === 1) {
      this.weather.configure(theater.weatherType, PLAYFIELD_W, this.worldH);
    }

    this.waveSpawnQueue = [];
    this.waveElapsed = 0;
    this.waveClearedCount = 0;
    this.warnings = [];
    this.cruiseTelegraphs = [];
    this.lasers = [];

    if (waveInTheater === 5) {
      this.waveTotalEnemies = 1;
      this.bossDamagedPlayer = false;
      this.enemies.push(
        createBossEntity(
          theater,
          this.nextId++,
          globalWave,
          this.endlessMode,
          this.getDifficultyConfig(),
          this.gameMode === 'boss_rush',
        ),
      );
      audio.playBossAlert();
      this.pushRadio(pickRadioLine('boss_intro', theater.boss.id));
      this.feel.pushBanner(
        `WARNING · ${theater.boss.codename}`,
        theater.boss.name,
        '优先拆解外翼火力节点 · 注意阶段切换与激光预警',
        'alert',
        3.6,
      );
      this.syncMusicState();
      return;
    }

    const schedule = buildWaveSchedule(
      theater.id,
      waveInTheater,
      globalWave,
      this.difficulty,
      this.runRng,
      Array.from(this.dailyMods),
    );
    this.waveSpawnQueue = schedule.events;
    this.waveTotalEnemies = Math.max(1, schedule.totalCount);

    if (waveInTheater === 1) {
      this.pushRadio(pickRadioLine('theater_enter', theater.id));
      this.feel.pushBanner(
        `${theater.code} · ${theater.altitude}`,
        theater.name,
        `${theater.envHazardLabel} · ${schedule.formationTitle}`,
        'hud',
        3.2,
      );
    } else {
      const firstTag = schedule.events.find((e) => e.formationTag)?.formationTag;
      this.pushRadio(pickRadioLine('wave_formation', firstTag));
      if (waveInTheater === 3) {
        this.feel.pushBanner(
          `WAVE ${waveInTheater}/5 · MID-BOSS`,
          schedule.formationTitle,
          '敌方中队指挥旗舰率护卫编队切入',
          'amber',
          2.8,
        );
      }
    }
    this.syncMusicState();
  }

  private update(realDt: number): void {
    this.timeSec += realDt;
    if (this.mode === 'paused') return;

    const scrollBoost = this.mode === 'playing' && this.overdriveTimer > 0 ? 1.4 : 1;
    const simDt = this.feel.step(realDt, 1);
    const envDt = this.mode === 'playing' ? simDt : realDt;

    this.scrollY += 94 * scrollBoost * envDt;
    this.vfx.updateClouds(envDt, scrollBoost, this.worldH);
    this.weather.update(envDt, this.worldH);

    if (this.mode !== 'playing') return;

    const dt = simDt;
    const jet = JET_SPECS[this.jetId];
    const enemyDt =
      this.overdriveTimer > 0 && jet.overdriveId === 'ghost_bullet_time' ? dt * 0.52 : dt;

    this.durationSec += dt;
    this.radarSweepPhase = (this.radarSweepPhase + dt * 2.4) % (Math.PI * 2);

    if (this.hitJitter > 0) this.hitJitter = Math.max(0, this.hitJitter - dt * 4.5);
    if (this.shieldFlash > 0) this.shieldFlash = Math.max(0, this.shieldFlash - dt * 4.5);
    if (this.hullFlash > 0) this.hullFlash = Math.max(0, this.hullFlash - dt * 2.8);
    if (this.hitInvuln > 0) this.hitInvuln = Math.max(0, this.hitInvuln - dt);
    if (this.rollTimer > 0) this.rollTimer = Math.max(0, this.rollTimer - dt);
    if (this.flareCooldown > 0) this.flareCooldown = Math.max(0, this.flareCooldown - dt);
    if (this.salvoCooldown > 0) this.salvoCooldown = Math.max(0, this.salvoCooldown - dt);
    if (this.rapidAmmoTimer > 0) this.rapidAmmoTimer = Math.max(0, this.rapidAmmoTimer - dt);
    if (this.bossEcmJamTimer > 0) this.bossEcmJamTimer = Math.max(0, this.bossEcmJamTimer - dt);

    if (this.overdriveTimer <= 0 && this.overdriveCharge >= 100) {
      this.activateOverdrive();
    }
    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
      this.overdriveCharge =
        (this.overdriveTimer / Math.max(0.1, this.overdriveState.durationActive)) * 100;
      stepSignatureOverdrive(jet, dt, this.overdriveState, this.createOverdriveHost());
      if (this.overdriveTimer <= 0) {
        this.overdriveCharge = 0;
        this.stealthAlpha = 1;
        this.syncMusicState();
      }
    } else {
      this.stealthAlpha = Math.min(1, this.stealthAlpha + dt * 3);
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this.timeSinceHit += dt;
    if (this.timeSinceHit >= this.build.shieldRegenDelay && this.shield < this.build.maxShield) {
      this.shield = Math.min(this.build.maxShield, this.shield + this.build.shieldRegenRate * dt);
    }

    this.ecmJammed = this.bossEcmJamTimer > 0 || this.enemies.some((e) => e.kind === 'ew_jammer');

    const mv = {
      px: this.px,
      py: this.py,
      pvx: this.pvx,
      pvy: this.pvy,
      bankAngle: this.bankAngle,
      contrailLeft: this.contrailLeft,
      contrailRight: this.contrailRight,
    };
    this.input.stepMovement(
      dt,
      this.worldH,
      this.jetId,
      this.build.moveSpeed,
      this.overdriveTimer > 0,
      mv,
    );
    this.px = mv.px;
    this.py = mv.py;
    this.pvx = mv.pvx;
    this.pvy = mv.pvy;
    this.bankAngle = mv.bankAngle;

    this.updateWeaponsAndSystems(dt);
    this.updateExecuteMark(dt);
    this.updateWaveSpawner(enemyDt);
    this.updateRadarLocks(dt);
    this.updateAegisLinks();
    this.updateEnemies(enemyDt);
    this.updateBurnZones(enemyDt);
    this.updateMissiles(dt);
    this.updateProjectiles(dt, enemyDt);
    this.updatePickups(dt);
    this.updateFlares(dt);
    this.updateWarningsAndLasers(enemyDt);
    this.updateRwrWarnings();
    this.vfx.update(dt);

    this.hudEmitTimer += realDt;
    if (this.hudEmitTimer >= 0.08) {
      this.hudEmitTimer = 0;
      this.emitHud(false);
    }
  }

  private getEffectiveEwAuraRadius(): number {
    if (this.overdriveTimer > 0 && JET_SPECS[this.jetId].overdriveId === 'ew_domain') {
      return Math.max(360, this.build.ewSlowRadius + 220);
    }
    return this.build.ewSlowRadius;
  }

  private createOverdriveHost(): OverdriveHost {
    return {
      px: this.px,
      py: this.py,
      worldH: this.worldH,
      build: this.build,
      enemies: this.enemies,
      enemyBullets: this.enemyBullets,
      flares: this.flares,
      vfx: this.vfx,
      nextId: () => this.nextId++,
      setStealthAlpha: (a) => {
        this.stealthAlpha = a;
      },
      restoreShield: (amt) => {
        this.shield = Math.min(this.build.maxShield, this.shield + amt);
      },
      addScore: (base) => this.addScore(base),
      collectValidTargets: () => this.collectValidTargets(),
      launchMissilesAt: (targets, skipCd) => this.launchMissilesAt(targets, skipCd),
      spawnHomingMissile: (x, y, ang, eid, pid, dmg, spd, mini) =>
        this.spawnHomingMissile(x, y, ang, eid, pid, dmg, spd, mini),
      triggerEmpShockwave: (r, burn) => this.triggerEmpShockwave(r, burn),
      damageEnemy: (en, dmg, part, crit) => this.damageEnemy(en, dmg, part, crit),
      damageEnemiesInRadius: (x, y, r, dmg) => this.damageEnemiesInRadius(x, y, r, dmg),
    };
  }

  private activateOverdrive(): void {
    const jet = JET_SPECS[this.jetId];
    const hasResonance = this.hasSynergy('syn_resonance_drive');
    const duration = this.build.overdriveDuration * (hasResonance ? 1.4 : 1);

    this.overdriveTimer = duration;
    this.overdriveCharge = 100;
    this.salvoCooldown = 0;
    if (hasResonance) {
      this.shield = Math.min(this.build.maxShield, this.shield + this.build.maxShield * 0.35);
    }

    audio.playOverdriveActivate();
    this.syncMusicState();
    this.feel.feedback('medium');
    this.pushRadio(pickRadioLine('overdrive', jet.overdriveId));
    this.feel.pushBanner(`OVERDRIVE · ${jet.code}`, jet.overdriveName, jet.overdriveDesc, 'amber', 2.6);

    this.overdriveState = triggerSignatureOverdriveStart(jet, duration, this.createOverdriveHost());
    this.emitHud(true);
  }

  private updateWeaponsAndSystems(dt: number): void {
    const jet = JET_SPECS[this.jetId];
    const odActive = this.overdriveTimer > 0;
    const rapidMul = this.rapidAmmoTimer > 0 ? 1.45 : 1;
    const overdriveRateMul =
      odActive && jet.overdriveId === 'cobra_frenzy' ? 2.0 : odActive ? 1.32 : 1;
    const forceCrit =
      odActive && (jet.overdriveId === 'cobra_frenzy' || jet.overdriveId === 'ghost_bullet_time');
    const critMultBonus = odActive && jet.overdriveId === 'ghost_bullet_time' ? 0.55 : 0;

    // 1. Primary Cannon (all 7 weaponStyles + flank cannons + Broadside Storm)
    this.cannonTimer -= dt;
    if (this.cannonTimer <= 0) {
      const totalBarrels = this.build.cannonSpread;
      const roundsThisPulse = Math.max(1, Math.ceil(totalBarrels / 2));
      const pulseScale = totalBarrels / roundsThisPulse;
      this.cannonTimer = 1 / (this.build.cannonRate * overdriveRateMul * rapidMul * pulseScale);

      this.cannonBarrelToggle = (this.cannonBarrelToggle + 1) % 2;
      this.cannonShotSeq += 1;

      const style = jet.weaponStyle;
      const speed =
        style === 'tls_beam'
          ? 1260
          : style === 'twin_laser'
            ? 1220
            : style === 'rail_dart'
              ? 1180
              : style === 'ew_pulse'
                ? 980
                : style === 'cluster_cannon'
                  ? 860
                  : 920 + this.build.piercingLevel * 100;

      const muzzleCol =
        style === 'tls_beam'
          ? 'rgba(255, 86, 102, 0.85)'
          : style === 'twin_laser'
            ? 'rgba(92, 240, 214, 0.85)'
            : style === 'ew_pulse'
              ? 'rgba(110, 212, 255, 0.85)'
              : undefined;

      for (let i = 0; i < roundsThisPulse; i++) {
        const slotIndex = (i * 2 + this.cannonBarrelToggle) % totalBarrels;
        const norm = totalBarrels === 1 ? 0 : slotIndex - (totalBarrels - 1) / 2;
        const gunX = this.px + norm * 9.5 + (Math.random() - 0.5) * 1.6;
        const gunY = this.py - 20 - Math.random() * 4;
        const fan = totalBarrels > 2 ? norm * 0.026 : 0;
        const spreadJitter =
          style === 'autocannon' || style === 'heavy_vulcan'
            ? (Math.random() - 0.5) * 0.048
            : (Math.random() - 0.5) * 0.018;
        const angle = -Math.PI / 2 + fan + spreadJitter;

        const crit = forceCrit || Math.random() < this.build.critChance;
        const dmg = this.build.cannonDamage * (crit ? this.build.critMultiplier + critMultBonus : 1);

        this.playerBullets.push({
          x: gunX,
          y: gunY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          damage: dmg,
          pierceLeft: this.build.piercingLevel,
          crit,
          weaponStyle: style,
          splashRadius: style === 'cluster_cannon' ? 34 : 0,
          life: 2.0,
          hitIds: new Set(),
        });
        this.vfx.addMuzzleFlash(gunX, gunY - 2, crit ? 14 : 10.5, muzzleCol);
      }

      if (style === 'tls_beam' && this.cannonShotSeq % 4 === 0 && this.enemies.length > 0) {
        const nearest = this.findNearestEnemy(this.px, this.py, 560);
        for (const side of [-1, 1]) {
          const ang = -Math.PI / 2 + side * 0.34;
          this.playerBullets.push({
            x: this.px + side * 14,
            y: this.py - 12,
            vx: Math.cos(ang) * 760,
            vy: Math.sin(ang) * 760,
            damage: this.build.cannonDamage * 0.65,
            pierceLeft: 0,
            crit: Math.random() < this.build.critChance,
            weaponStyle: 'tls_beam',
            isMicroDart: true,
            homingTargetId: nearest?.id,
            life: 1.8,
            hitIds: new Set(),
          });
        }
      }

      const hasBroadside = this.hasSynergy('syn_broadside_storm');
      if (this.build.flankCannons > 0 || hasBroadside) {
        const flankAngles = hasBroadside
          ? [-0.314, 0.314, ...(this.build.flankCannons >= 2 ? [-0.52, 0.52] : [])]
          : this.build.flankCannons >= 2
            ? [-0.32, 0.32, -0.52, 0.52]
            : [-0.4, 0.4];

        if (this.cannonShotSeq % 2 === 0 || hasBroadside) {
          for (const fa of flankAngles) {
            const ang = -Math.PI / 2 + fa;
            const crit = forceCrit || Math.random() < this.build.critChance;
            const flankDmg =
              this.build.cannonDamage *
              (hasBroadside ? 0.85 : 0.72) *
              (crit ? this.build.critMultiplier + critMultBonus : 1);
            this.playerBullets.push({
              x: this.px + Math.sign(fa) * 18,
              y: this.py - 8,
              vx: Math.cos(ang) * (speed * 0.94),
              vy: Math.sin(ang) * (speed * 0.94),
              damage: flankDmg,
              pierceLeft: this.build.piercingLevel + (hasBroadside ? 1 : 0),
              crit,
              weaponStyle: style,
              isFlank: true,
              life: 1.8,
              hitIds: new Set(),
            });
          }
        }
      }

      if (Math.random() < 0.38 && (style === 'autocannon' || style === 'heavy_vulcan')) {
        const side = this.cannonBarrelToggle === 0 ? -1 : 1;
        this.vfx.addParticle({
          x: this.px + side * 9,
          y: this.py - 18,
          vx: side * (8 + Math.random() * 14),
          vy: 52 + Math.random() * 24,
          size: 2.6,
          endSize: 8.5,
          life: 0.22,
          maxLife: 0.22,
          color: 'rgba(208, 214, 222, 0.22)',
          kind: 'missile_smoke',
        });
      }

      const soundStyle: CannonSoundStyle =
        style === 'twin_laser' || style === 'tls_beam' || style === 'ew_pulse'
          ? 'laser'
          : style === 'heavy_vulcan' ||
              style === 'rail_dart' ||
              style === 'cluster_cannon' ||
              this.build.piercingLevel > 0
            ? 'heavy'
            : 'normal';
      audio.playCannon(soundStyle);
    }

    // 2. AI Stealth Wingmen
    if (this.build.wingmanCount > 0) {
      const b21Od = odActive && jet.overdriveId === 'carpet_barrage';
      const wmRateMul = (b21Od ? 2.0 : odActive ? 1.35 : 1) * rapidMul;
      const wmDmgMul = this.build.wingmanDamageMult * (b21Od ? 1.6 : 1);
      this.wingmanFireTimer -= dt;
      if (this.wingmanFireTimer <= 0) {
        this.wingmanFireTimer = 0.26 / wmRateMul;
        const targetPos = this.hasSynergy('syn_swarm_link') ? this.findPriorityTargetPos() : null;
        for (const wp of this.getWingmanPositions()) {
          let ang = -Math.PI / 2 + (Math.random() - 0.5) * 0.03;
          if (targetPos) {
            const desired = Math.atan2(targetPos.y - wp.y, targetPos.x - wp.x);
            ang = -Math.PI / 2 + Math.max(-0.42, Math.min(0.42, desired + Math.PI / 2));
          }
          this.playerBullets.push({
            x: wp.x,
            y: wp.y - 12,
            vx: Math.cos(ang) * 860,
            vy: Math.sin(ang) * 860,
            damage: this.build.cannonDamage * 0.65 * wmDmgMul,
            pierceLeft: 0,
            crit: false,
            weaponStyle: jet.weaponStyle,
            isWingman: true,
            life: 1.8,
            hitIds: new Set(),
          });
        }
        audio.playCannon('wingman');
      }
    }

    // 3. CIWS Point-Defense + Synergy LINK-05 Iron Dome
    if (this.build.ciwsLevel > 0) {
      this.ciwsTimer -= dt;
      if (this.ciwsTimer <= 0) {
        const range = 124 + this.build.ciwsLevel * 28;
        let bestIdx = -1;
        let bestScore = Infinity;
        for (let i = 0; i < this.enemyBullets.length; i++) {
          const eb = this.enemyBullets[i];
          const d = Math.hypot(eb.x - this.px, eb.y - this.py);
          if (d <= range) {
            const weight = eb.kind === 'missile' ? d * 0.42 : d;
            if (weight < bestScore) {
              bestScore = weight;
              bestIdx = i;
            }
          }
        }
        if (bestIdx >= 0) {
          const target = this.enemyBullets[bestIdx];
          this.enemyBullets.splice(bestIdx, 1);
          this.vfx.addCiwsBurst(this.px, this.py - 6, target.x, target.y);
          this.vfx.spawnRicochetSparks(target.x, target.y, 0, -1, 5);
          this.vfx.addParticle({
            x: target.x,
            y: target.y,
            vx: 0,
            vy: 24,
            size: 5,
            endSize: 13,
            life: 0.3,
            maxLife: 0.3,
            color: 'rgba(54, 58, 66, 0.56)',
            kind: 'smoke',
          });
          audio.playCiws();
          this.addScore(40);
          this.ciwsTimer = Math.max(0.1, 0.35 - this.build.ciwsLevel * 0.075);

          if (this.hasSynergy('syn_iron_dome')) {
            const validTargets = this.collectValidTargets();
            let nearest = validTargets[0];
            let bestD = Infinity;
            for (const cand of validTargets) {
              const d = Math.hypot(cand.x - this.px, cand.y - this.py);
              if (d < bestD) {
                bestD = d;
                nearest = cand;
              }
            }
            if (nearest) {
              this.spawnHomingMissile(
                this.px,
                this.py - 12,
                -Math.PI / 2 + (Math.random() - 0.5) * 0.7,
                nearest.enemyId,
                nearest.partId,
                this.build.missileDamage * 0.72,
                680,
                true,
              );
            }
          }
        }
      }
    }

    // 4. Periodic EMP pulse
    if (this.build.empLevel > 0) {
      this.empTimer -= dt;
      if (this.empTimer <= 0) {
        this.empTimer = Math.max(5.5, 11 - this.build.empLevel * 2.5);
        this.triggerEmpShockwave(170 + this.build.empLevel * 45, false);
      }
    }
  }

  private triggerEmpShockwave(radius: number, withBurnAndStun: boolean): void {
    this.vfx.spawnShockwave(
      this.px,
      this.py,
      radius,
      withBurnAndStun ? '#ff9d42' : '#7aeaff',
      0.38,
      2.6,
    );
    let cleared = 0;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      if (Math.hypot(eb.x - this.px, eb.y - this.py) <= radius) {
        this.vfx.spawnRicochetSparks(eb.x, eb.y, 0, -1, 3);
        this.enemyBullets.splice(i, 1);
        cleared += 1;
      }
    }
    const baseDmg = Math.max(35, 35 * Math.max(1, this.build.empLevel));
    for (const en of [...this.enemies]) {
      if (!this.enemies.includes(en)) continue;
      if (Math.hypot(en.x - this.px, en.y - this.py) <= radius + en.radius) {
        if (withBurnAndStun) {
          en.stunTimer = Math.max(en.stunTimer, 2.0);
          en.burnTimer = Math.max(en.burnTimer, 3.5);
          en.burnDps = Math.max(en.burnDps, 26);
        }
        const alivePart = en.parts?.find((p) => !p.destroyed);
        this.damageEnemy(en, baseDmg, alivePart);
      }
    }
    if (cleared > 0) {
      this.pushAwacs('AWACS 天眼', 'CH-01 战术总频', 'info', `EMP 电磁反制触发，震毁 ${cleared} 枚近距弹药。`);
    }
  }

  private getWingmanPositions(): Array<{ x: number; y: number }> {
    const offsets: Array<[number, number]> = [
      [-54, 22],
      [54, 22],
      [-86, 42],
      [86, 42],
    ];
    const result: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < Math.min(this.build.wingmanCount, offsets.length); i++) {
      const [ox, oy] = offsets[i];
      result.push({
        x: Math.max(20, Math.min(PLAYFIELD_W - 20, this.px + ox)),
        y: Math.max(
          50,
          Math.min(this.worldH - 30, this.py + oy + Math.sin(this.durationSec * 4 + i) * 3.5),
        ),
      });
    }
    return result;
  }

  private findNearestEnemy(x: number, y: number, maxRange: number): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestDist = maxRange;
    for (const en of this.enemies) {
      if (en.y < -10 || en.y > this.worldH + 10) continue;
      const d = Math.hypot(en.x - x, en.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = en;
      }
    }
    return best;
  }

  private findPriorityTargetPos(): { x: number; y: number } | null {
    if (this.executeMark) {
      const en = this.enemies.find((e) => e.id === this.executeMark!.enemyId);
      if (en) {
        if (this.executeMark.partId && en.parts) {
          const p = en.parts.find((pp) => pp.id === this.executeMark!.partId && !pp.destroyed);
          if (p) return getBossPartPosition(en, p);
        }
        return { x: en.x, y: en.y };
      }
    }
    const nearest = this.findNearestEnemy(this.px, this.py, 520);
    return nearest ? { x: nearest.x, y: nearest.y } : null;
  }

  private collectValidTargets(): Array<{ enemyId: number; partId?: string; x: number; y: number }> {
    const out: Array<{ enemyId: number; partId?: string; x: number; y: number }> = [];
    for (const en of this.enemies) {
      if (en.y < -10 || en.y > this.worldH + 10) continue;
      if (en.kind === 'stealth_striker' && en.stealthAlpha < 0.55) continue;

      if (en.parts && en.parts.length > 0) {
        for (const part of en.parts) {
          if (part.destroyed) continue;
          const pos = getBossPartPosition(en, part);
          out.push({ enemyId: en.id, partId: part.id, x: pos.x, y: pos.y });
        }
      } else {
        out.push({ enemyId: en.id, x: en.x, y: en.y });
      }
    }
    return out;
  }

  private updateExecuteMark(dt: number): void {
    const hasGhostHunter = this.hasSynergy('syn_ghost_hunter');
    if (!hasGhostHunter && this.build.executeMarkLevel <= 0) {
      this.executeMark = null;
      return;
    }

    if (this.executeMark) {
      this.executeMark.timer -= dt;
      const en = this.enemies.find((e) => e.id === this.executeMark!.enemyId);
      const validPart =
        !this.executeMark.partId ||
        Boolean(en?.parts?.some((p) => p.id === this.executeMark!.partId && !p.destroyed));
      if (!en || !validPart || this.executeMark.timer <= 0) {
        this.executeMark = null;
      }
    }

    this.executeMarkCooldown -= dt;
    if (!this.executeMark && this.executeMarkCooldown <= 0 && this.enemies.length > 0) {
      let best: { enemyId: number; partId?: string; hp: number } | null = null;
      for (const en of this.enemies) {
        if (en.y < 10 || en.y > this.worldH - 20) continue;
        if (en.parts && en.parts.length > 0) {
          for (const p of en.parts) {
            if (!p.destroyed && (!best || p.hp > best.hp)) {
              best = { enemyId: en.id, partId: p.id, hp: p.hp };
            }
          }
        } else if (!best || en.hp > best.hp) {
          best = { enemyId: en.id, hp: en.hp };
        }
      }
      if (best) {
        this.executeMark = {
          enemyId: best.enemyId,
          partId: best.partId,
          guaranteedCrit: hasGhostHunter,
          timer: hasGhostHunter ? 3.5 : 4.2,
        };
        this.executeMarkCooldown = hasGhostHunter
          ? 3.5
          : Math.max(3.6, 5.2 - this.build.executeMarkLevel * 0.7);
      }
    }
  }

  private updateRadarLocks(dt: number): void {
    // Radar sweep de-cloaks Stealth Strikers in its scan beam
    const sweepA = -Math.PI / 2 + Math.sin(this.radarSweepPhase) * 0.42;
    for (const en of this.enemies) {
      if (en.kind === 'stealth_striker' && en.stealthAlpha < 0.85 && en.y > 0 && en.y < this.py + 40) {
        let diff = Math.atan2(en.y - this.py, en.x - this.px) - sweepA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= 0.24) {
          en.revealTimer = 1.9;
          en.stealthAlpha = 1;
          this.feel.spawnCallout(en.x, en.y - 26, 'DETECT', '#6be5ff', 0.9, 0.55);
        }
      }
    }

    this.locks = this.locks.filter((l) => {
      const en = this.enemies.find((e) => e.id === l.enemyId);
      if (!en) return false;
      if (l.partId && en.parts) {
        const part = en.parts.find((p) => p.id === l.partId);
        return !!part && !part.destroyed;
      }
      return true;
    });

    for (const l of this.locks) {
      if (l.progress < 1) l.progress = Math.min(1, l.progress + dt * 5.2);
    }

    const targets = this.collectValidTargets();
    if (targets.length === 0) return;

    const jamMult = this.ecmJammed ? 1 - 0.42 * (1 - this.build.ewJamResist) : 1;
    const odMult =
      this.overdriveTimer > 0 && JET_SPECS[this.jetId].overdriveId === 'phantom_salvo'
        ? 2.2
        : this.overdriveTimer > 0
          ? 1.5
          : 1;
    this.lockScanAccum += dt * this.build.lockSpeed * jamMult * odMult;

    while (this.lockScanAccum >= 1 && this.locks.length < this.build.maxLocks) {
      this.lockScanAccum -= 1;
      const inCone = targets.filter((t) => t.y < this.py + 90);
      const pool = inCone.length > 0 ? inCone : targets;
      let best = pool[0];
      let bestCount = Infinity;
      let bestDist = Infinity;
      for (const cand of pool) {
        const cnt = this.locks.filter(
          (l) => l.enemyId === cand.enemyId && l.partId === cand.partId,
        ).length;
        const dist = Math.hypot(cand.x - this.px, cand.y - this.py);
        if (cnt < bestCount || (cnt === bestCount && dist < bestDist)) {
          bestCount = cnt;
          bestDist = dist;
          best = cand;
        }
      }
      if (best) {
        const order = this.locks.length + 1;
        this.locks.push({ enemyId: best.enemyId, partId: best.partId, progress: 0.45, order });
        audio.playRadarLock(order);
      }
    }

    if (this.autoSalvo && this.salvoCooldown <= 0) {
      const ready = this.locks.filter((l) => l.progress >= 1);
      if (ready.length >= this.build.maxLocks || (ready.length >= 4 && ready.length >= targets.length)) {
        this.triggerMissileSalvo();
      }
    }
  }

  private spawnHomingMissile(
    x: number,
    y: number,
    fanAngle: number,
    targetEnemyId: number,
    targetPartId: string | undefined,
    damage: number,
    speed: number,
    isMini = false,
  ): void {
    const initSpeed = isMini ? 260 : 235;
    this.missiles.push({
      x,
      y,
      vx: Math.cos(fanAngle) * initSpeed,
      vy: Math.sin(fanAngle) * initSpeed,
      speed,
      damage,
      blastRadius: isMini
        ? Math.max(26, this.build.missileBlastRadius * 0.65)
        : this.build.missileBlastRadius,
      targetEnemyId,
      targetPartId,
      life: 3.4,
      trail: [{ x, y, age: 0 }],
      cluster: this.build.missileCluster,
      isMini,
    });
  }

  private launchMissilesAt(
    targets: Array<{ enemyId: number; partId?: string }>,
    skipCooldown = false,
  ): void {
    if (!skipCooldown) this.salvoCooldown = this.salvoCooldownMax;

    const launchList = [...targets];
    for (let b = 0; b < this.build.missileSalvoBonus && targets.length > 0; b++) {
      launchList.push(targets[b % targets.length]);
    }
    audio.playMissileSalvo(launchList.length);

    for (let i = 0; i < launchList.length; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const fanAngle = -Math.PI / 2 + side * (0.42 + (i % 4) * 0.16);
      const sx = this.px + side * (16 + (i % 3) * 5);
      const sy = this.py + 6;
      this.spawnHomingMissile(
        sx,
        sy,
        fanAngle,
        launchList[i].enemyId,
        launchList[i].partId,
        this.build.missileDamage,
        615,
        false,
      );
      this.vfx.addParticle({
        x: sx,
        y: sy + 4,
        vx: side * 22 + (Math.random() - 0.5) * 14,
        vy: 42 + Math.random() * 18,
        size: 3.5,
        endSize: 12,
        life: 0.34,
        maxLife: 0.34,
        color: 'rgba(222, 228, 236, 0.34)',
        kind: 'missile_smoke',
      });
    }

    if (this.hasSynergy('syn_swarm_link') && this.build.wingmanCount > 0 && targets.length > 0) {
      this.getWingmanPositions().forEach((wp, idx) => {
        const tgt = targets[idx % targets.length];
        this.spawnHomingMissile(
          wp.x,
          wp.y - 6,
          -Math.PI / 2 + (idx % 2 === 0 ? -0.3 : 0.3),
          tgt.enemyId,
          tgt.partId,
          this.build.missileDamage * 0.62 * this.build.wingmanDamageMult,
          650,
          true,
        );
      });
    }
  }

  private updateMissiles(dt: number): void {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      if (m.life <= 0) {
        this.missiles.splice(i, 1);
        continue;
      }

      let tx = m.x;
      let ty = m.y - 220;
      let targetEn = this.enemies.find((e) => e.id === m.targetEnemyId);
      let targetPart =
        targetEn && m.targetPartId && targetEn.parts
          ? targetEn.parts.find((p) => p.id === m.targetPartId && !p.destroyed)
          : undefined;

      if (!targetEn || (m.targetPartId && !targetPart)) {
        const fallback = this.collectValidTargets()[0];
        if (fallback) {
          m.targetEnemyId = fallback.enemyId;
          m.targetPartId = fallback.partId;
          targetEn = this.enemies.find((e) => e.id === fallback.enemyId);
          targetPart =
            targetEn && fallback.partId && targetEn.parts
              ? targetEn.parts.find((p) => p.id === fallback.partId && !p.destroyed)
              : undefined;
        }
      }

      if (targetEn) {
        const pos = targetPart ? getBossPartPosition(targetEn, targetPart) : targetEn;
        tx = pos.x;
        ty = pos.y;
        const desired = Math.atan2(ty - m.y, tx - m.x);
        const current = Math.atan2(m.vy, m.vx);
        let diff = desired - current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const nextAngle = current + Math.max(-10.2 * dt, Math.min(10.2 * dt, diff));
        const nextSpeed = Math.min(m.speed, Math.hypot(m.vx, m.vy) + 680 * dt);
        m.vx = Math.cos(nextAngle) * nextSpeed;
        m.vy = Math.sin(nextAngle) * nextSpeed;
      }

      m.x += m.vx * dt;
      m.y += m.vy * dt;

      const ang = Math.atan2(m.vy, m.vx);
      const maxTrailAge = 0.58;
      for (const pt of m.trail) {
        pt.age += dt;
        pt.y += 32 * dt;
      }
      m.trail.push({ x: m.x - Math.cos(ang) * 8.5, y: m.y - Math.sin(ang) * 8.5, age: 0 });
      while (m.trail.length > 0 && (m.trail[0].age > maxTrailAge || m.trail.length > 42)) {
        m.trail.shift();
      }

      let hit = false;
      for (const en of [...this.enemies]) {
        if (!this.enemies.includes(en)) continue;
        if (en.parts && en.parts.length > 0) {
          for (const part of en.parts) {
            if (part.destroyed) continue;
            const pos = getBossPartPosition(en, part);
            if (Math.hypot(m.x - pos.x, m.y - pos.y) <= part.radius + 14) {
              this.explodeMissile(m, pos.x, pos.y, en, part);
              hit = true;
              break;
            }
          }
        } else if (Math.hypot(m.x - en.x, m.y - en.y) <= en.radius + 14) {
          this.explodeMissile(m, en.x, en.y, en, undefined);
          hit = true;
        }
        if (hit) break;
      }

      if (hit) {
        this.vfx.addLingeringTrail(m.trail, maxTrailAge, m.isMini ? 4.4 : 6.2, 'player');
        this.missiles.splice(i, 1);
      }
    }
  }

  private explodeMissile(
    m: HomingMissile,
    ex: number,
    ey: number,
    primaryEnemy: EnemyEntity,
    primaryPart?: BossPartState,
  ): void {
    this.damageEnemy(primaryEnemy, m.damage, primaryPart, false, true);
    if (this.build.incendiaryLevel > 0) {
      primaryEnemy.burnTimer = Math.max(primaryEnemy.burnTimer, 3.0);
      primaryEnemy.burnDps = Math.max(primaryEnemy.burnDps, 14 * this.build.incendiaryLevel);
    }

    this.vfx.spawnExplosion(ex, ey, m.blastRadius > 52 ? 'medium' : 'small');

    if (m.blastRadius > 32) {
      for (const en of [...this.enemies]) {
        if (!this.enemies.includes(en)) continue;
        if (en.id === primaryEnemy.id && !en.parts) continue;
        if (en.parts) {
          for (const p of en.parts) {
            if (p.destroyed || (en.id === primaryEnemy.id && p.id === primaryPart?.id)) continue;
            const pos = getBossPartPosition(en, p);
            if (Math.hypot(pos.x - ex, pos.y - ey) <= m.blastRadius + p.radius) {
              this.damageEnemy(en, m.damage * 0.55, p);
              if (!this.enemies.includes(en)) break;
            }
          }
        } else if (Math.hypot(en.x - ex, en.y - ey) <= m.blastRadius + en.radius) {
          this.damageEnemy(en, m.damage * 0.65, undefined);
        }
      }
    }

    if (this.hasSynergy('syn_scorched_sky')) {
      if (this.burnZones.length >= 10) this.burnZones.shift();
      this.burnZones.push({
        x: ex,
        y: ey,
        radius: Math.max(46, m.blastRadius * 0.85),
        dps: Math.max(24, this.build.missileDamage * 0.45),
        life: 2.6,
        maxLife: 2.6,
        tickAccum: 0,
      });
    }
  }

  private damageEnemiesInRadius(x: number, y: number, radius: number, damage: number): void {
    for (const en of [...this.enemies]) {
      if (!this.enemies.includes(en)) continue;
      if (en.parts) {
        for (const p of en.parts) {
          if (p.destroyed) continue;
          const pos = getBossPartPosition(en, p);
          if (Math.hypot(pos.x - x, pos.y - y) <= radius + p.radius) {
            this.damageEnemy(en, damage, p);
            if (!this.enemies.includes(en)) break;
          }
        }
      } else if (Math.hypot(en.x - x, en.y - y) <= radius + en.radius) {
        this.damageEnemy(en, damage, undefined);
      }
    }
  }

  private updateBurnZones(dt: number): void {
    for (let i = this.burnZones.length - 1; i >= 0; i--) {
      const bz = this.burnZones[i];
      bz.life -= dt;
      bz.tickAccum += dt;
      if (bz.tickAccum >= 0.25) {
        const tickDmg = bz.dps * bz.tickAccum;
        bz.tickAccum = 0;
        this.damageEnemiesInRadius(bz.x, bz.y, bz.radius, tickDmg);
      }
      if (bz.life <= 0) this.burnZones.splice(i, 1);
    }
  }

  private updateWaveSpawner(dt: number): void {
    if (this.waveSpawnQueue.length > 0) {
      this.waveElapsed += dt;
      while (this.waveSpawnQueue.length > 0 && this.waveSpawnQueue[0].delay <= this.waveElapsed) {
        const ev = this.waveSpawnQueue.shift()!;
        const en = createEnemyEntity(
          ev,
          this.nextId++,
          this.globalWave,
          this.endlessMode,
          this.getDifficultyConfig(),
          this.runRng,
        );
        this.enemies.push(en);

        if (ev.kind === 'cruise_missile') {
          this.cruiseTelegraphs.push({ x: ev.x, timer: 1.05, duration: 1.05 });
        } else if (ev.kind === 'supply_transport') {
          this.pushRadio(pickRadioLine('supply_incoming'));
          this.feel.pushBanner(
            'PRIORITY INTERCEPT',
            '敌方补给运输机横穿空域',
            '击落必定掉落战地修复、超载核心与功勋补给箱',
            'amber',
            2.4,
          );
        } else if (ev.kind === 'elite_leader') {
          this.syncMusicState();
        }
      }
    }

    for (let i = this.cruiseTelegraphs.length - 1; i >= 0; i--) {
      this.cruiseTelegraphs[i].timer -= dt;
      if (this.cruiseTelegraphs[i].timer <= 0) this.cruiseTelegraphs.splice(i, 1);
    }

    if (this.waveSpawnQueue.length === 0 && this.enemies.length === 0) {
      this.waveTransitionDelay += dt;
      if (this.waveTransitionDelay >= 1.1) {
        this.waveTransitionDelay = 0;

        if (this.build.nanobotHealPerWave > 0 && this.hull < this.build.maxHull) {
          this.hull = Math.min(this.build.maxHull, this.hull + this.build.nanobotHealPerWave);
          this.feel.spawnCallout(
            this.px,
            this.py - 30,
            `+${this.build.nanobotHealPerWave} NANO`,
            '#5ee09b',
            0.95,
            0.75,
          );
        }

        const isLastTheater = this.theaterSeqIdx >= this.theaterSequence.length - 1;
        if (!this.endlessMode && this.waveInTheater === 5 && isLastTheater) {
          this.finishRun(true);
          return;
        }
        this.openAirdropSelection(false);
      }
    }
  }

  private openAirdropSelection(isBossRushPack = false, excludeIds?: Set<string>): void {
    const chosen = rollAirdropChoices({
      slotCount: 3 + (this.saveRef.hangar.airdropSlots ?? 0),
      upgradeCounts: this.upgradeCounts,
      globalWave: this.globalWave,
      endlessMode: this.endlessMode,
      dailyMods: this.dailyMods,
      rng: this.runRng,
      excludeIds,
    });

    const theater = this.getActiveTheater();
    const waveLabel = isBossRushPack
      ? `战前战术整备 · 剩余 ${this.bossRushPacksRemaining} 组模块`
      : this.gameMode === 'boss_rush'
        ? `斩首战果整备 · 已击败 ${this.theaterSeqIdx + 1}/6 旗舰`
        : `${theater.name} · 第 ${this.waveInTheater}/5 波肃清`;

    this.pendingAirdropChoices = chosen;
    this.mode = 'airdrop';
    this.emitHud(true);

    this.callbacks.onAirdropReady({
      choices: chosen,
      rerollsLeft: this.rerollsLeft,
      waveLabel,
      isBossRushPack: isBossRushPack || undefined,
      packRemaining: isBossRushPack ? this.bossRushPacksRemaining : undefined,
      ownedIds: Array.from(this.upgradeCounts.keys()),
      activeSynergies: [...this.build.activeSynergies],
    });
  }

  private updateAegisLinks(): void {
    const aegisList = this.enemies.filter((e) => e.kind === 'aegis_drone');
    for (const en of this.enemies) {
      en.shieldedByAegis = false;
      en.aegisSourceId = undefined;
      if (
        aegisList.length === 0 ||
        en.kind === 'aegis_drone' ||
        en.kind === 'cruise_missile' ||
        en.kind === 'supply_transport'
      ) {
        continue;
      }
      for (const drone of aegisList) {
        if (Math.hypot(en.x - drone.x, en.y - drone.y) <= 175) {
          en.shieldedByAegis = true;
          en.aegisSourceId = drone.id;
          break;
        }
      }
    }
  }

  private createEnemyBehaviorCallbacks(): EnemyBehaviorCallbacks {
    return {
      nextId: () => this.nextId++,
      getPlayerPos: () => ({ x: this.px, y: this.py }),
      getWorldH: () => this.worldH,
      getGlobalWave: () => this.globalWave,
      getDifficulty: () => this.getDifficultyConfig(),
      getDamageMult: () => (this.dailyMods.has('glass_skies') ? 1.45 : 1),
      countBossDrones: () => this.enemies.filter((e) => e.kind === 'drone_swarm').length,
      fireBullet: (b) => {
        this.enemyBullets.push({ ...b, id: this.nextId++, grazed: false });
      },
      spawnMissile: (x, y, speed, damage) => this.spawnEnemyHomingMissile(x, y, speed, damage),
      spawnTelegraphLaser: (ownerId, x1, y1, tx, ty, width, color, duration, damage) =>
        this.spawnTelegraphLaser(ownerId, x1, y1, tx, ty, width, color, duration, damage),
      spawnDroneEscort: (x, y) => {
        this.enemies.push(
          createEnemyEntity(
            { delay: 0, kind: 'drone_swarm', x, y, pattern: 'sine' },
            this.nextId++,
            this.globalWave,
            this.endlessMode,
            this.getDifficultyConfig(),
            this.runRng,
          ),
        );
      },
      triggerBossEcmPulse: (x, y) => {
        this.bossEcmJamTimer = Math.max(this.bossEcmJamTimer, 4.2);
        this.vfx.spawnShockwave(x, y, 280, '#f0a43c', 0.55, 2.2);
        this.pushAwacs(
          'AWACS 天眼',
          'CH-12 电子告警',
          'alert',
          '敌旗舰发射全频阻塞脉冲！雷达锁定速率受限！',
        );
      },
      spawnParticle: (p) => this.vfx.addParticle(p),
      onBossPhaseShift: (boss, newPhase) => this.handleBossPhaseShift(boss, newPhase),
    };
  }

  private handleBossPhaseShift(boss: EnemyEntity, newPhase: number): void {
    const theater = this.getActiveTheater();
    this.feel.triggerHitStop(0.09, 0.05);
    this.feel.addTrauma(0.66);
    this.feel.triggerFlash(0.24, '#ffd4a0');
    this.vfx.spawnShockwave(boss.x, boss.y, 260, '#ff7a48', 0.5, 2.8);

    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      if (Math.hypot(this.enemyBullets[i].x - this.px, this.enemyBullets[i].y - this.py) <= 170) {
        this.enemyBullets.splice(i, 1);
      }
    }

    this.pushRadio(pickRadioLine('boss_phase', `${theater.boss.id}_p${newPhase}`));
    const phaseTitle = newPhase === 3 ? 'PHASE III · CRITICAL OVERLOAD' : 'PHASE II · ENGAGED';
    const subLine =
      newPhase === 3
        ? (theater.boss.phase3Line ?? '敌旗舰核心临界过载，弹幕烈度全面提升！')
        : theater.boss.phase2Line;
    this.feel.pushBanner(phaseTitle, theater.boss.name, subLine, 'alert', 3.1);
  }

  private updateEnemies(dt: number): void {
    const cb = this.createEnemyBehaviorCallbacks();
    const jetHitbox = JET_SPECS[this.jetId].hitboxRadius * (this.stealthAlpha < 0.7 ? 0.65 : 1);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      if (!en) continue;

      en.age += dt;
      if (en.flash > 0) en.flash = Math.max(0, en.flash - dt * 6);
      if (en.stunTimer > 0) en.stunTimer = Math.max(0, en.stunTimer - dt);

      if (en.burnTimer > 0) {
        en.burnTimer = Math.max(0, en.burnTimer - dt);
        const burnDmg = en.burnDps * dt;
        const alivePart = en.parts?.find((p) => !p.destroyed);
        this.damageEnemy(en, burnDmg, alivePart, false, false, true);
        if (!this.enemies.includes(en)) continue;
      }

      if (en.kind === 'boss') {
        updateBossEntity(en, dt, cb);
        continue;
      }

      if (en.hp < en.maxHp * 0.55 && en.kind !== 'drone_swarm' && en.kind !== 'cruise_missile') {
        en.damageSmokeTimer -= dt;
        if (en.damageSmokeTimer <= 0) {
          en.damageSmokeTimer = 0.055;
          this.vfx.addParticle({
            x: en.x + (Math.random() - 0.5) * 10,
            y: en.y - 10,
            vx: -14 + (Math.random() - 0.5) * 16,
            vy: -38 - Math.random() * 16,
            size: 5.5,
            endSize: 19,
            life: 0.6,
            maxLife: 0.6,
            color: 'rgba(28, 32, 38, 0.72)',
            kind: 'smoke',
          });
        }
      }

      const escaped = updateNonBossEnemy(en, dt, this.enemies, cb);
      if (escaped) {
        this.enemies.splice(i, 1);
        this.waveClearedCount += 1;
        continue;
      }

      if (en.kind === 'cruise_missile' && this.rollTimer <= 0) {
        if (Math.hypot(en.x - this.px, en.y - this.py) <= en.radius + jetHitbox) {
          const dmg = Math.round(
            28 *
              this.getDifficultyConfig().enemyDamageMult *
              (this.dailyMods.has('glass_skies') ? 1.45 : 1),
          );
          this.damagePlayer(dmg, en.x, en.y);
          this.vfx.spawnExplosion(en.x, en.y, 'medium');
          this.enemies.splice(i, 1);
          this.waveClearedCount += 1;
        }
      }
    }
  }

  private spawnEnemyHomingMissile(x: number, y: number, speed: number, damage: number): void {
    const ang = Math.atan2(this.py - y, this.px - x);
    this.enemyBullets.push({
      id: this.nextId++,
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      radius: 6,
      damage,
      kind: 'missile',
      speed,
      life: 4.8,
      trail: [{ x, y, age: 0 }],
      grazed: false,
    });
    this.vfx.addParticle({
      x,
      y,
      vx: (Math.random() - 0.5) * 16,
      vy: 24,
      size: 3,
      endSize: 10,
      life: 0.3,
      maxLife: 0.3,
      color: 'rgba(205, 212, 220, 0.32)',
      kind: 'missile_smoke',
    });
  }

  private spawnTelegraphLaser(
    ownerId: number,
    x1: number,
    y1: number,
    tx: number,
    ty: number,
    width: number,
    color: string,
    duration = 0.9,
    damage = 18,
  ): void {
    const ang = Math.atan2(ty - y1, tx - x1);
    const len = Math.max(1000, this.worldH + 260);
    this.warnings.push({
      id: this.nextId++,
      x1,
      y1,
      x2: x1 + Math.cos(ang) * len,
      y2: y1 + Math.sin(ang) * len,
      width,
      timer: duration,
      duration,
      color,
      ownerId,
      damage,
    });
  }

  private updateWarningsAndLasers(dt: number): void {
    for (let i = this.warnings.length - 1; i >= 0; i--) {
      const w = this.warnings[i];
      w.timer -= dt;
      if (w.timer <= 0) {
        this.lasers.push({
          x1: w.x1,
          y1: w.y1,
          x2: w.x2,
          y2: w.y2,
          width: w.width,
          life: 0.34,
          maxLife: 0.34,
          color: w.color,
          damage: w.damage,
          damageTick: 0,
        });
        audio.playExplosion('small');
        this.warnings.splice(i, 1);
      }
    }

    const jetHitbox = JET_SPECS[this.jetId].hitboxRadius * (this.stealthAlpha < 0.7 ? 0.65 : 1);
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.life -= dt;
      l.damageTick -= dt;
      if (l.damageTick <= 0 && this.rollTimer <= 0) {
        const dist = this.pointToSegmentDist(this.px, this.py, l.x1, l.y1, l.x2, l.y2);
        if (dist <= l.width * 0.45 + jetHitbox) {
          this.damagePlayer(l.damage, this.px, this.py);
          l.damageTick = 0.25;
        } else if (dist <= l.width * 0.45 + jetHitbox + 26 + this.build.grazeRadiusBonus) {
          this.onGraze(this.px, this.py);
          l.damageTick = 0.16;
        }
      }
      if (l.life <= 0) this.lasers.splice(i, 1);
    }
  }

  private pointToSegmentDist(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  private updateFlares(dt: number): void {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.life -= dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vx *= 0.96;
      f.vy += 45 * dt;

      f.smokeAccum += dt;
      while (f.smokeAccum >= 0.022) {
        f.smokeAccum -= 0.022;
        this.vfx.addParticle({
          x: f.x + (Math.random() - 0.5) * 2,
          y: f.y + (Math.random() - 0.5) * 2,
          vx: (Math.random() - 0.5) * 14,
          vy: 20 + Math.random() * 14,
          size: 3.2,
          endSize: 10.5,
          life: 0.46,
          maxLife: 0.46,
          color: 'rgba(220, 226, 234, 0.48)',
          kind: 'missile_smoke',
        });
      }

      if (f.blastPending && f.life < f.maxLife * 0.52) {
        f.blastPending = false;
        const level = Math.max(1, this.build.flareBlastLevel);
        const r = 68 + level * 22;
        this.vfx.spawnExplosion(f.x, f.y, 'small');
        for (let b = this.enemyBullets.length - 1; b >= 0; b--) {
          if (Math.hypot(this.enemyBullets[b].x - f.x, this.enemyBullets[b].y - f.y) <= r) {
            this.enemyBullets.splice(b, 1);
          }
        }
        this.damageEnemiesInRadius(f.x, f.y, r, 34 * level);
      }

      if (f.life <= 0) this.flares.splice(i, 1);
    }
  }

  private updateProjectiles(dt: number, enemyDt: number): void {
    // 1. Player bullets
    for (let i = this.playerBullets.length - 1; i >= 0; i--) {
      const b = this.playerBullets[i];
      b.life -= dt;

      if (b.isMicroDart) {
        const tgt =
          this.enemies.find((e) => e.id === b.homingTargetId) ??
          this.findNearestEnemy(b.x, b.y, 380);
        if (tgt) {
          const desired = Math.atan2(tgt.y - b.y, tgt.x - b.x);
          const cur = Math.atan2(b.vy, b.vx);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const sp = Math.hypot(b.vx, b.vy);
          const next = cur + Math.max(-7 * dt, Math.min(7 * dt, diff));
          b.vx = Math.cos(next) * sp;
          b.vy = Math.sin(next) * sp;
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.life <= 0 || b.y < -30 || b.x < -30 || b.x > PLAYFIELD_W + 30) {
        this.playerBullets.splice(i, 1);
        continue;
      }

      let consumed = false;
      for (const en of [...this.enemies]) {
        if (!this.enemies.includes(en) || b.hitIds.has(en.id)) continue;

        if (en.parts && en.parts.length > 0) {
          for (const part of en.parts) {
            if (part.destroyed) continue;
            const pos = getBossPartPosition(en, part);
            if (Math.hypot(b.x - pos.x, b.y - pos.y) <= part.radius + 6) {
              this.handlePlayerBulletImpact(b, en, part, b.x, b.y);
              b.hitIds.add(en.id);
              if (b.pierceLeft > 0) b.pierceLeft -= 1;
              else consumed = true;
              break;
            }
          }
        } else if (Math.hypot(b.x - en.x, b.y - en.y) <= en.radius + 6) {
          this.handlePlayerBulletImpact(b, en, undefined, b.x, b.y);
          b.hitIds.add(en.id);
          if (b.pierceLeft > 0) b.pierceLeft -= 1;
          else consumed = true;
        }
        if (consumed) break;
      }

      if (consumed) this.playerBullets.splice(i, 1);
    }

    // 2. Enemy bullets (EW slow + Graze + Phase Dodge)
    const jetHitbox = JET_SPECS[this.jetId].hitboxRadius * (this.stealthAlpha < 0.7 ? 0.65 : 1);
    const grazeOuter = jetHitbox + 26 + this.build.grazeRadiusBonus;
    const ewRadius = this.getEffectiveEwAuraRadius();
    const isEwDomain =
      this.overdriveTimer > 0 && JET_SPECS[this.jetId].overdriveId === 'ew_domain';

    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      const distToPlayer = Math.hypot(eb.x - this.px, eb.y - this.py);
      const ewSlow = ewRadius > 0 && distToPlayer <= ewRadius ? (isEwDomain ? 0.45 : 0.78) : 1;
      const bDt = enemyDt * ewSlow;
      eb.life -= bDt;

      if (eb.kind === 'missile' && eb.speed) {
        let tx = this.px;
        let ty = this.py;

        if (eb.luredByFlareId) {
          const flare = this.flares.find((f) => f.id === eb.luredByFlareId);
          if (flare) {
            tx = flare.x;
            ty = flare.y;
            if (Math.hypot(eb.x - flare.x, eb.y - flare.y) < 18) {
              this.vfx.spawnExplosion(eb.x, eb.y, 'small');
              this.enemyBullets.splice(i, 1);
              continue;
            }
          }
        }

        const desired = Math.atan2(ty - eb.y, tx - eb.x);
        const cur = Math.atan2(eb.vy, eb.vx);
        let diff = desired - cur;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turn = (eb.luredByFlareId ? 7.5 : 2.3) * bDt;
        const nextA = cur + Math.max(-turn, Math.min(turn, diff));
        eb.vx = Math.cos(nextA) * eb.speed;
        eb.vy = Math.sin(nextA) * eb.speed;

        if (!eb.trail) eb.trail = [];
        const enemyTrailMaxAge = 0.48;
        for (const pt of eb.trail) {
          pt.age += bDt;
          pt.y += 26 * bDt;
        }
        eb.trail.push({
          x: eb.x - Math.cos(nextA) * 8.5,
          y: eb.y - Math.sin(nextA) * 8.5,
          age: 0,
        });
        while (eb.trail.length > 0 && (eb.trail[0].age > enemyTrailMaxAge || eb.trail.length > 34)) {
          eb.trail.shift();
        }
      }

      eb.x += eb.vx * bDt;
      eb.y += eb.vy * bDt;

      if (
        eb.life <= 0 ||
        eb.x < -40 ||
        eb.x > PLAYFIELD_W + 40 ||
        eb.y < -40 ||
        eb.y > this.worldH + 40
      ) {
        this.enemyBullets.splice(i, 1);
        continue;
      }

      if (this.rollTimer <= 0) {
        const d = Math.hypot(eb.x - this.px, eb.y - this.py);
        if (d <= jetHitbox + eb.radius) {
          if (this.build.stealthDodgeChance > 0 && Math.random() < this.build.stealthDodgeChance) {
            this.stealthAlpha = 0.48;
            audio.playGraze();
            this.feel.spawnCallout(this.px, this.py - 28, 'PHASE', '#82f0ff', 1, 0.55);
            this.enemyBullets.splice(i, 1);
            continue;
          }
          this.damagePlayer(eb.damage, eb.x, eb.y);
          this.enemyBullets.splice(i, 1);
          continue;
        }
        if (!eb.grazed && d <= grazeOuter + eb.radius) {
          eb.grazed = true;
          this.onGraze((this.px + eb.x) * 0.5, (this.py + eb.y) * 0.5);
        }
      }
    }
  }

  private handlePlayerBulletImpact(
    b: PlayerBullet,
    en: EnemyEntity,
    part: BossPartState | undefined,
    hx: number,
    hy: number,
  ): void {
    this.damageEnemy(en, b.damage, part, b.crit);
    this.vfx.spawnArmorHitFx(hx, hy, b.vx, b.vy, b.crit);

    if (this.build.incendiaryLevel > 0) {
      en.burnTimer = Math.max(en.burnTimer, 2.2);
      en.burnDps = Math.max(en.burnDps, 10 * this.build.incendiaryLevel);
    }

    if (b.splashRadius && b.splashRadius > 0) {
      this.damageEnemiesInRadius(hx, hy, b.splashRadius, b.damage * 0.3);
      this.vfx.spawnRicochetSparks(hx, hy, 0, -1, 4);
    }

    if (
      this.hasSynergy('syn_du_detonation') &&
      b.crit &&
      (b.pierceLeft > 0 || this.build.piercingLevel > 0)
    ) {
      this.vfx.spawnShockwave(hx, hy, 54, '#ffaa44', 0.22, 2.0);
      this.vfx.spawnRicochetSparks(hx, hy, 0, -1, 8);
      this.damageEnemiesInRadius(hx, hy, 54, b.damage * 0.55);
    }
  }

  private updateRwrWarnings(): void {
    const threats: Array<{ angle: number; urgency: number }> = [];
    for (const eb of this.enemyBullets) {
      if (eb.kind !== 'missile') continue;
      const dist = Math.hypot(eb.x - this.px, eb.y - this.py);
      if (dist <= 240) {
        threats.push({
          angle: Math.atan2(eb.y - this.py, eb.x - this.px),
          urgency: Math.max(0, 1 - dist / 240),
        });
      }
    }
    this.rwrThreats = threats;
    if (threats.length > 0) audio.playRwrPing();
  }

  private spawnPickup(kind: PickupKind, x: number, y: number): void {
    this.pickups.push({
      id: this.nextId++,
      kind,
      x: Math.max(26, Math.min(PLAYFIELD_W - 26, x)),
      y,
      vx: (Math.random() - 0.5) * 44,
      vy: 44 + Math.random() * 24,
      age: 0,
      life: 11.5,
    });
  }

  private updatePickups(dt: number): void {
    const magnetR = this.build.supplyMagnetRadius;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.age += dt;
      pk.life -= dt;

      const dx = this.px - pk.x;
      const dy = this.py - pk.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= magnetR && dist > 1) {
        const pull = 360 + (1 - dist / magnetR) * 280;
        pk.vx += ((dx / dist) * pull - pk.vx) * Math.min(1, dt * 9);
        pk.vy += ((dy / dist) * pull - pk.vy) * Math.min(1, dt * 9);
      } else {
        pk.vx *= 0.94;
        pk.vy = Math.min(74, pk.vy + 24 * dt);
      }

      pk.x += pk.vx * dt;
      pk.y += pk.vy * dt;

      if (dist <= 28) {
        this.collectPickup(pk);
        this.pickups.splice(i, 1);
      } else if (pk.life <= 0 || pk.y > this.worldH + 40) {
        this.pickups.splice(i, 1);
      }
    }
  }

  private collectPickup(pk: PickupEntity): void {
    audio.playPickup(pk.kind);
    switch (pk.kind) {
      case 'repair':
        this.hull = Math.min(this.build.maxHull, this.hull + 22);
        if (this.hull / this.build.maxHull > 0.45) this.lowHullWarned = false;
        this.feel.spawnCallout(pk.x, pk.y - 12, '+22 HULL', '#5ee09b', 1.05, 0.75);
        break;
      case 'shield_cell': {
        const gain = Math.round(this.build.maxShield * 0.4);
        this.shield = Math.min(this.build.maxShield, this.shield + gain);
        this.feel.spawnCallout(pk.x, pk.y - 12, `+${gain} SHLD`, '#6be5ff', 1.05, 0.75);
        break;
      }
      case 'overdrive_core':
        this.addOverdriveCharge(28);
        this.feel.spawnCallout(pk.x, pk.y - 12, '+28% OD', '#ffb84d', 1.05, 0.75);
        break;
      case 'merit_box': {
        const gain = Math.round(18 * this.build.meritMult * this.getDifficultyConfig().meritMult);
        this.meritRun += gain;
        this.feel.spawnCallout(pk.x, pk.y - 12, `+${gain} MERIT`, '#f5d26a', 1.05, 0.75);
        break;
      }
      case 'rapid_ammo':
        this.rapidAmmoTimer = Math.max(this.rapidAmmoTimer, 5.0);
        this.feel.spawnCallout(pk.x, pk.y - 12, 'RAPID +45%', '#ff7854', 1.05, 0.85);
        break;
    }
    this.emitHud(true);
  }

  private addOverdriveCharge(baseAmount: number): void {
    if (this.overdriveTimer > 0) return;
    this.overdriveCharge = Math.min(
      100,
      this.overdriveCharge + baseAmount * this.build.overdriveChargeMult,
    );
    if (this.overdriveCharge >= 100 && this.mode === 'playing') {
      this.activateOverdrive();
    }
  }

  private onGraze(gx: number, gy: number): void {
    this.grazeCount += 1;
    this.bumpCombo(1);
    this.addScore(65);
    audio.playGraze();

    const dailyMul = this.dailyMods.has('graze_overcharge') ? 2.0 : 1.0;
    this.addOverdriveCharge((6.5 + this.build.grazeChargeBonus * 6.5) * dailyMul);

    this.lockScanAccum += 0.55 + this.build.grazeChargeBonus * 0.5;
    if (this.build.grazeShieldRestore > 0) {
      this.shield = Math.min(this.build.maxShield, this.shield + this.build.grazeShieldRestore);
    }

    if (this.hasSynergy('syn_kinetic_arc')) {
      this.shield = Math.min(this.build.maxShield, this.shield + 2);
      const nearest = this.findNearestEnemy(this.px, this.py, 280);
      if (nearest) {
        this.vfx.addElectricArc(this.px, this.py - 8, nearest.x, nearest.y);
        const part = nearest.parts?.find((p) => !p.destroyed);
        this.damageEnemy(nearest, this.build.cannonDamage * 1.4, part, true);
      }
    }

    this.vfx.spawnGrazeSparks(gx, gy);
    if (this.grazeCount === 50 || this.grazeCount === 150) {
      this.checkMidRunMedals();
    }
  }

  private damagePlayer(amount: number, hitX: number, hitY: number): void {
    if (this.hitInvuln > 0 || this.rollTimer > 0) return;

    const finalAmt = Math.max(1, Math.round(amount * (1 - this.build.damageReduction)));
    this.timeSinceHit = 0;
    this.hitInvuln = 0.42;
    this.hitJitter = 1;

    if (this.enemies.some((e) => e.kind === 'boss')) {
      this.bossDamagedPlayer = true;
    }

    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, finalAmt);
      this.shield -= absorbed;
      const overflow = finalAmt - absorbed;
      this.shieldFlash = 1;
      this.vfx.spawnRicochetSparks(hitX, hitY, 0, -1, 6);
      audio.playHit(overflow <= 0);
      this.feel.addTrauma(0.24);

      if (this.shield <= 0 && this.build.empLevel > 0) {
        this.triggerEmpShockwave(230, false);
      }
      if (overflow > 0) {
        this.hull = Math.max(0, this.hull - overflow);
        this.hullFlash = 1;
      }
    } else {
      this.hull = Math.max(0, this.hull - finalAmt);
      this.hullFlash = 1;
      this.vfx.spawnRicochetSparks(hitX, hitY, 0, -1, 10);
      this.vfx.addParticle({
        x: hitX,
        y: hitY,
        vx: (Math.random() - 0.5) * 20,
        vy: 30,
        size: 5,
        endSize: 16,
        life: 0.42,
        maxLife: 0.42,
        color: 'rgba(32, 36, 42, 0.7)',
        kind: 'smoke',
      });
      audio.playHit(false);
      this.feel.feedback('medium');
      this.combo = Math.floor(this.combo * 0.5);
    }

    if (this.hull > 0 && this.hull / this.build.maxHull < 0.3 && !this.lowHullWarned) {
      this.lowHullWarned = true;
      this.pushRadio(pickRadioLine('low_hull'));
    }

    if (this.hull <= 0) {
      this.vfx.spawnExplosion(this.px, this.py, 'boss');
      this.finishRun(false);
    }
    this.emitHud(true);
  }

  private damageEnemy(
    en: EnemyEntity,
    rawDamage: number,
    part: BossPartState | undefined,
    isCrit = false,
    isMissile = false,
    silent = false,
  ): void {
    let damage = rawDamage;
    let critVisual = isCrit;

    if (en.shieldedByAegis && en.kind !== 'aegis_drone') {
      damage *= 0.55;
    }

    if (
      this.executeMark &&
      this.executeMark.enemyId === en.id &&
      (!this.executeMark.partId || this.executeMark.partId === part?.id)
    ) {
      if (this.executeMark.guaranteedCrit) {
        damage = isCrit
          ? (rawDamage / Math.max(1.2, this.build.critMultiplier)) * 2.5
          : rawDamage * 2.5;
        if (en.shieldedByAegis && en.kind !== 'aegis_drone') damage *= 0.55;
        critVisual = true;
      } else {
        damage *= 1.25;
      }
    }

    const pos = part ? getBossPartPosition(en, part) : { x: en.x, y: en.y };
    const rounded = Math.max(1, Math.round(damage));

    if (!silent && (critVisual || isMissile || rounded >= 18)) {
      this.feel.spawnCallout(
        pos.x,
        pos.y - 12,
        critVisual ? `${rounded}!` : `${rounded}`,
        critVisual ? '#ffb84d' : isMissile ? '#ffe2c2' : '#dce6f0',
        critVisual ? 1.15 : 0.92,
        0.52,
        true,
      );
    }

    if (en.parts && part) {
      if (part.destroyed) return;
      part.hp -= damage;
      part.flash = 1;
      en.flash = 0.35;

      if (part.hp <= 0) {
        part.hp = 0;
        part.destroyed = true;
        this.vfx.spawnExplosion(pos.x, pos.y, 'boss');
        this.feel.feedback('large');
        this.bumpCombo(5);
        this.addScore(1200);
        this.pushAwacs(
          'AWACS 天眼',
          'CH-01 战术总频',
          'ace',
          `漂亮！敌舰【${part.name}】已炸毁，该侧火力永久失效！`,
        );

        if (this.hasSynergy('syn_field_logistics')) {
          this.hull = Math.min(this.build.maxHull, this.hull + 12);
          this.spawnPickup('overdrive_core', pos.x, pos.y);
          this.feel.spawnCallout(pos.x, pos.y - 24, '+12 HULL', '#5ee09b', 1, 0.75);
        }

        en.hp = en.parts.reduce((acc, p) => acc + Math.max(0, p.hp), 0);
        checkBossPhaseTransition(en, this.createEnemyBehaviorCallbacks());

        const remainingCores = en.parts.filter((p) => p.isCore && !p.destroyed);
        const remainingAny = en.parts.filter((p) => !p.destroyed);
        if (remainingCores.length === 0 || remainingAny.length === 0) {
          this.killEnemy(en);
        }
        return;
      }

      en.hp = en.parts.reduce((acc, p) => acc + Math.max(0, p.hp), 0);
      return;
    }

    en.hp -= damage;
    en.flash = 1;
    if (en.hp <= 0) this.killEnemy(en);
  }

  private killEnemy(en: EnemyEntity): void {
    const idx = this.enemies.findIndex((e) => e.id === en.id);
    if (idx < 0) return;
    this.enemies.splice(idx, 1);

    this.kills += 1;
    this.waveClearedCount += 1;
    this.codexKillsDelta[en.codexKey] = (this.codexKillsDelta[en.codexKey] ?? 0) + 1;

    const modeMeritMul = this.endlessMode ? 1.35 : 1.0;
    this.meritRun +=
      en.meritValue * this.build.meritMult * this.getDifficultyConfig().meritMult * modeMeritMul;

    this.bumpCombo(en.kind === 'boss' ? 12 : en.kind === 'elite_leader' ? 6 : 1);
    this.addScore(en.scoreValue);

    const odGain =
      en.kind === 'boss'
        ? 40
        : en.kind === 'cruise_missile'
          ? 8
          : en.kind === 'elite_leader'
            ? 18
            : en.kind === 'drone_swarm'
              ? 2.4
              : 4.5;
    this.addOverdriveCharge(odGain);

    if (en.kind === 'cruise_missile') {
      this.feel.spawnCallout(en.x, en.y - 16, 'INTERCEPT +OD', '#6be5ff', 1.05, 0.75);
    } else if (en.kind === 'aegis_drone') {
      this.vfx.spawnShockwave(en.x, en.y, 175, '#5ee0c4', 0.36, 2.4);
      this.feel.spawnCallout(en.x, en.y - 18, 'AEGIS SHATTER', '#6be5ff', 1.05, 0.75);
      for (let b = this.enemyBullets.length - 1; b >= 0; b--) {
        if (Math.hypot(this.enemyBullets[b].x - en.x, this.enemyBullets[b].y - en.y) <= 95) {
          this.enemyBullets.splice(b, 1);
        }
      }
      for (const ally of [...this.enemies]) {
        if (!this.enemies.includes(ally)) continue;
        if (Math.hypot(ally.x - en.x, ally.y - en.y) <= 175) {
          ally.stunTimer = Math.max(ally.stunTimer, 1.4);
          this.damageEnemy(ally, 65, ally.parts?.find((p) => !p.destroyed));
        }
      }
    } else if (en.kind === 'supply_transport') {
      this.spawnPickup('repair', en.x - 24, en.y);
      this.spawnPickup('overdrive_core', en.x, en.y - 12);
      this.spawnPickup('merit_box', en.x + 24, en.y + 8);
      this.feel.spawnCallout(en.x, en.y - 24, 'SUPPLY CAPTURED', '#f5d26a', 1.15, 0.9);
    } else if (en.kind === 'elite_leader') {
      this.spawnPickup('overdrive_core', en.x - 16, en.y);
      this.spawnPickup(
        this.hull < this.build.maxHull * 0.75 ? 'repair' : 'rapid_ammo',
        en.x + 16,
        en.y,
      );
      if (this.hasSynergy('syn_field_logistics')) {
        this.hull = Math.min(this.build.maxHull, this.hull + 12);
        this.spawnPickup('overdrive_core', en.x, en.y - 18);
      }
    } else if (en.kind !== 'boss') {
      const dropped = rollDroppedPickupKind(
        en.kind,
        this.build.supplyDropMult,
        this.hull / Math.max(1, this.build.maxHull),
      );
      if (dropped) this.spawnPickup(dropped, en.x, en.y);
    }

    if (en.kind === 'boss') {
      this.bossKillsInRun += 1;
      const theater = this.getActiveTheater();
      this.theatersCleared.add(theater.id);
      this.vfx.spawnExplosion(en.x, en.y, 'boss');
      this.feel.feedback('large');
      this.enemyBullets = [];
      this.warnings = [];
      this.lasers = [];

      if (!this.bossDamagedPlayer) {
        this.flawlessBossKilled = true;
        this.addScore(1500);
        this.feel.spawnCallout(this.px, this.py - 46, 'FLAWLESS KILL', '#ffe078', 1.25, 1.1);
        this.pushRadio(pickRadioLine('flawless_boss'));
      }

      this.pushAwacs(theater.boss.name, 'CH-07 敌方明码', 'enemy', theater.boss.defeatLine);
      this.checkMidRunMedals();
      this.syncMusicState();
    } else {
      const expScale = en.kind === 'interceptor' || en.kind === 'drone_swarm' ? 'small' : 'medium';
      this.vfx.spawnExplosion(en.x, en.y, expScale);
      this.feel.feedback(en.kind === 'ace_fox' || en.kind === 'elite_leader' ? 'medium' : 'small');
      if (en.kind === 'elite_leader') this.syncMusicState();
    }
  }

  private bumpCombo(amount: number): void {
    this.combo += amount;
    this.comboTimer = 4.2;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    for (const milestone of [50, 100, 200]) {
      if (this.combo >= milestone && !this.comboMilestonesHit.has(milestone)) {
        this.comboMilestonesHit.add(milestone);
        this.pushRadio(pickRadioLine('combo_milestone', String(milestone)));
        this.checkMidRunMedals();
      }
    }
  }

  private addScore(base: number): void {
    const comboRate = this.dailyMods.has('ace_duel') ? 0.052 : 0.035;
    this.score += Math.round(base * (1 + Math.min(5, this.combo * comboRate)));
  }

  private buildMedalContext(clearedCampaign: boolean): RunMedalContext {
    return {
      clearedCampaign,
      gameMode: this.gameMode,
      difficulty: this.difficulty,
      jetId: this.jetId,
      score: this.score,
      wave: this.globalWave,
      kills: this.kills,
      maxCombo: this.maxCombo,
      grazeCount: this.grazeCount,
      durationSec: Math.round(this.durationSec),
      bossKillsInRun: this.bossKillsInRun,
      flawlessBossKilled: this.flawlessBossKilled,
      synergiesCount: this.build.activeSynergies.length,
      overclocksCount: this.build.overclockCount,
      theatersCleared: Array.from(this.theatersCleared),
      save: this.saveRef,
    };
  }

  private checkMidRunMedals(): void {
    const newly = evaluateRunMedals(this.buildMedalContext(false)).filter(
      (m) => m.id !== 'first_sortie' && !this.runAwardedMedalIds.has(m.id),
    );
    for (const medal of newly) {
      this.runAwardedMedalIds.add(medal.id);
      this.runUnlockedMedals.push(medal);
      audio.playMedalUnlock();
      this.feel.pushBanner(
        `MEDAL UNLOCKED · ${medal.code}`,
        medal.name,
        `${medal.description} (+${medal.meritReward} 功勋)`,
        'medal',
        3.4,
      );
      this.callbacks.onMedalUnlocked?.(medal);
    }
  }

  private syncMusicState(): void {
    let target: 'hangar' | 'combat' | 'boss' | 'overdrive' = 'hangar';
    if (this.mode === 'playing' || this.mode === 'airdrop') {
      if (this.overdriveTimer > 0) target = 'overdrive';
      else if (this.enemies.some((e) => e.kind === 'boss' || e.kind === 'elite_leader')) {
        target = 'boss';
      } else {
        target = 'combat';
      }
    }
    if (target !== this.lastMusicState) {
      this.lastMusicState = target;
      audio.setMusicState(target);
    }
  }

  private pushRadio(line: RadioLine): void {
    this.pushAwacs(line.sender, line.channel, line.level, line.text);
  }

  private pushAwacs(
    sender: string,
    channel: string,
    level: AwacsMessage['level'],
    text: string,
  ): void {
    const mins = Math.floor(this.durationSec / 60);
    const secs = Math.floor(this.durationSec % 60);
    const timeText = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    this.awacsFeed.unshift({ id: this.awacsSeq++, timeText, sender, channel, level, text });
    if (this.awacsFeed.length > 16) this.awacsFeed.pop();
    if (this.mode === 'playing' || this.mode === 'airdrop') {
      audio.playAwacsBeep(level);
    }
  }

  private finishRun(clearedCampaign: boolean): void {
    const theater = this.getActiveTheater();
    const jet = JET_SPECS[this.jetId];

    const finishMedals = evaluateRunMedals(this.buildMedalContext(clearedCampaign));
    let anyFinishNew = false;
    for (const m of finishMedals) {
      if (!this.runAwardedMedalIds.has(m.id)) {
        this.runAwardedMedalIds.add(m.id);
        this.runUnlockedMedals.push(m);
        anyFinishNew = true;
        this.callbacks.onMedalUnlocked?.(m);
      }
    }
    if (anyFinishNew) audio.playMedalUnlock();

    const clearBonus = clearedCampaign
      ? this.gameMode === 'daily' && this.dailyBriefing
        ? this.dailyBriefing.bonusMerit
        : this.gameMode === 'boss_rush'
          ? 140
          : 120
      : Math.floor(this.score / 900);

    const totalRunMerit = Math.max(0, Math.round(this.meritRun) + clearBonus);
    const medalBonusMerit = this.runUnlockedMedals.reduce((sum, m) => sum + m.meritReward, 0);
    const newLiveries = this.runUnlockedMedals
      .filter((m) => !!m.liveryUnlock)
      .map((m) => getLiveryKey(m.liveryUnlock!.jetId, m.liveryUnlock!.livery));

    const log: FlightLogEntry = {
      id: `${Date.now()}-${Math.floor(Math.random() * 9999)}`,
      dateIso: new Date().toISOString(),
      jetId: this.jetId,
      jetName: `${jet.code} ${jet.name}`,
      livery: this.livery,
      gameMode: this.gameMode,
      difficulty: this.difficulty,
      score: this.score,
      wave: this.globalWave,
      theaterIndex: theater.index,
      theaterName: theater.name,
      kills: this.kills,
      maxCombo: this.maxCombo,
      grazeCount: this.grazeCount,
      durationSec: Math.round(this.durationSec),
      clearedCampaign,
      endlessMode: this.endlessMode,
      grade: computeRunGrade(clearedCampaign, this.score),
      meritEarned: totalRunMerit,
      upgrades: this.equippedUpgrades.map((u) => ({ ...u })),
      synergies: [...this.build.activeSynergies],
      medalsEarned: this.runUnlockedMedals.map((m) => m.id),
    };

    const extras: FlightLogRecordExtras = {
      bossKillsInRun: this.bossKillsInRun,
      codexKillsDelta: { ...this.codexKillsDelta },
      newMedals: this.runUnlockedMedals.map((m) => m.id),
      newLiveries,
      medalBonusMerit,
      dailyClearedDate:
        clearedCampaign && this.gameMode === 'daily' && this.dailyBriefing
          ? this.dailyBriefing.dateKey
          : undefined,
      bossRushCleared: clearedCampaign && this.gameMode === 'boss_rush' ? true : undefined,
      bossRushDurationSec:
        clearedCampaign && this.gameMode === 'boss_rush'
          ? Math.round(this.durationSec * 100) / 100
          : undefined,
    };

    this.pushRadio(pickRadioLine(clearedCampaign ? 'victory' : 'defeat'));

    this.mode = clearedCampaign ? 'campaign_clear' : 'gameover';
    this.syncMusicState();
    this.emitHud(true);

    this.callbacks.onRunFinished({
      log,
      clearedCampaign,
      extras,
      unlockedMedals: [...this.runUnlockedMedals],
    });
  }

  private emitHud(force: boolean): void {
    if (!force && this.mode === 'title') return;
    const theater = this.getActiveTheater();
    const jet = JET_SPECS[this.jetId];
    const boss = this.enemies.find((e) => e.kind === 'boss');
    const readyLocks = this.locks.filter((l) => l.progress >= 1).length;

    const snapshot: HudSnapshot = {
      mode: this.mode,
      gameMode: this.gameMode,
      difficulty: this.difficulty,
      jetId: this.jetId,
      livery: this.livery,
      hull: Math.ceil(this.hull),
      maxHull: Math.ceil(this.build.maxHull),
      shield: Math.ceil(this.shield),
      maxShield: Math.ceil(this.build.maxShield),
      shieldRecharging:
        this.timeSinceHit >= this.build.shieldRegenDelay && this.shield < this.build.maxShield,
      score: this.score,
      meritRun: Math.round(this.meritRun),
      combo: this.combo,
      maxCombo: this.maxCombo,
      grazeCount: this.grazeCount,
      kills: this.kills,
      overdriveCharge: Math.round(this.overdriveCharge),
      overdriveActive: this.overdriveTimer > 0,
      overdriveName: jet.overdriveName,
      locksCount: readyLocks,
      maxLocks: this.build.maxLocks,
      salvoCooldown: this.salvoCooldown,
      salvoCooldownMax: this.salvoCooldownMax,
      flareCooldown: this.flareCooldown,
      flareCooldownMax: this.build.flareCooldown,
      ciwsLevel: this.build.ciwsLevel,
      wingmanCount: this.build.wingmanCount,
      autoSalvo: this.autoSalvo,
      ecmJammed: this.ecmJammed,
      rwrThreatCount: this.rwrThreats.length,
      rerollsLeft: this.rerollsLeft,
      theaterIndex: theater.index,
      theaterName: theater.name,
      theaterCode: theater.code,
      theaterAltitude: theater.altitude,
      waveInTheater: this.waveInTheater,
      globalWave: this.globalWave,
      endlessMode: this.endlessMode,
      waveProgress: Math.min(1, this.waveClearedCount / Math.max(1, this.waveTotalEnemies)),
      bossActive: !!boss,
      bossName: theater.boss.name,
      bossCodename: theater.boss.codename,
      bossPhase: boss?.bossPhase ?? 1,
      bossHpRatio: boss ? Math.max(0, boss.hp / Math.max(1, boss.maxHp)) : 0,
      bossParts: boss?.parts
        ? boss.parts.map((p) => ({
            id: p.id,
            name: p.name,
            hpRatio: Math.max(0, p.hp / Math.max(1, p.maxHp)),
            destroyed: p.destroyed,
            isCore: p.isCore,
          }))
        : [],
      equippedUpgrades: this.equippedUpgrades,
      activeSynergies: [...this.build.activeSynergies],
      awacsFeed: this.awacsFeed,
      durationSec: this.durationSec,
      fps: Math.round(this.fpsSmooth),
      dailyCode: this.dailyBriefing?.operationCode,
    };

    this.callbacks.onHudUpdate(snapshot);
  }

  private render(): void {
    const theater = this.getActiveTheater();
    const jet = JET_SPECS[this.jetId];
    const rollProgress = this.rollTimer > 0 ? 1 - this.rollTimer / this.rollDuration : 0;

    const rc: CombatRenderContext = {
      mode: this.mode,
      worldH: this.worldH,
      offsetX: this.offsetX,
      scrollY: this.scrollY,
      timeSec: this.timeSec,
      theater,
      jetId: this.jetId,
      livery: this.livery,
      overdriveId: jet.overdriveId,
      overdriveActive: this.overdriveTimer > 0,
      overdriveRatio:
        this.overdriveTimer / Math.max(0.1, this.overdriveState.durationActive),
      px: this.px,
      py: this.py,
      pvx: this.pvx,
      pvy: this.pvy,
      bankAngle: this.bankAngle,
      hitJitter: this.hitJitter,
      rollProgress,
      stealthAlpha: this.stealthAlpha,
      shieldFlash: this.shieldFlash,
      hullFlash: this.hullFlash,
      radarSweepPhase: this.radarSweepPhase,
      ewAuraRadius: this.getEffectiveEwAuraRadius(),
      ecmJammed: this.ecmJammed,
      rwrThreats: this.rwrThreats,
      build: this.build,
      settings: this.settings,
      clouds: this.vfx.clouds,
      contrailLeft: this.contrailLeft,
      contrailRight: this.contrailRight,
      cruiseTelegraphs: this.cruiseTelegraphs,
      warnings: this.warnings,
      lasers: this.lasers,
      burnZones: this.burnZones,
      pickups: this.pickups,
      enemies: this.enemies,
      debris: this.vfx.debris,
      lingeringTrails: this.vfx.lingeringTrails,
      missiles: this.missiles,
      flares: this.flares,
      playerBullets: this.playerBullets,
      muzzleFlashes: this.vfx.muzzleFlashes,
      wingmen: this.getWingmanPositions(),
      shockwaves: this.vfx.shockwaves,
      electricArcs: this.vfx.electricArcs,
      ciwsBursts: this.vfx.ciwsBursts,
      enemyBullets: this.enemyBullets,
      particles: this.vfx.particles,
      locks: this.locks,
      executeMark: this.executeMark,
      feel: this.feel,
      weather: this.weather,
      getBossPartPos: getBossPartPosition,
    };

    renderCombatFrame(this.ctx, rc);
  }
}
