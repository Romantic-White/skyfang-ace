import type {
  AwacsMessage,
  CorridorChoice,
  CorridorNodeKind,
  DailyBriefing,
  DamageBreakdown,
  DifficultyId,
  EquippedUpgradeEntry,
  FieldShopOffer,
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
  SpWeaponId,
  SpWeaponSpec,
  StyleRank,
  TheaterId,
  TheaterSpec,
  UpgradeDef,
  UserSettings,
} from '../types';
import { JET_SPECS, getLiveryKey } from '../data/jets';
import { SP_WEAPONS } from '../data/spWeapons';
import { CORRIDOR_SPECS, rollNextCorridorChoices } from '../data/corridors';
import {
  STYLE_RANK_CONFIG,
  STYLE_RANK_ORDER,
  computeSortieXp,
  getJetMastery,
  getPilotRank,
  resolveStyleRank,
} from '../data/ranks';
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
  type AlliedStrike,
  type BossDeathCascade,
  type BossPartState,
  type BurnZone,
  type CancelShard,
  type CombatRenderContext,
  type CruiseTelegraph,
  type DifficultyConfig,
  type EmlBeam,
  type EnemyBullet,
  type EnemyEntity,
  type ExecuteMarkState,
  type Flare,
  type GameCallbacks,
  type HazardLane,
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
  createFieldShopOffers,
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
import {
  FirstRunTutorialTracker,
  applyCorridorToWaveSchedule,
  createAlliedSupportSalvo,
  createHazardLane,
  createHvtAceEntity,
} from './midWaveEvents';
import { renderCombatFrame } from './combatRenderer';

export { PLAYFIELD_W };
export type { AirdropPromptPayload, RunFinishPayload, GameCallbacks };

type DamageSource = keyof DamageBreakdown;

interface PendingRippleMissile {
  delay: number;
  side: -1 | 1;
  offsetIdx: number;
  fanAngle: number;
  targetEnemyId: number;
  targetPartId?: string;
  damage: number;
  speed: number;
  blastRadius: number;
  isMini: boolean;
  spWeaponKind: SpWeaponId;
  pierceShields: boolean;
  clearsBullets: boolean;
  splitOnHit: boolean;
  source: DamageSource;
}

interface PendingKilledBoss {
  scoreValue: number;
  meritValue: number;
  theaterId: TheaterId;
  bossName: string;
  defeatLine: string;
  codexKey: string;
}

const MAX_ACTIVE_SHARDS = 96;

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
  private tutorial = new FirstRunTutorialTracker();
  private settings: UserSettings;

  // Session & Mode state
  private mode: GameModeState = 'title';
  private gameMode: GameModeType = 'campaign';
  private difficulty: DifficultyId = 'standard';
  private jetId: JetId = 'j20';
  private livery: LiveryId = 'standard';
  private spWeaponId: SpWeaponId = 'aam_std';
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
  private rollDurationActive = 0.58;
  private readonly rollDuration = 0.58;
  private flareCooldown = 0;
  private cannonTimer = 0;
  private wingmanFireTimer = 0;
  private wingmanBeamTimer = 1.4;
  private ciwsTimer = 0;
  private empTimer = 8;
  private salvoCooldown = 0;
  private baseSalvoCooldownMax = BASE_SALVO_COOLDOWN;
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
  private playerDamageSmokeTimer = 0;
  private vulcanHeat = 0;
  private vulcanHeatDecayDelay = 0;

  // Contrails
  private contrailLeft: Array<{ x: number; y: number; alpha: number }> = [];
  private contrailRight: Array<{ x: number; y: number; alpha: number }> = [];

  // Progression, Telemetry, Style Rank & Codex/Medal tracking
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

  // Style rank state
  private stylePoints = 0;
  private styleRank: StyleRank = 'D';
  private styleProgress = 0;
  private styleMult = 1.0;
  private maxStyleRank: StyleRank = 'D';
  private styleAceRadioFired = false;
  private salvoKillWindow = 0;
  private salvoKillCount = 0;

  // Shards, Damage Breakdown & Mid-Wave Event state
  private cancelShards: CancelShard[] = [];
  private cancelShardsCollected = 0;
  private shardChainCount = 0;
  private shardChainResetTimer = 0;
  private shardMeritAccum = 0;
  private shardKindToggle = false;
  private damageBreakdown: DamageBreakdown = {
    cannon: 0,
    missile: 0,
    wingman: 0,
    synergy: 0,
    overdrive: 0,
  };
  private hvtKillsInRun = 0;
  private hvtScheduledDelay: number | null = null;
  private alliedSupportUsedInTheater = false;
  private alliedStrikes: AlliedStrike[] = [];
  private hazardLanes: HazardLane[] = [];
  private hazardLaneTimer = 3.5;
  private tutorialCompletedThisRun = false;

  // Tactical Corridors & Field Requisition Shop
  private currentCorridor: CorridorNodeKind = 'standard';
  private corridorChoices: CorridorChoice[] = [];
  private selectedCorridorId: CorridorNodeKind = 'standard';
  private shopOffers: FieldShopOffer[] = [];
  private airdropPicksLeft = 1;
  private blackMarketEntered = false;
  private lastAirdropWaveLabel = '';
  private lastAirdropIsBlackMarket = false;

  // Boss Death Slow-Mo Cascade
  private bossDeathCascade: BossDeathCascade | null = null;
  private pendingKilledBoss: PendingKilledBoss | null = null;

  // Core combat entities
  private nextId = 1;
  private enemies: EnemyEntity[] = [];
  private playerBullets: PlayerBullet[] = [];
  private missiles: HomingMissile[] = [];
  private pendingRippleMissiles: PendingRippleMissile[] = [];
  private emlBeams: EmlBeam[] = [];
  private enemyBullets: EnemyBullet[] = [];
  private ewSlowedBulletIds = new Set<number>();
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

  // Non-invasive source attribution without modifying combatTypes.ts
  private missileDamageSources = new WeakMap<HomingMissile, DamageSource>();
  private burnZoneDamageSources = new WeakMap<BurnZone, DamageSource>();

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
    this.spWeaponId = save.selectedSpWeapon ?? 'aam_std';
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
        const prevX = this.px;
        const prevY = this.py;
        this.px = Math.max(28, Math.min(PLAYFIELD_W - 28, this.px + dx * 1.15));
        this.py = Math.max(60, Math.min(this.worldH - 44, this.py + dy * 1.15));
        this.pvx = dx * 28;
        const dist = Math.hypot(this.px - prevX, this.py - prevY);
        if (this.tutorial.recordMovement(dist)) {
          audio.playUiClick();
          this.feel.spawnCallout(this.px, this.py - 34, 'STEP 1/3 OK', '#5ee09b', 0.95, 0.65);
        }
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
      this.spWeaponId = save.selectedSpWeapon ?? 'aam_std';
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

  private getSpSpec(): SpWeaponSpec {
    return SP_WEAPONS[this.spWeaponId] ?? SP_WEAPONS.aam_std;
  }

  private getEffectiveMaxLocks(): number {
    return Math.max(1, Math.round(this.build.maxLocks * this.getSpSpec().lockCapMult));
  }

  private getEffectiveLockSpeed(): number {
    return (
      this.build.lockSpeed *
      this.getSpSpec().lockSpeedMult *
      (this.hasApex('multilock_array') ? 1.35 : 1)
    );
  }

  private getEffectiveSalvoCooldownMax(): number {
    return (
      this.baseSalvoCooldownMax *
      this.getSpSpec().cooldownMult *
      this.build.spWeaponCooldownMult
    );
  }

  private getEffectiveShieldDelay(): number {
    return this.build.shieldRegenDelay * (this.hasApex('shield_overcharge') ? 0.5 : 1);
  }

  private hasSynergy(id: string): boolean {
    return this.build.activeSynergies.includes(id);
  }

  private hasApex(id: string): boolean {
    return this.build.apexUpgrades.includes(id);
  }

  public startNewSortie(
    jetId: JetId,
    save: SaveDataV1,
    options?: {
      gameMode?: GameModeType;
      difficulty?: DifficultyId;
      livery?: LiveryId;
      spWeaponId?: SpWeaponId;
    },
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
    this.spWeaponId = options?.spWeaponId ?? save.selectedSpWeapon ?? 'aam_std';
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
    this.baseSalvoCooldownMax = applyDailyBuildModifiers(this.build, this.dailyMods).salvoCooldownMax;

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
    this.rollDurationActive = this.rollDuration;
    this.flareCooldown = 0;
    this.cannonTimer = 0;
    this.wingmanFireTimer = 0;
    this.wingmanBeamTimer = 1.4;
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
    this.playerDamageSmokeTimer = 0;
    this.vulcanHeat = 0;
    this.vulcanHeatDecayDelay = 0;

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

    // Reset v2.0 progression & combat telemetry
    this.stylePoints = 0;
    this.styleRank = 'D';
    this.styleProgress = 0;
    this.styleMult = 1.0;
    this.maxStyleRank = 'D';
    this.styleAceRadioFired = false;
    this.salvoKillWindow = 0;
    this.salvoKillCount = 0;
    audio.setStyleIntensity(0);

    this.cancelShardsCollected = 0;
    this.shardChainCount = 0;
    this.shardChainResetTimer = 0;
    this.shardMeritAccum = 0;
    this.shardKindToggle = false;
    this.damageBreakdown = { cannon: 0, missile: 0, wingman: 0, synergy: 0, overdrive: 0 };
    this.hvtKillsInRun = 0;
    this.hvtScheduledDelay = null;
    this.alliedSupportUsedInTheater = false;
    this.hazardLaneTimer = 3.5;

    this.currentCorridor = this.gameMode === 'boss_rush' ? 'flagship' : 'standard';
    this.corridorChoices = [];
    this.selectedCorridorId = 'standard';
    this.shopOffers = [];
    this.airdropPicksLeft = 1;
    this.blackMarketEntered = false;
    this.lastAirdropWaveLabel = '';
    this.lastAirdropIsBlackMarket = false;

    this.tutorialCompletedThisRun = false;
    this.tutorial.reset(!save.tutorialDone && this.gameMode !== 'boss_rush');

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
    this.pendingRippleMissiles = [];
    this.emlBeams = [];
    this.enemyBullets = [];
    this.ewSlowedBulletIds.clear();
    this.flares = [];
    this.warnings = [];
    this.cruiseTelegraphs = [];
    this.lasers = [];
    this.pickups = [];
    this.burnZones = [];
    this.locks = [];
    this.cancelShards = [];
    this.alliedStrikes = [];
    this.hazardLanes = [];
    this.bossDeathCascade = null;
    this.pendingKilledBoss = null;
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
    this.currentCorridor = 'standard';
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
    this.spWeaponId = this.saveRef.selectedSpWeapon ?? 'aam_std';
    this.difficulty = this.saveRef.difficulty;
    this.gameMode = this.saveRef.gameMode;
    this.build = computeInitialBuild(this.jetId, this.saveRef, this.difficulty);
    this.hull = this.build.maxHull;
    this.shield = this.build.maxShield;
    this.timeSinceHit = 10;
    this.hitInvuln = 0;
    this.rollTimer = 0;
    this.rollDurationActive = this.rollDuration;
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
    this.playerDamageSmokeTimer = 0;
    this.vulcanHeat = 0;
    this.vulcanHeatDecayDelay = 0;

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

    this.stylePoints = 0;
    this.styleRank = 'D';
    this.styleProgress = 0;
    this.styleMult = 1.0;
    this.maxStyleRank = 'D';
    this.styleAceRadioFired = false;
    audio.setStyleIntensity(0);

    this.currentCorridor = 'standard';
    this.corridorChoices = [];
    this.selectedCorridorId = 'standard';
    this.shopOffers = [];
    this.airdropPicksLeft = 1;
    this.blackMarketEntered = false;
    this.hvtKillsInRun = 0;
    this.hvtScheduledDelay = null;
    this.alliedSupportUsedInTheater = false;
    this.tutorial.reset(false);
    this.tutorialCompletedThisRun = false;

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
    const spSpec = this.getSpSpec();

    // 1. EML Railgun Beam fires straight up from the nose regardless of lock count
    if (spSpec.isRailgunBeam) {
      this.fireEmlRailgunBeam();
      this.locks = [];
      if (this.tutorial.recordSalvo()) {
        audio.playUiClick();
        this.feel.spawnCallout(this.px, this.py - 34, 'STEP 2/3 OK', '#5ee09b', 0.95, 0.65);
      }
      this.emitHud(true);
      return true;
    }

    const readyLocks = this.locks.filter((l) => l.progress >= 1);
    const maxLocks = this.getEffectiveMaxLocks();
    let targets: Array<{ enemyId: number; partId?: string }>;

    if (readyLocks.length > 0) {
      targets = readyLocks.map((l) => ({ enemyId: l.enemyId, partId: l.partId }));
      this.locks = [];
    } else {
      targets = this.collectValidTargets()
        .slice(0, Math.min(4, maxLocks))
        .map((t) => ({ enemyId: t.enemyId, partId: t.partId }));
    }

    // 2. IEWS Electronic Pulse Ring can also fire defensively when bullets are near
    if (spSpec.isEwWave) {
      if (targets.length === 0 && this.enemyBullets.length === 0) return false;
      this.fireIewsPulseSalvo(targets, false);
      if (this.tutorial.recordSalvo()) {
        audio.playUiClick();
        this.feel.spawnCallout(this.px, this.py - 34, 'STEP 2/3 OK', '#5ee09b', 0.95, 0.65);
      }
      this.emitHud(true);
      return true;
    }

    if (targets.length === 0) return false;
    this.launchMissilesAt(targets, false);
    if (this.tutorial.recordSalvo()) {
      audio.playUiClick();
      this.feel.spawnCallout(this.px, this.py - 34, 'STEP 2/3 OK', '#5ee09b', 0.95, 0.65);
    }
    this.emitHud(true);
    return true;
  }

  public triggerBarrelRoll(): boolean {
    if (this.mode !== 'playing' || this.flareCooldown > 0 || this.rollTimer > 0) return false;

    const hasPhoenixApex = this.hasApex('flare_blast');
    this.rollDurationActive = this.rollDuration + (hasPhoenixApex ? 0.25 : 0);
    this.rollTimer = this.rollDurationActive;
    this.flareCooldown = this.build.flareCooldown;
    audio.playFlareRoll();
    this.vfx.spawnVaporCone(this.px, this.py, 68, 'rgba(235, 246, 255, 0.88)');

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

    // Apex flare_blast: 170px Phoenix Fire Ring clearing bullets & burning enemies
    if (hasPhoenixApex) {
      const ringRadius = 170;
      this.vfx.spawnShockwave(this.px, this.py, ringRadius, '#ff8b38', 0.42, 3.4);
      this.vfx.spawnShockwave(this.px, this.py, ringRadius * 0.68, '#ffe078', 0.3, 2.2);
      for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
        const eb = this.enemyBullets[i];
        if (Math.hypot(eb.x - this.px, eb.y - this.py) <= ringRadius) {
          this.vfx.spawnRicochetSparks(eb.x, eb.y, 0, -1, 3);
          this.enemyBullets.splice(i, 1);
        }
      }
      const burnDmg = 48 * Math.max(1, this.build.flareBlastLevel);
      for (const en of [...this.enemies]) {
        if (!this.enemies.includes(en)) continue;
        if (Math.hypot(en.x - this.px, en.y - this.py) <= ringRadius + en.radius) {
          en.burnTimer = Math.max(en.burnTimer, 3.6);
          en.burnDps = Math.max(en.burnDps, 28);
          this.damageEnemy(en, burnDmg, en.parts?.find((p) => !p.destroyed), false, false, false, 'synergy');
        }
      }
      this.feel.spawnCallout(this.px, this.py - 46, 'PHOENIX RING', '#ff9f4d', 1.15, 0.85);
    }

    if (this.hasSynergy('syn_thermal_emp')) {
      this.triggerEmpShockwave(240, true);
      this.feel.spawnCallout(this.px, this.py - 56, 'THERMAL EMP', '#ff9f4d', 1.15, 0.85);
    }

    if (this.tutorial.recordFlare()) {
      this.tutorialCompletedThisRun = true;
      audio.playUpgradeConfirm();
      this.feel.spawnCallout(this.px, this.py - 42, 'TRAINING COMPLETE', '#5ee09b', 1.15, 1.0);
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

  public selectNextCorridor(kind: CorridorNodeKind): void {
    if (this.mode !== 'airdrop') return;
    if (!this.corridorChoices.some((c) => c.id === kind)) return;
    this.selectedCorridorId = kind;
    audio.playCorridorSelect();
    this.emitAirdropPrompt();
  }

  public buyFieldShopOffer(offerId: FieldShopOffer['id']): boolean {
    if (this.mode !== 'airdrop') return false;
    const offer = this.shopOffers.find((o) => o.id === offerId);
    if (!offer || offer.purchased || Math.round(this.meritRun) < offer.cost) return false;

    this.meritRun = Math.max(0, this.meritRun - offer.cost);
    offer.purchased = true;

    switch (offer.id) {
      case 'field_repair': {
        const heal = Math.max(25, Math.round(this.build.maxHull * 0.35));
        this.hull = Math.min(this.build.maxHull, this.hull + heal);
        this.shield = this.build.maxShield;
        if (this.hull / this.build.maxHull > 0.45) this.lowHullWarned = false;
        this.pushAwacs('地勤整备', 'CH-03 战地采购', 'info', `战地维修完成：修复 +${heal} 装甲并回满护盾。`);
        break;
      }
      case 'extra_reroll':
        this.rerollsLeft += 2;
        this.pushAwacs('地勤整备', 'CH-03 战地采购', 'info', '额外获取 +2 次空投频道刷新权限。');
        break;
      case 'overdrive_boost':
        this.overdriveCharge = Math.min(100, this.overdriveCharge + 60);
        this.pushAwacs('地勤整备', 'CH-03 战地采购', 'ace', '高能超载电容注入完毕（+60% 充能）！');
        break;
      case 'extra_module':
        this.airdropPicksLeft += 1;
        this.pushAwacs('地勤整备', 'CH-03 战地采购', 'ace', '额外战术挂架扩容就绪，本轮可多选 1 项模块！');
        break;
    }

    audio.playShopBuy();
    this.emitAirdropPrompt();
    this.emitHud(true);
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
    let entry = this.equippedUpgrades.find((e) => e.id === def.id);
    if (entry) {
      entry.count = nextCount;
    } else {
      entry = {
        id: def.id,
        name: def.name,
        count: nextCount,
        rarity: def.rarity,
        icon: def.icon,
      };
      this.equippedUpgrades.push(entry);
    }

    audio.playUpgradeConfirm();
    this.pushAwacs('地勤整备', 'CH-03 后勤空投', 'info', `战术模块【${def.name}】挂载完成！`);
    this.pendingAirdropChoices = [];

    // Check Core Module Level-3 Apex Evolution
    if (
      def.maxStacks > 0 &&
      nextCount === def.maxStacks &&
      def.apexName &&
      !this.build.apexUpgrades.includes(def.id)
    ) {
      this.build.apexUpgrades.push(def.id);
      entry.apex = true;
      audio.playApexAwaken();
      this.feel.pushBanner('APEX AWAKENED', def.apexName, def.apexDesc ?? '', 'synergy', 3.5);
      this.pushRadio(pickRadioLine('apex_awakened', def.id));
    }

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
    this.advanceWaveAfterAirdrop();
    this.emitHud(true);
  }

  public rerollAirdrop(): boolean {
    if (this.mode !== 'airdrop' || this.rerollsLeft <= 0) return false;
    this.rerollsLeft -= 1;
    audio.playUiClick();
    const excludeIds = new Set(this.pendingAirdropChoices.map((u) => u.id));
    this.openAirdropSelection(this.bossRushPacksRemaining > 0, excludeIds, true);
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
    this.advanceWaveAfterAirdrop();
    this.emitHud(true);
  }

  private advanceWaveAfterAirdrop(): void {
    if (this.bossRushPacksRemaining > 0) {
      this.bossRushPacksRemaining -= 1;
      if (this.bossRushPacksRemaining > 0) {
        this.openAirdropSelection(true);
        return;
      }
      this.currentCorridor = 'flagship';
      this.mode = 'playing';
      this.setupWave(this.theaterSeqIdx, 5, this.globalWave);
      this.syncMusicState();
      return;
    }

    // If player purchased extra_module in Field Shop, let them pick another card in this airdrop!
    if (this.airdropPicksLeft > 1) {
      this.airdropPicksLeft -= 1;
      this.openAirdropSelection(false, undefined, true);
      return;
    }

    this.globalWave += 1;
    if (this.gameMode === 'boss_rush') {
      this.theaterSeqIdx += 1;
      this.waveInTheater = 5;
      this.currentCorridor = 'flagship';
    } else if (this.waveInTheater >= 5) {
      this.waveInTheater = 1;
      this.theaterSeqIdx = (this.theaterSeqIdx + 1) % this.theaterSequence.length;
      this.currentCorridor = this.selectedCorridorId;
    } else {
      this.waveInTheater += 1;
      this.currentCorridor = this.waveInTheater === 5 ? 'flagship' : this.selectedCorridorId;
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
      this.alliedSupportUsedInTheater = false;
    }

    this.waveSpawnQueue = [];
    this.waveElapsed = 0;
    this.waveClearedCount = 0;
    this.warnings = [];
    this.cruiseTelegraphs = [];
    this.lasers = [];
    this.hazardLanes = [];
    this.hvtScheduledDelay = null;

    if (this.currentCorridor === 'black_market') {
      this.blackMarketEntered = true;
      this.checkMidRunMedals();
    } else if (this.currentCorridor === 'ecm_storm') {
      this.overdriveCharge = Math.min(100, this.overdriveCharge + 50);
      this.hazardLaneTimer = 2.8;
    }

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

    const baseSchedule = buildWaveSchedule(
      theater.id,
      waveInTheater,
      globalWave,
      this.difficulty,
      this.runRng,
      Array.from(this.dailyMods),
    );
    const schedule = applyCorridorToWaveSchedule(
      this.currentCorridor,
      baseSchedule,
      theater.id,
      waveInTheater,
      this.runRng,
    );
    this.waveSpawnQueue = schedule.events;
    this.waveTotalEnemies = Math.max(1, schedule.totalCount);

    // Schedule HVT Ace Intruder on Wave 2 or Wave 4 (~45%, guaranteed on ace_intercept)
    if (
      this.gameMode !== 'boss_rush' &&
      (waveInTheater === 2 || waveInTheater === 4) &&
      (this.currentCorridor === 'ace_intercept' || this.runRng() < 0.45)
    ) {
      this.hvtScheduledDelay = 3.2 + this.runRng() * 2.4;
    }

    if (waveInTheater === 1) {
      this.pushRadio(pickRadioLine('theater_enter', theater.id));
      if (this.currentCorridor !== 'standard' && this.currentCorridor !== 'flagship') {
        this.pushRadio(pickRadioLine('corridor_enter', this.currentCorridor));
      }
      this.feel.pushBanner(
        `${theater.code} · ${theater.altitude}`,
        theater.name,
        `${theater.envHazardLabel} · ${schedule.formationTitle}`,
        'hud',
        3.2,
      );
    } else if (this.currentCorridor !== 'standard') {
      const corSpec = CORRIDOR_SPECS[this.currentCorridor];
      this.pushRadio(pickRadioLine('corridor_enter', this.currentCorridor));
      this.feel.pushBanner(
        `${corSpec.code} · ${corSpec.tag}`,
        corSpec.name,
        corSpec.summary,
        corSpec.risk === 'high' ? 'alert' : corSpec.risk === 'medium' ? 'amber' : 'hud',
        3.0,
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

    const cascadeActive = this.mode === 'playing' && this.bossDeathCascade !== null;
    const scrollBoost = this.mode === 'playing' && this.overdriveTimer > 0 ? 1.4 : 1;
    const simDt = this.feel.step(realDt, cascadeActive ? 0.28 : 1);
    const envDt = this.mode === 'playing' ? simDt : realDt;

    this.scrollY += 94 * scrollBoost * envDt;
    this.vfx.updateClouds(envDt, scrollBoost, this.worldH);
    this.weather.update(envDt, this.worldH);

    if (this.mode !== 'playing') return;

    const dt = simDt;
    const jet = JET_SPECS[this.jetId];
    const enemyDt =
      this.overdriveTimer > 0 && jet.overdriveId === 'ghost_bullet_time' ? dt * 0.52 : dt;

    this.durationSec += realDt;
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

    if (this.salvoKillWindow > 0) {
      this.salvoKillWindow -= realDt;
      if (this.salvoKillWindow <= 0) this.salvoKillCount = 0;
    }

    if (this.shardChainResetTimer > 0) {
      this.shardChainResetTimer -= realDt;
      if (this.shardChainResetTimer <= 0) this.shardChainCount = 0;
    }

    // Vulcan Overdrive Apex heat decay out of combat
    if (this.vulcanHeatDecayDelay > 0) {
      this.vulcanHeatDecayDelay = Math.max(0, this.vulcanHeatDecayDelay - dt);
    } else if (this.vulcanHeat > 0) {
      this.vulcanHeat = Math.max(0, this.vulcanHeat - 0.14 * dt);
    }

    // Combat Style Rank smooth decay (paused during boss death slow-mo)
    if (!cascadeActive && this.stylePoints > 0) {
      const cfg = STYLE_RANK_CONFIG[this.styleRank];
      this.stylePoints = Math.max(0, this.stylePoints - cfg.decayPerSec * dt);
      this.refreshStyleRank(false);
    }

    // Player low-hull damage smoke trail
    if (this.hull / Math.max(1, this.build.maxHull) < 0.35) {
      this.playerDamageSmokeTimer -= dt;
      if (this.playerDamageSmokeTimer <= 0) {
        this.playerDamageSmokeTimer = 0.08;
        this.vfx.spawnPlayerDamageSmoke(this.px + 10, this.py + 12);
      }
    }

    if (this.overdriveTimer <= 0 && this.overdriveCharge >= 100 && !cascadeActive) {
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

    if (this.comboTimer > 0 && !cascadeActive) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this.timeSinceHit += dt;
    if (this.timeSinceHit >= this.getEffectiveShieldDelay() && this.shield < this.build.maxShield) {
      this.shield = Math.min(this.build.maxShield, this.shield + this.build.shieldRegenRate * dt);
    }

    this.ecmJammed = this.bossEcmJamTimer > 0 || this.enemies.some((e) => e.kind === 'ew_jammer');

    const prevPx = this.px;
    const prevPy = this.py;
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

    const movedDist = Math.hypot(this.px - prevPx, this.py - prevPy);
    if (movedDist > 0.2 && this.tutorial.recordMovement(movedDist)) {
      audio.playUiClick();
      this.feel.spawnCallout(this.px, this.py - 34, 'STEP 1/3 OK', '#5ee09b', 0.95, 0.65);
    }

    this.updatePendingRippleMissiles(dt);
    this.updateEmlBeams(dt);
    this.updateWeaponsAndSystems(dt);
    this.updateExecuteMark(dt);
    this.updateWaveSpawner(enemyDt);
    this.updateRadarLocks(dt);
    this.updateAegisLinks();
    this.updateEnemies(enemyDt);
    this.updateBossDeathCascade(realDt);
    this.updateAlliedStrikes(dt);
    this.updateHazardLanes(enemyDt);
    this.updateBurnZones(enemyDt);
    this.updateMissiles(dt);
    this.updateProjectiles(dt, enemyDt);
    this.updateCancelShards(Math.max(dt, realDt * 0.72));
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
      launchMissilesAt: (targets, skipCd) => this.launchMissilesAt(targets, skipCd, 'overdrive'),
      spawnHomingMissile: (x, y, ang, eid, pid, dmg, spd, mini) =>
        this.spawnHomingMissile(x, y, ang, eid, pid, dmg, spd, mini, undefined, 'overdrive'),
      triggerEmpShockwave: (r, burn) => this.triggerEmpShockwave(r, burn, 'overdrive'),
      damageEnemy: (en, dmg, part, crit) =>
        this.damageEnemy(en, dmg, part, crit, false, false, 'overdrive'),
      damageEnemiesInRadius: (x, y, r, dmg) =>
        this.damageEnemiesInRadius(x, y, r, dmg, 'overdrive'),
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
    this.vfx.spawnVaporCone(this.px, this.py, 88, 'rgba(255, 232, 178, 0.92)');
    this.syncMusicState();
    this.feel.feedback('medium');
    this.pushRadio(pickRadioLine('overdrive', jet.overdriveId));
    this.feel.pushBanner(`OVERDRIVE · ${jet.code}`, jet.overdriveName, jet.overdriveDesc, 'amber', 2.6);

    this.overdriveState = triggerSignatureOverdriveStart(jet, duration, this.createOverdriveHost());
    this.emitHud(true);
  }

  private addStylePoints(basePoints: number): void {
    if (basePoints <= 0) return;
    this.stylePoints = Math.min(1650, this.stylePoints + basePoints * this.build.styleGainMult);
    this.refreshStyleRank(true);
  }

  private deductStylePoints(amount: number): void {
    if (amount <= 0) return;
    this.stylePoints = Math.max(0, this.stylePoints - amount);
    this.refreshStyleRank(false);
  }

  private refreshStyleRank(allowFeedback: boolean): void {
    const prevIdx = STYLE_RANK_ORDER.indexOf(this.styleRank);
    const resolved = resolveStyleRank(this.stylePoints);
    const nextIdx = STYLE_RANK_ORDER.indexOf(resolved.rank);

    this.styleRank = resolved.rank;
    this.styleProgress = resolved.progress;
    this.styleMult = resolved.mult;

    if (nextIdx > STYLE_RANK_ORDER.indexOf(this.maxStyleRank)) {
      this.maxStyleRank = resolved.rank;
    }

    audio.setStyleIntensity(nextIdx / 6);

    if (allowFeedback && nextIdx > prevIdx) {
      if (nextIdx >= STYLE_RANK_ORDER.indexOf('A')) {
        audio.playRankUp(resolved.rank);
        const cfg = STYLE_RANK_CONFIG[resolved.rank];
        this.feel.spawnCallout(
          this.px,
          this.py - 48,
          `RANK ${resolved.rank}!`,
          cfg.color,
          resolved.rank === 'ACE' ? 1.35 : 1.18,
          0.95,
        );
      }
      if (resolved.rank === 'ACE') {
        if (!this.styleAceRadioFired) {
          this.styleAceRadioFired = true;
          this.pushRadio(pickRadioLine('style_ace'));
        }
        this.checkMidRunMedals();
      }
    }
  }

  private convertBulletsToShards(cx: number, cy: number, radius: number): number {
    let converted = 0;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      if (radius < 9000 && Math.hypot(eb.x - cx, eb.y - cy) > radius) continue;

      this.enemyBullets.splice(i, 1);
      this.ewSlowedBulletIds.delete(eb.id);
      converted += 1;

      if (this.cancelShards.length < MAX_ACTIVE_SHARDS) {
        this.shardKindToggle = !this.shardKindToggle;
        const kind: CancelShard['kind'] = this.shardKindToggle ? 'merit' : 'overdrive';
        const dx = eb.x - cx;
        const dy = eb.y - cy;
        const ang =
          Math.hypot(dx, dy) > 4
            ? Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.75
            : Math.random() * Math.PI * 2;
        const burstSpeed = 120 + Math.random() * 100;
        this.cancelShards.push({
          x: eb.x,
          y: eb.y,
          vx: Math.cos(ang) * burstSpeed,
          vy: Math.sin(ang) * burstSpeed,
          life: 4.2,
          maxLife: 4.2,
          kind,
          trail: [{ x: eb.x, y: eb.y }],
        });
      } else {
        this.vfx.spawnRicochetSparks(eb.x, eb.y, 0, -1, 2);
      }
    }
    return converted;
  }

  private updateCancelShards(dt: number): void {
    const magnetBonus = Math.max(0, this.build.supplyMagnetRadius - 110);
    for (let i = this.cancelShards.length - 1; i >= 0; i--) {
      const sh = this.cancelShards[i];
      sh.life -= dt;
      if (sh.life <= 0) {
        this.cancelShards.splice(i, 1);
        continue;
      }

      const age = sh.maxLife - sh.life;
      if (age < 0.18) {
        sh.vx *= 0.91;
        sh.vy *= 0.91;
      } else {
        const dx = this.px - sh.x;
        const dy = this.py - sh.y;
        const dist = Math.hypot(dx, dy) || 1;
        const targetSpd = 490 + Math.min(540, (age - 0.18) * 680) + magnetBonus * 1.1;
        const desiredVx = (dx / dist) * targetSpd;
        const desiredVy = (dy / dist) * targetSpd;
        const steer = Math.min(1, dt * (11.5 + (age - 0.18) * 9));
        sh.vx += (desiredVx - sh.vx) * steer;
        sh.vy += (desiredVy - sh.vy) * steer;
      }

      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.trail.push({ x: sh.x, y: sh.y });
      if (sh.trail.length > 8) sh.trail.shift();

      if (Math.hypot(this.px - sh.x, this.py - sh.y) <= 28) {
        this.collectCancelShard(sh);
        this.cancelShards.splice(i, 1);
      }
    }
  }

  private collectCancelShard(sh: CancelShard): void {
    audio.playCancelShard(this.shardChainCount++);
    this.shardChainResetTimer = 0.65;
    this.vfx.spawnShardCollectSpark(this.px, this.py, sh.kind);

    this.cancelShardsCollected += 1;
    this.addStylePoints(6);
    this.addScore(Math.round(35 * this.build.cancelShardMult));

    if (sh.kind === 'merit') {
      this.shardMeritAccum += this.build.cancelShardMult;
      while (this.shardMeritAccum >= 4) {
        this.shardMeritAccum -= 4;
        const styleMerit = 1 + STYLE_RANK_CONFIG[this.styleRank].meritBonus;
        this.meritRun +=
          1 * this.build.meritMult * this.getDifficultyConfig().meritMult * styleMerit;
      }
    } else {
      this.addOverdriveCharge(1.8 * this.build.cancelShardMult);
    }

    if (this.cancelShardsCollected === 80) {
      this.checkMidRunMedals();
    }
  }

  private updateWeaponsAndSystems(dt: number): void {
    const jet = JET_SPECS[this.jetId];
    const odActive = this.overdriveTimer > 0;
    const rapidMul = this.rapidAmmoTimer > 0 ? 1.45 : 1;
    const overdriveRateMul =
      odActive && jet.overdriveId === 'cobra_frenzy' ? 2.0 : odActive ? 1.32 : 1;
    const vulcanHeatMul = this.hasApex('vulcan_overdrive') ? 1 + this.vulcanHeat : 1;
    const fullShieldCritBonus =
      this.hasApex('shield_overcharge') && this.shield >= this.build.maxShield * 0.99 ? 0.15 : 0;
    const effCritChance = Math.min(0.98, this.build.critChance + fullShieldCritBonus);
    const forceCrit =
      odActive && (jet.overdriveId === 'cobra_frenzy' || jet.overdriveId === 'ghost_bullet_time');
    const critMultBonus = odActive && jet.overdriveId === 'ghost_bullet_time' ? 0.55 : 0;

    // 1. Primary Cannon (all 7 weaponStyles + flank cannons + Broadside Storm + Railgun Pierce Apex)
    this.cannonTimer -= dt;
    if (this.cannonTimer <= 0) {
      const totalBarrels = this.build.cannonSpread;
      const roundsThisPulse = Math.max(1, Math.ceil(totalBarrels / 2));
      const pulseScale = totalBarrels / roundsThisPulse;
      this.cannonTimer =
        1 / (this.build.cannonRate * overdriveRateMul * rapidMul * vulcanHeatMul * pulseScale);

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

        const crit = forceCrit || Math.random() < effCritChance;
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

      // Apex railgun_pierce: every 5th cannon pulse fires a massive high-velocity piercing rail dart (2.4x damage)
      if (this.hasApex('railgun_pierce') && this.cannonShotSeq % 5 === 0) {
        const crit = forceCrit || Math.random() < effCritChance;
        const dartDmg =
          this.build.cannonDamage * 2.4 * (crit ? this.build.critMultiplier + critMultBonus : 1);
        this.playerBullets.push({
          x: this.px,
          y: this.py - 24,
          vx: 0,
          vy: -1460,
          damage: dartDmg,
          pierceLeft: this.build.piercingLevel + 4,
          crit: true,
          weaponStyle: 'rail_dart',
          life: 1.6,
          hitIds: new Set(),
        });
        this.vfx.addMuzzleFlash(this.px, this.py - 26, 22, 'rgba(130, 232, 255, 0.95)');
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
            crit: Math.random() < effCritChance,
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
            const crit = forceCrit || Math.random() < effCritChance;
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

    // 2. AI Stealth Wingmen (+ wingman_squad Apex piercing cyan pulse beams every 1.4s)
    if (this.build.wingmanCount > 0) {
      const b21Od = odActive && jet.overdriveId === 'carpet_barrage';
      const wmRateMul = (b21Od ? 2.0 : odActive ? 1.35 : 1) * rapidMul;
      const wmDmgMul = this.build.wingmanDamageMult * (b21Od ? 1.6 : 1);
      const wingPositions = this.getWingmanPositions();

      this.wingmanFireTimer -= dt;
      if (this.wingmanFireTimer <= 0) {
        this.wingmanFireTimer = 0.26 / wmRateMul;
        const targetPos = this.hasSynergy('syn_swarm_link') ? this.findPriorityTargetPos() : null;
        for (const wp of wingPositions) {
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

      if (this.hasApex('wingman_squad') && this.enemies.length > 0) {
        this.wingmanBeamTimer -= dt;
        if (this.wingmanBeamTimer <= 0) {
          this.wingmanBeamTimer = 1.4;
          const beamDmg = this.build.cannonDamage * 1.85 * wmDmgMul;
          for (const wp of wingPositions) {
            this.emlBeams.push({
              x: wp.x,
              y1: -20,
              y2: wp.y - 12,
              width: 9,
              life: 0.16,
              maxLife: 0.16,
            });
            for (const en of [...this.enemies]) {
              if (!this.enemies.includes(en)) continue;
              if (en.parts && en.parts.length > 0) {
                for (const p of en.parts) {
                  if (p.destroyed) continue;
                  const pos = getBossPartPosition(en, p);
                  if (pos.y < wp.y && Math.abs(pos.x - wp.x) <= 13 + p.radius) {
                    this.damageEnemy(en, beamDmg, p, false, false, false, 'wingman');
                    if (!this.enemies.includes(en)) break;
                  }
                }
              } else if (en.y < wp.y && Math.abs(en.x - wp.x) <= 13 + en.radius) {
                this.damageEnemy(en, beamDmg, undefined, false, false, false, 'wingman');
              }
            }
          }
          audio.playCannon('laser');
        }
      }
    }

    // 3. CIWS Point-Defense (+ ciws_laser Apex dual target & anti-enemy arc + Synergy Iron Dome)
    if (this.build.ciwsLevel > 0) {
      this.ciwsTimer -= dt;
      if (this.ciwsTimer <= 0) {
        const range = 124 + this.build.ciwsLevel * 28;
        const maxShots = this.hasApex('ciws_laser') ? 2 : 1;
        let fired = 0;

        for (let shot = 0; shot < maxShots; shot++) {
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
          if (bestIdx < 0) break;

          const target = this.enemyBullets[bestIdx];
          this.enemyBullets.splice(bestIdx, 1);
          this.ewSlowedBulletIds.delete(target.id);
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
          this.addScore(40);
          fired += 1;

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
                undefined,
                'synergy',
              );
            }
          }
        }

        if (fired > 0) {
          audio.playCiws();
          this.ciwsTimer = Math.max(0.1, 0.35 - this.build.ciwsLevel * 0.075);

          // Apex ciws_laser also zaps the nearest enemy with a counter-arc
          if (this.hasApex('ciws_laser')) {
            const nearestEnemy = this.findNearestEnemy(this.px, this.py, range + 110);
            if (nearestEnemy) {
              const part = nearestEnemy.parts?.find((p) => !p.destroyed);
              const pos = part ? getBossPartPosition(nearestEnemy, part) : nearestEnemy;
              this.vfx.addElectricArc(this.px, this.py - 8, pos.x, pos.y, '#8ef0ff', 0.18);
              this.damageEnemy(
                nearestEnemy,
                this.build.cannonDamage * 1.15,
                part,
                false,
                false,
                false,
                'synergy',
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
        this.triggerEmpShockwave(170 + this.build.empLevel * 45, false, 'synergy');
      }
    }
  }

  private triggerEmpShockwave(
    radius: number,
    withBurnAndStun: boolean,
    source: DamageSource = 'synergy',
  ): void {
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
        this.ewSlowedBulletIds.delete(eb.id);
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
        this.damageEnemy(en, baseDmg, alivePart, false, false, false, source);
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

    const maxLocks = this.getEffectiveMaxLocks();
    const jamMult = this.ecmJammed ? 1 - 0.42 * (1 - this.build.ewJamResist) : 1;
    const odMult =
      this.overdriveTimer > 0 && JET_SPECS[this.jetId].overdriveId === 'phantom_salvo'
        ? 2.2
        : this.overdriveTimer > 0
          ? 1.5
          : 1;
    this.lockScanAccum += dt * this.getEffectiveLockSpeed() * jamMult * odMult;

    while (this.lockScanAccum >= 1 && this.locks.length < maxLocks) {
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
      const spSpec = this.getSpSpec();
      if (spSpec.isRailgunBeam) {
        const aligned = targets.some((t) => t.y < this.py - 28 && Math.abs(t.x - this.px) <= 28);
        if (aligned) this.triggerMissileSalvo();
      } else {
        const ready = this.locks.filter((l) => l.progress >= 1);
        if (
          ready.length >= maxLocks ||
          (ready.length >= Math.min(4, maxLocks) && ready.length >= targets.length)
        ) {
          this.triggerMissileSalvo();
        }
      }
    }
  }

  private fireEmlRailgunBeam(): void {
    this.salvoCooldown = this.getEffectiveSalvoCooldownMax();
    const spSpec = this.getSpSpec();
    const beamX = this.px;
    const beamBottomY = this.py - 22;
    const beamWidth = 34;
    const halfWidth = beamWidth * 0.5 + 5;
    const damage =
      this.build.missileDamage * spSpec.damageMult * (1 + this.build.spWeaponDamageBonus);

    this.emlBeams.push({
      x: beamX,
      y1: -24,
      y2: beamBottomY,
      width: beamWidth,
      life: 0.34,
      maxLife: 0.34,
    });

    audio.playEmlRailgun();
    this.feel.addTrauma(0.55);
    this.feel.triggerHitStop(0.055, 0.08);
    this.vfx.spawnShockwave(beamX, beamBottomY, 96, '#7ce8ff', 0.32, 2.8);
    this.vfx.addMuzzleFlash(beamX, beamBottomY, 24, 'rgba(164, 244, 255, 0.96)');

    for (const en of [...this.enemies]) {
      if (!this.enemies.includes(en)) continue;
      if (en.parts && en.parts.length > 0) {
        for (const p of en.parts) {
          if (p.destroyed) continue;
          const pos = getBossPartPosition(en, p);
          if (pos.y < beamBottomY + 12 && Math.abs(pos.x - beamX) <= halfWidth + p.radius) {
            this.damageEnemy(en, damage, p, false, true, false, 'missile', true);
            this.vfx.spawnRicochetSparks(pos.x, pos.y, 0, -1, 8);
            if (!this.enemies.includes(en)) break;
          }
        }
      } else if (en.y < beamBottomY + 12 && Math.abs(en.x - beamX) <= halfWidth + en.radius) {
        this.damageEnemy(en, damage, undefined, false, true, false, 'missile', true);
        this.vfx.spawnRicochetSparks(en.x, en.y, 0, -1, 8);
      }
    }

    if (this.hasSynergy('syn_swarm_link') && this.build.wingmanCount > 0) {
      const valid = this.collectValidTargets();
      if (valid.length > 0) {
        this.getWingmanPositions().forEach((wp, idx) => {
          const tgt = valid[idx % valid.length];
          this.spawnHomingMissile(
            wp.x,
            wp.y - 6,
            -Math.PI / 2 + (idx % 2 === 0 ? -0.3 : 0.3),
            tgt.enemyId,
            tgt.partId,
            this.build.missileDamage * 0.62 * this.build.wingmanDamageMult,
            650,
            true,
            undefined,
            'synergy',
          );
        });
      }
    }
  }

  private fireIewsPulseSalvo(
    rawTargets: Array<{ enemyId: number; partId?: string }>,
    skipCooldown: boolean,
  ): void {
    if (!skipCooldown) this.salvoCooldown = this.getEffectiveSalvoCooldownMax();

    this.vfx.spawnEwPulseRing(this.px, this.py, 260, '#5ee8d4');
    this.convertBulletsToShards(this.px, this.py, 140);

    // Slow outer bullets (140..260px) by 50%
    for (const eb of this.enemyBullets) {
      if (this.ewSlowedBulletIds.has(eb.id)) continue;
      const dist = Math.hypot(eb.x - this.px, eb.y - this.py);
      if (dist > 140 && dist <= 260) {
        eb.vx *= 0.5;
        eb.vy *= 0.5;
        if (eb.speed) eb.speed *= 0.5;
        this.ewSlowedBulletIds.add(eb.id);
      }
    }

    // Restore +12 shield
    this.shield = Math.min(this.build.maxShield, this.shield + 12);
    this.shieldFlash = Math.max(this.shieldFlash, 0.55);
    this.feel.spawnCallout(this.px, this.py - 32, '+12 SHLD', '#5ee8d4', 0.95, 0.7);

    // Prioritize ew_jammer, aegis_drone, and Boss parts for anti-radiation missiles
    const priorityRank = (enemyId: number, partId?: string): number => {
      const en = this.enemies.find((e) => e.id === enemyId);
      if (!en) return 9;
      if (en.kind === 'ew_jammer') return 0;
      if (en.kind === 'aegis_drone') return 1;
      if (en.kind === 'boss' || partId) return 2;
      return 3;
    };

    const prioritized = [...rawTargets].sort(
      (a, b) => priorityRank(a.enemyId, a.partId) - priorityRank(b.enemyId, b.partId),
    );
    if (prioritized.length > 0) {
      this.launchMissilesAt(prioritized, true, 'missile');
    } else {
      audio.playMissileSalvo(1);
    }
  }

  private updateEmlBeams(dt: number): void {
    for (let i = this.emlBeams.length - 1; i >= 0; i--) {
      this.emlBeams[i].life -= dt;
      if (this.emlBeams[i].life <= 0) this.emlBeams.splice(i, 1);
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
    extra?: {
      blastRadius?: number;
      spWeaponKind?: SpWeaponId;
      pierceShields?: boolean;
      clearsBullets?: boolean;
      splitOnHit?: boolean;
    },
    source: DamageSource = 'missile',
  ): void {
    const isHvaa = extra?.spWeaponKind === 'hvaa';
    const initSpeed = isHvaa ? 460 : isMini ? 260 : 235;
    const blastRadius =
      extra?.blastRadius ??
      (isMini
        ? Math.max(26, this.build.missileBlastRadius * 0.65)
        : this.build.missileBlastRadius);

    const missile: HomingMissile = {
      x,
      y,
      vx: Math.cos(fanAngle) * initSpeed,
      vy: Math.sin(fanAngle) * initSpeed,
      speed,
      damage,
      blastRadius,
      targetEnemyId,
      targetPartId,
      life: 3.4,
      trail: [{ x, y, age: 0 }],
      cluster: this.build.missileCluster,
      isMini,
      spWeaponKind: extra?.spWeaponKind,
      pierceShields: extra?.pierceShields,
      clearsBullets: extra?.clearsBullets,
      splitOnHit: extra?.splitOnHit,
    };
    this.missileDamageSources.set(missile, source);
    this.missiles.push(missile);
  }

  private launchMissilesAt(
    targets: Array<{ enemyId: number; partId?: string }>,
    skipCooldown = false,
    source: DamageSource = 'missile',
  ): void {
    if (!skipCooldown) this.salvoCooldown = this.getEffectiveSalvoCooldownMax();
    if (targets.length === 0) return;

    const spSpec = this.getSpSpec();
    const useSpSpec = !spSpec.isRailgunBeam;
    const perLock = useSpSpec ? spSpec.projectilesPerLock : 1;
    const launchList: Array<{ enemyId: number; partId?: string }> = [];

    for (const tgt of targets) {
      for (let p = 0; p < perLock; p++) {
        launchList.push(tgt);
      }
    }

    const extraSalvo =
      this.build.missileSalvoBonus + (this.hasApex('multilock_array') ? 2 : 0);
    for (let b = 0; b < extraSalvo; b++) {
      launchList.push(targets[b % targets.length]);
    }

    audio.playMissileSalvo(launchList.length);

    const missileDamage =
      this.build.missileDamage *
      (useSpSpec ? spSpec.damageMult : 1) *
      (1 + this.build.spWeaponDamageBonus);
    const missileSpeed = 615 * (useSpSpec ? spSpec.speedMult : 1);
    const blastRadius =
      this.build.missileBlastRadius + (useSpSpec ? spSpec.blastRadiusBonus : 0);
    const isSwarmMini = this.spWeaponId === 'swarm_pod' && useSpSpec;
    const splitOnHit = this.hasApex('cluster_warhead');

    // Staggered ripple launch (0.032s per missile off alternating wing pylons)
    for (let i = 0; i < launchList.length; i++) {
      const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
      const fanAngle = -Math.PI / 2 + side * (0.4 + (i % 4) * 0.16);
      const item: PendingRippleMissile = {
        delay: i * 0.032,
        side,
        offsetIdx: i % 3,
        fanAngle,
        targetEnemyId: launchList[i].enemyId,
        targetPartId: launchList[i].partId,
        damage: missileDamage,
        speed: missileSpeed,
        blastRadius,
        isMini: isSwarmMini,
        spWeaponKind: useSpSpec ? this.spWeaponId : 'aam_std',
        pierceShields: Boolean(useSpSpec && spSpec.pierceShields),
        clearsBullets: Boolean(useSpSpec && spSpec.clearsBulletsOnBlast),
        splitOnHit,
        source,
      };
      if (i === 0) {
        this.releaseRippleMissile(item);
      } else {
        this.pendingRippleMissiles.push(item);
      }
    }

    if (this.hasSynergy('syn_swarm_link') && this.build.wingmanCount > 0) {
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
          undefined,
          'synergy',
        );
      });
    }
  }

  private releaseRippleMissile(item: PendingRippleMissile): void {
    const sx = this.px + item.side * (16 + item.offsetIdx * 5);
    const sy = this.py + 6;
    this.spawnHomingMissile(
      sx,
      sy,
      item.fanAngle,
      item.targetEnemyId,
      item.targetPartId,
      item.damage,
      item.speed,
      item.isMini,
      {
        blastRadius: item.blastRadius,
        spWeaponKind: item.spWeaponKind,
        pierceShields: item.pierceShields,
        clearsBullets: item.clearsBullets,
        splitOnHit: item.splitOnHit,
      },
      item.source,
    );
    this.vfx.addParticle({
      x: sx,
      y: sy + 4,
      vx: item.side * 22 + (Math.random() - 0.5) * 14,
      vy: 42 + Math.random() * 18,
      size: 3.5,
      endSize: 12,
      life: 0.34,
      maxLife: 0.34,
      color: 'rgba(222, 228, 236, 0.34)',
      kind: 'missile_smoke',
    });
  }

  private updatePendingRippleMissiles(dt: number): void {
    for (let i = this.pendingRippleMissiles.length - 1; i >= 0; i--) {
      const item = this.pendingRippleMissiles[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        this.releaseRippleMissile(item);
        this.pendingRippleMissiles.splice(i, 1);
      }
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
        const turnRate = m.spWeaponKind === 'hvaa' ? 13.5 : 10.2;
        const accel = m.spWeaponKind === 'hvaa' ? 1650 : 680;
        const nextAngle = current + Math.max(-turnRate * dt, Math.min(turnRate * dt, diff));
        const nextSpeed = Math.min(m.speed, Math.hypot(m.vx, m.vy) + accel * dt);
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
    const source = this.missileDamageSources.get(m) ?? 'missile';
    const pierceShields = Boolean(m.pierceShields);

    this.damageEnemy(primaryEnemy, m.damage, primaryPart, false, true, false, source, pierceShields);
    if (this.build.incendiaryLevel > 0) {
      primaryEnemy.burnTimer = Math.max(primaryEnemy.burnTimer, 3.0);
      primaryEnemy.burnDps = Math.max(primaryEnemy.burnDps, 14 * this.build.incendiaryLevel);
    }

    this.vfx.spawnExplosion(ex, ey, m.blastRadius > 52 ? 'medium' : 'small');

    if (m.clearsBullets) {
      this.convertBulletsToShards(ex, ey, m.blastRadius);
    }

    if (m.blastRadius > 32) {
      for (const en of [...this.enemies]) {
        if (!this.enemies.includes(en)) continue;
        if (en.id === primaryEnemy.id && !en.parts) continue;
        if (en.parts) {
          for (const p of en.parts) {
            if (p.destroyed || (en.id === primaryEnemy.id && p.id === primaryPart?.id)) continue;
            const pos = getBossPartPosition(en, p);
            if (Math.hypot(pos.x - ex, pos.y - ey) <= m.blastRadius + p.radius) {
              this.damageEnemy(en, m.damage * 0.55, p, false, true, false, source, pierceShields);
              if (!this.enemies.includes(en)) break;
            }
          }
        } else if (Math.hypot(en.x - ex, en.y - ey) <= m.blastRadius + en.radius) {
          this.damageEnemy(en, m.damage * 0.65, undefined, false, true, false, source, pierceShields);
        }
      }
    }

    // LAGM leaves a 2.5s thermobaric burn zone on impact (enhanced if syn_scorched_sky is also active)
    if (m.spWeaponKind === 'lagm') {
      if (this.burnZones.length >= 12) this.burnZones.shift();
      const scorchedBonus = this.hasSynergy('syn_scorched_sky') ? 1.25 : 1;
      const bz: BurnZone = {
        x: ex,
        y: ey,
        radius: Math.max(54, m.blastRadius * 0.85 * scorchedBonus),
        dps: Math.max(26, m.damage * 0.35 * scorchedBonus),
        life: 2.5,
        maxLife: 2.5,
        tickAccum: 0,
      };
      this.burnZoneDamageSources.set(bz, source);
      this.burnZones.push(bz);
    } else if (this.hasSynergy('syn_scorched_sky')) {
      if (this.burnZones.length >= 12) this.burnZones.shift();
      const bz: BurnZone = {
        x: ex,
        y: ey,
        radius: Math.max(46, m.blastRadius * 0.85),
        dps: Math.max(24, this.build.missileDamage * 0.45),
        life: 2.6,
        maxLife: 2.6,
        tickAccum: 0,
      };
      this.burnZoneDamageSources.set(bz, 'synergy');
      this.burnZones.push(bz);
    }

    // Apex cluster_warhead: spawn 3 micro-homing sub-missiles targeting nearby enemies
    if (m.splitOnHit && !m.isMini) {
      const valid = this.collectValidTargets();
      if (valid.length > 0) {
        const secondary = valid.filter(
          (t) => t.enemyId !== primaryEnemy.id || t.partId !== primaryPart?.id,
        );
        const pool = secondary.length > 0 ? secondary : valid;
        pool.sort((a, b) => Math.hypot(a.x - ex, a.y - ey) - Math.hypot(b.x - ex, b.y - ey));
        for (let k = 0; k < 3; k++) {
          const tgt = pool[k % pool.length];
          const spreadAng = -Math.PI / 2 + (k - 1) * 1.15;
          this.spawnHomingMissile(
            ex,
            ey,
            spreadAng,
            tgt.enemyId,
            tgt.partId,
            m.damage * 0.42,
            680,
            true,
            {
              blastRadius: 28,
              spWeaponKind: m.spWeaponKind,
              pierceShields,
              clearsBullets: false,
              splitOnHit: false,
            },
            source,
          );
        }
      }
    }
  }

  private damageEnemiesInRadius(
    x: number,
    y: number,
    radius: number,
    damage: number,
    source: DamageSource = 'synergy',
  ): void {
    for (const en of [...this.enemies]) {
      if (!this.enemies.includes(en)) continue;
      if (en.parts) {
        for (const p of en.parts) {
          if (p.destroyed) continue;
          const pos = getBossPartPosition(en, p);
          if (Math.hypot(pos.x - x, pos.y - y) <= radius + p.radius) {
            this.damageEnemy(en, damage, p, false, false, false, source);
            if (!this.enemies.includes(en)) break;
          }
        }
      } else if (Math.hypot(en.x - x, en.y - y) <= radius + en.radius) {
        this.damageEnemy(en, damage, undefined, false, false, false, source);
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
        const src = this.burnZoneDamageSources.get(bz) ?? 'synergy';
        this.damageEnemiesInRadius(bz.x, bz.y, bz.radius, tickDmg, src);
      }
      if (bz.life <= 0) this.burnZones.splice(i, 1);
    }
  }

  private updateAlliedStrikes(dt: number): void {
    for (let i = this.alliedStrikes.length - 1; i >= 0; i--) {
      const st = this.alliedStrikes[i];
      if (!st.detonated) {
        st.y += st.vy * dt;
        if (st.y >= st.targetY) {
          st.y = st.targetY;
          st.detonated = true;
          st.life = 0.28;
          this.vfx.spawnExplosion(st.x, st.targetY, 'medium');
          this.vfx.spawnShockwave(st.x, st.targetY, 76, '#5ee09b', 0.3, 2.2);
          this.damageEnemiesInRadius(
            st.x,
            st.targetY,
            92,
            Math.max(85, this.build.missileDamage * 1.45),
            'synergy',
          );
        }
      } else {
        st.life -= dt;
        if (st.life <= 0) this.alliedStrikes.splice(i, 1);
      }
    }
  }

  private updateHazardLanes(dt: number): void {
    if (
      this.currentCorridor === 'ecm_storm' &&
      this.waveInTheater < 5 &&
      (this.enemies.length > 0 || this.waveSpawnQueue.length > 0)
    ) {
      this.hazardLaneTimer -= dt;
      if (this.hazardLaneTimer <= 0) {
        this.hazardLaneTimer = 4.2 + this.runRng() * 1.5;
        this.hazardLanes.push(createHazardLane(this.px, this.runRng));
      }
    }

    const jetHitbox = JET_SPECS[this.jetId].hitboxRadius * (this.stealthAlpha < 0.7 ? 0.65 : 1);
    for (let i = this.hazardLanes.length - 1; i >= 0; i--) {
      const lane = this.hazardLanes[i];
      if (!lane.struck) {
        lane.timer -= dt;
        if (lane.timer <= 0) {
          lane.struck = true;
          lane.activeLife = 0.34;
          audio.playExplosion('small');
          this.feel.addTrauma(0.28);

          const halfW = lane.width * 0.5;
          if (this.rollTimer <= 0 && Math.abs(this.px - lane.x) <= halfW + jetHitbox) {
            const dmg = Math.round(
              20 *
                this.getDifficultyConfig().enemyDamageMult *
                (this.dailyMods.has('glass_skies') ? 1.45 : 1),
            );
            this.damagePlayer(dmg, this.px, this.py);
          }

          const enemyZapDmg = Math.max(58, this.build.missileDamage * 1.15);
          for (const en of [...this.enemies]) {
            if (!this.enemies.includes(en)) continue;
            if (en.parts && en.parts.length > 0) {
              for (const p of en.parts) {
                if (p.destroyed) continue;
                const pos = getBossPartPosition(en, p);
                if (Math.abs(pos.x - lane.x) <= halfW + p.radius) {
                  this.damageEnemy(en, enemyZapDmg, p, false, false, false, 'synergy');
                  if (!this.enemies.includes(en)) break;
                }
              }
            } else if (Math.abs(en.x - lane.x) <= halfW + en.radius) {
              en.stunTimer = Math.max(en.stunTimer, 0.9);
              this.damageEnemy(en, enemyZapDmg, undefined, false, false, false, 'synergy');
            }
          }
        }
      } else {
        lane.activeLife -= dt;
        if (lane.activeLife <= 0) this.hazardLanes.splice(i, 1);
      }
    }
  }

  private updateWaveSpawner(dt: number): void {
    this.waveElapsed += dt;

    if (this.waveSpawnQueue.length > 0) {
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

    // Spawn scheduled HVT Ace Intruder mid-wave
    if (
      this.hvtScheduledDelay !== null &&
      this.waveElapsed >= this.hvtScheduledDelay &&
      (this.enemies.length > 0 || this.waveSpawnQueue.length > 0)
    ) {
      this.hvtScheduledDelay = null;
      const hvt = createHvtAceEntity(
        this.nextId++,
        this.globalWave,
        this.endlessMode,
        this.getDifficultyConfig(),
        this.runRng,
      );
      this.enemies.push(hvt);
      this.pushRadio(pickRadioLine('hvt_spawn'));
      this.feel.pushBanner(
        'HVT INTRUDER · BOUNTY',
        hvt.hvtName ?? '悬赏王牌 · 绯刃',
        '16 秒内击坠获取 +45 功勋与双倍战地补给',
        'medal',
        3.2,
      );
      this.emitHud(true);
    }

    // Trigger Allied Fire Support once per theater on Wave 3-4 when enemies >= 4
    if (
      !this.alliedSupportUsedInTheater &&
      this.gameMode !== 'boss_rush' &&
      (this.waveInTheater === 3 || this.waveInTheater === 4) &&
      this.waveElapsed >= 4.0 &&
      this.enemies.length >= 4
    ) {
      this.alliedSupportUsedInTheater = true;
      this.alliedStrikes.push(...createAlliedSupportSalvo(this.worldH, this.runRng));
      this.pushRadio(pickRadioLine('allied_support'));
      this.feel.pushBanner(
        'ALLIED FIRE SUPPORT',
        '友军联合火力支援抵达',
        '6 枚友军远程支援火箭正在覆盖敌阵',
        'hud',
        2.6,
      );
    }

    for (let i = this.cruiseTelegraphs.length - 1; i >= 0; i--) {
      this.cruiseTelegraphs[i].timer -= dt;
      if (this.cruiseTelegraphs[i].timer <= 0) this.cruiseTelegraphs.splice(i, 1);
    }

    if (
      this.waveSpawnQueue.length === 0 &&
      this.enemies.length === 0 &&
      this.bossDeathCascade === null
    ) {
      this.hvtScheduledDelay = null;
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

  private openAirdropSelection(
    isBossRushPack = false,
    excludeIds?: Set<string>,
    preserveWaveContext = false,
  ): void {
    if (!preserveWaveContext) {
      this.airdropPicksLeft = 1;

      if (isBossRushPack) {
        this.corridorChoices = [];
        this.shopOffers = [];
        this.lastAirdropIsBlackMarket = false;
      } else {
        // Immediate rewards for clearing the wave's corridor
        if (this.currentCorridor === 'tanker_refuel') {
          const heal = Math.round(this.build.maxHull * 0.45);
          this.hull = Math.min(this.build.maxHull, this.hull + heal);
          this.shield = this.build.maxShield;
          this.rerollsLeft += 1;
          if (this.hull / this.build.maxHull > 0.45) this.lowHullWarned = false;
          this.pushAwacs(
            '加油机「圣杯一号」',
            'CH-05 空中加油',
            'ace',
            `空中加油整备完成：恢复 +${heal} 装甲、回满护盾并获赠 +1 免费重掷！`,
          );
        }

        this.lastAirdropIsBlackMarket = this.currentCorridor === 'black_market';
        this.shopOffers = createFieldShopOffers(this.lastAirdropIsBlackMarket);

        if (this.gameMode === 'boss_rush') {
          this.corridorChoices = [];
        } else {
          const nextWaveInTheater = this.waveInTheater >= 5 ? 1 : this.waveInTheater + 1;
          const nextTheaterSeqIdx =
            this.waveInTheater >= 5
              ? (this.theaterSeqIdx + 1) % this.theaterSequence.length
              : this.theaterSeqIdx;
          const nextTheater = getTheaterById(
            this.theaterSequence[nextTheaterSeqIdx] ?? 'ocean',
          );
          this.corridorChoices = rollNextCorridorChoices(
            nextTheater.index,
            nextWaveInTheater,
            this.runRng,
          );
          this.selectedCorridorId = this.corridorChoices[0]?.id ?? 'standard';
        }
      }

      const theater = this.getActiveTheater();
      this.lastAirdropWaveLabel = isBossRushPack
        ? `战前战术整备 · 剩余 ${this.bossRushPacksRemaining} 组模块`
        : this.gameMode === 'boss_rush'
          ? `斩首战果整备 · 已击败 ${this.theaterSeqIdx + 1}/6 旗舰`
          : `${theater.name} · 第 ${this.waveInTheater}/5 波肃清`;
    }

    const chosen = rollAirdropChoices({
      slotCount: 3 + (this.saveRef.hangar.airdropSlots ?? 0),
      upgradeCounts: this.upgradeCounts,
      globalWave: this.globalWave,
      endlessMode: this.endlessMode,
      dailyMods: this.dailyMods,
      rng: this.runRng,
      excludeIds,
      corridorCleared: !isBossRushPack ? this.currentCorridor : undefined,
    });

    this.pendingAirdropChoices = chosen;
    this.mode = 'airdrop';
    this.emitHud(true);
    this.emitAirdropPrompt(isBossRushPack);
  }

  private emitAirdropPrompt(isBossRushPack = this.bossRushPacksRemaining > 0): void {
    const ownedCounts: Record<string, number> = {};
    for (const [id, count] of this.upgradeCounts.entries()) {
      ownedCounts[id] = count;
    }

    this.callbacks.onAirdropReady({
      choices: this.pendingAirdropChoices,
      rerollsLeft: this.rerollsLeft,
      waveLabel: this.lastAirdropWaveLabel,
      isBossRushPack: isBossRushPack || undefined,
      packRemaining: isBossRushPack
        ? this.bossRushPacksRemaining
        : this.airdropPicksLeft > 1
          ? this.airdropPicksLeft
          : undefined,
      ownedIds: Array.from(this.upgradeCounts.keys()),
      ownedCounts,
      activeSynergies: [...this.build.activeSynergies],
      apexUpgrades: [...this.build.apexUpgrades],
      runMerit: Math.round(this.meritRun),
      shopOffers: this.shopOffers.map((o) => ({ ...o })),
      isBlackMarket: this.lastAirdropIsBlackMarket || undefined,
      corridorChoices: this.corridorChoices.length > 0 ? this.corridorChoices : undefined,
      selectedCorridorId: this.corridorChoices.length > 0 ? this.selectedCorridorId : undefined,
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

    this.convertBulletsToShards(this.px, this.py, 175);

    this.pushRadio(pickRadioLine('boss_phase', `${theater.boss.id}_p${newPhase}`));
    const phaseTitle = newPhase === 3 ? 'PHASE III · CRITICAL OVERLOAD' : 'PHASE II · ENGAGED';
    const subLine =
      newPhase === 3
        ? (theater.boss.phase3Line ?? '敌旗舰核心临界过载，弹幕烈度全面提升！')
        : theater.boss.phase2Line;
    this.feel.pushBanner(phaseTitle, theater.boss.name, subLine, 'alert', 3.1);
  }

  private updateBossDeathCascade(realDt: number): void {
    const c = this.bossDeathCascade;
    if (!c) return;

    c.timer -= realDt;
    c.nextBlastTimer -= realDt;

    while (c.nextBlastTimer <= 0 && c.blastStep < 6) {
      c.nextBlastTimer += 0.175;
      const spreadX = c.dualAce ? 56 : c.width * 0.34;
      const spreadY = c.dualAce ? 36 : c.height * 0.32;
      const bx = c.dualAce
        ? c.x + (c.blastStep % 2 === 0 ? -56 : 56) + (Math.random() - 0.5) * 34
        : c.x + (Math.random() - 0.5) * spreadX * 2;
      const by = c.y + (Math.random() - 0.5) * spreadY * 2;

      audio.playBossChainExplosion(c.blastStep);
      this.vfx.spawnExplosion(bx, by, c.blastStep >= 4 ? 'boss' : 'medium');
      this.feel.addTrauma(0.26 + c.blastStep * 0.055);
      c.blastStep += 1;
    }

    if (c.timer <= 0) {
      audio.playBossChainExplosion(5);
      this.vfx.spawnExplosion(c.x, c.y, 'boss');
      this.vfx.spawnShockwave(c.x, c.y, 320, '#ffae52', 0.58, 3.6);
      this.vfx.spawnShockwave(c.x, c.y, 210, '#fff2cc', 0.42, 2.2);

      // Extra burning wreckage burst
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        const spd = 110 + Math.random() * 190;
        this.vfx.debris.push({
          x: c.x + (Math.random() - 0.5) * 28,
          y: c.y + (Math.random() - 0.5) * 22,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd + 35,
          angle: Math.random() * Math.PI * 2,
          vAngle: (Math.random() - 0.5) * 16,
          size: 5 + Math.random() * 4.5,
          life: 0.9 + Math.random() * 0.45,
          maxLife: 1.35,
          smokeAccum: 0,
          burning: true,
        });
      }
      this.feel.feedback('large');

      const pb = this.pendingKilledBoss;
      this.bossDeathCascade = null;
      this.pendingKilledBoss = null;

      // Cleanly detonate any leftover boss-spawned drone escorts on flagship destruction
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const escort = this.enemies[i];
        if (escort.kind === 'drone_swarm') {
          this.vfx.spawnExplosion(escort.x, escort.y, 'small');
          this.enemies.splice(i, 1);
        }
      }

      if (pb) {
        this.kills += 1;
        this.waveClearedCount += 1;
        this.bossKillsInRun += 1;
        this.codexKillsDelta[pb.codexKey] = (this.codexKillsDelta[pb.codexKey] ?? 0) + 1;
        this.theatersCleared.add(pb.theaterId);

        const modeMeritMul = this.endlessMode ? 1.35 : 1.0;
        const styleMerit = 1 + STYLE_RANK_CONFIG[this.styleRank].meritBonus;
        this.meritRun +=
          pb.meritValue *
          this.build.meritMult *
          this.getDifficultyConfig().meritMult *
          modeMeritMul *
          styleMerit;

        this.bumpCombo(12);
        this.addStylePoints(260);
        this.addScore(pb.scoreValue);
        this.addOverdriveCharge(40);

        if (!this.bossDamagedPlayer) {
          this.flawlessBossKilled = true;
          this.addScore(1500);
          this.feel.spawnCallout(this.px, this.py - 46, 'FLAWLESS KILL', '#ffe078', 1.25, 1.1);
          this.pushRadio(pickRadioLine('flawless_boss'));
        }

        this.pushAwacs(pb.bossName, 'CH-07 敌方明码', 'enemy', pb.defeatLine);
        this.checkMidRunMedals();
        this.syncMusicState();
        this.emitHud(true);
      }
    }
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
        this.damageEnemy(en, burnDmg, alivePart, false, false, true, 'synergy');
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
        if (!en.isHvt) {
          this.waveClearedCount += 1;
        }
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
            this.ewSlowedBulletIds.delete(this.enemyBullets[b].id);
            this.enemyBullets.splice(b, 1);
          }
        }
        this.damageEnemiesInRadius(f.x, f.y, r, 34 * level, 'synergy');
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
              this.ewSlowedBulletIds.delete(eb.id);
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
        this.ewSlowedBulletIds.delete(eb.id);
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
            this.ewSlowedBulletIds.delete(eb.id);
            this.enemyBullets.splice(i, 1);
            continue;
          }
          this.damagePlayer(eb.damage, eb.x, eb.y);
          this.ewSlowedBulletIds.delete(eb.id);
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
    const source: DamageSource = b.isWingman ? 'wingman' : 'cannon';
    this.damageEnemy(en, b.damage, part, b.crit, false, false, source);
    this.vfx.spawnArmorHitFx(hx, hy, b.vx, b.vy, b.crit);

    // Apex vulcan_overdrive: build heat-up fire rate stack up to +30% on hit
    if (!b.isWingman && this.hasApex('vulcan_overdrive')) {
      this.vulcanHeat = Math.min(0.3, this.vulcanHeat + 0.025);
      this.vulcanHeatDecayDelay = 0.65;
    }

    if (this.build.incendiaryLevel > 0) {
      en.burnTimer = Math.max(en.burnTimer, 2.2);
      en.burnDps = Math.max(en.burnDps, 10 * this.build.incendiaryLevel);
    }

    if (b.splashRadius && b.splashRadius > 0) {
      this.damageEnemiesInRadius(hx, hy, b.splashRadius, b.damage * 0.3, source);
      this.vfx.spawnRicochetSparks(hx, hy, 0, -1, 4);
    }

    if (
      this.hasSynergy('syn_du_detonation') &&
      b.crit &&
      (b.pierceLeft > 0 || this.build.piercingLevel > 0)
    ) {
      this.vfx.spawnShockwave(hx, hy, 54, '#ffaa44', 0.22, 2.0);
      this.vfx.spawnRicochetSparks(hx, hy, 0, -1, 8);
      this.damageEnemiesInRadius(hx, hy, 54, b.damage * 0.55, 'synergy');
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
        const styleMerit = 1 + STYLE_RANK_CONFIG[this.styleRank].meritBonus;
        const gain = Math.round(
          18 * this.build.meritMult * this.getDifficultyConfig().meritMult * styleMerit,
        );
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
    const styleOdMul = 1 + STYLE_RANK_CONFIG[this.styleRank].odBonus;
    this.overdriveCharge = Math.min(
      100,
      this.overdriveCharge + baseAmount * this.build.overdriveChargeMult * styleOdMul,
    );
    if (this.overdriveCharge >= 100 && this.mode === 'playing' && !this.bossDeathCascade) {
      this.activateOverdrive();
    }
  }

  private onGraze(gx: number, gy: number): void {
    this.grazeCount += 1;
    this.bumpCombo(1);
    this.addStylePoints(18);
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
        this.damageEnemy(nearest, this.build.cannonDamage * 1.4, part, true, false, false, 'synergy');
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
        this.triggerEmpShockwave(230, false, 'synergy');
      }
      if (overflow > 0) {
        this.hull = Math.max(0, this.hull - overflow);
        this.hullFlash = 1;
        this.deductStylePoints(240);
      } else {
        this.deductStylePoints(60);
      }
    } else {
      this.hull = Math.max(0, this.hull - finalAmt);
      this.hullFlash = 1;
      this.deductStylePoints(240);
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
    source: DamageSource = 'cannon',
    pierceShields = false,
  ): void {
    let damage = rawDamage;
    let critVisual = isCrit;

    if (en.shieldedByAegis && en.kind !== 'aegis_drone' && !pierceShields) {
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
        if (en.shieldedByAegis && en.kind !== 'aegis_drone' && !pierceShields) damage *= 0.55;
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
      const dealt = Math.min(Math.max(0, part.hp), damage);
      this.damageBreakdown[source] += dealt;

      part.hp -= damage;
      part.flash = 1;
      en.flash = 0.35;

      if (part.hp <= 0) {
        part.hp = 0;
        part.destroyed = true;
        this.vfx.spawnExplosion(pos.x, pos.y, 'boss');
        this.convertBulletsToShards(pos.x, pos.y, 220);
        this.feel.feedback('large');
        this.bumpCombo(5);
        this.addStylePoints(180);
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
          this.killEnemy(en, isMissile);
        }
        return;
      }

      en.hp = en.parts.reduce((acc, p) => acc + Math.max(0, p.hp), 0);
      return;
    }

    const dealt = Math.min(Math.max(0, en.hp), damage);
    this.damageBreakdown[source] += dealt;

    en.hp -= damage;
    en.flash = 1;
    if (en.hp <= 0) this.killEnemy(en, isMissile);
  }

  private killEnemy(en: EnemyEntity, killedBySalvo = false): void {
    const idx = this.enemies.findIndex((e) => e.id === en.id);
    if (idx < 0) return;
    this.enemies.splice(idx, 1);

    // Boss enters 1.12s dramatic slow-mo death cascade!
    if (en.kind === 'boss') {
      const theater = this.getActiveTheater();
      this.convertBulletsToShards(en.x, en.y, 9999);
      this.warnings = [];
      this.lasers = [];
      this.cruiseTelegraphs = [];
      this.locks = [];
      this.bossDeathCascade = {
        x: en.x,
        y: en.y,
        width: en.width,
        height: en.height,
        spriteKey: en.spriteKey,
        dualAce: en.dualAce,
        timer: 1.12,
        duration: 1.12,
        nextBlastTimer: 0.02,
        blastStep: 0,
      };
      this.pendingKilledBoss = {
        scoreValue: en.scoreValue,
        meritValue: en.meritValue,
        theaterId: theater.id,
        bossName: theater.boss.name,
        defeatLine: theater.boss.defeatLine,
        codexKey: en.codexKey,
      };
      this.feel.addTrauma(0.55);
      this.emitHud(true);
      return;
    }

    this.kills += 1;
    if (!en.isHvt) {
      this.waveClearedCount += 1;
    }
    this.codexKillsDelta[en.codexKey] = (this.codexKillsDelta[en.codexKey] ?? 0) + 1;

    const modeMeritMul = this.endlessMode ? 1.35 : 1.0;
    const corridorMeritMul = this.currentCorridor === 'ace_intercept' ? 1.8 : 1.0;
    const styleMeritMul = 1 + STYLE_RANK_CONFIG[this.styleRank].meritBonus;
    const meritGain =
      en.meritValue *
      this.build.meritMult *
      this.getDifficultyConfig().meritMult *
      modeMeritMul *
      corridorMeritMul *
      styleMeritMul;
    this.meritRun += meritGain;

    this.bumpCombo(en.kind === 'elite_leader' || en.isHvt ? 6 : 1);

    // Real-time combat style points (+28 normal, +75 elite/HVT, +18 multi-lock salvo extra kill)
    this.addStylePoints(en.kind === 'elite_leader' || en.isElite || en.isHvt ? 75 : 28);
    if (killedBySalvo) {
      this.salvoKillWindow = 0.85;
      this.salvoKillCount += 1;
      if (this.salvoKillCount >= 2) {
        this.addStylePoints(18);
      }
    }

    this.addScore(en.scoreValue);

    const odGain =
      en.kind === 'cruise_missile'
        ? 8
        : en.kind === 'elite_leader' || en.isHvt
          ? 18
          : en.kind === 'drone_swarm'
            ? 2.4
            : 4.5;
    this.addOverdriveCharge(odGain);

    if (en.isHvt) {
      this.hvtKillsInRun += 1;
      this.convertBulletsToShards(en.x, en.y, 220);
      this.spawnPickup('merit_box', en.x - 18, en.y);
      this.spawnPickup(
        this.hull < this.build.maxHull * 0.7 ? 'repair' : 'overdrive_core',
        en.x + 18,
        en.y,
      );
      this.feel.spawnCallout(
        en.x,
        en.y - 24,
        `HVT BOUNTY +${Math.round(meritGain)}`,
        '#f5c451',
        1.2,
        1.0,
      );
      this.pushRadio(pickRadioLine('hvt_killed'));
      this.checkMidRunMedals();
    } else if (en.kind === 'cruise_missile') {
      this.feel.spawnCallout(en.x, en.y - 16, 'INTERCEPT +OD', '#6be5ff', 1.05, 0.75);
    } else if (en.kind === 'aegis_drone') {
      this.vfx.spawnShockwave(en.x, en.y, 175, '#5ee0c4', 0.36, 2.4);
      this.feel.spawnCallout(en.x, en.y - 18, 'AEGIS SHATTER', '#6be5ff', 1.05, 0.75);
      this.convertBulletsToShards(en.x, en.y, 110);
      for (const ally of [...this.enemies]) {
        if (!this.enemies.includes(ally)) continue;
        if (Math.hypot(ally.x - en.x, ally.y - en.y) <= 175) {
          ally.stunTimer = Math.max(ally.stunTimer, 1.4);
          this.damageEnemy(ally, 65, ally.parts?.find((p) => !p.destroyed), false, false, false, 'synergy');
        }
      }
    } else if (en.kind === 'supply_transport') {
      this.spawnPickup('repair', en.x - 24, en.y);
      this.spawnPickup('overdrive_core', en.x, en.y - 12);
      this.spawnPickup('merit_box', en.x + 24, en.y + 8);
      this.feel.spawnCallout(en.x, en.y - 24, 'SUPPLY CAPTURED', '#f5d26a', 1.15, 0.9);
    } else if (en.kind === 'elite_leader') {
      this.convertBulletsToShards(en.x, en.y, 220);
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
    } else {
      const dropped = rollDroppedPickupKind(
        en.kind,
        this.build.supplyDropMult,
        this.hull / Math.max(1, this.build.maxHull),
      );
      if (dropped) this.spawnPickup(dropped, en.x, en.y);
    }

    const expScale = en.kind === 'interceptor' || en.kind === 'drone_swarm' ? 'small' : 'medium';
    this.vfx.spawnExplosion(en.x, en.y, expScale);
    this.feel.feedback(
      en.kind === 'ace_fox' || en.kind === 'elite_leader' || en.isHvt ? 'medium' : 'small',
    );
    if (en.kind === 'elite_leader') this.syncMusicState();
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
    const styleMult = STYLE_RANK_CONFIG[this.styleRank].scoreMult;
    this.score += Math.round(base * (1 + Math.min(5, this.combo * comboRate)) * styleMult);
  }

  private buildMedalContext(clearedCampaign: boolean): RunMedalContext {
    return {
      clearedCampaign,
      gameMode: this.gameMode,
      difficulty: this.difficulty,
      jetId: this.jetId,
      spWeaponId: this.spWeaponId,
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
      apexCount: this.build.apexUpgrades.length,
      maxStyleRank: this.maxStyleRank,
      cancelShardsCollected: this.cancelShardsCollected,
      hvtKillsInRun: this.hvtKillsInRun,
      blackMarketEntered: this.blackMarketEntered,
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

    // Pilot Rank & Jet Mastery XP progression
    const { pilotXp: pilotXpEarned, masteryXp: jetMasteryXpEarned } = computeSortieXp(
      this.score,
      this.globalWave,
      this.kills,
      clearedCampaign,
    );
    const prevRank = getPilotRank(this.saveRef.pilotXp).current;
    const nextRank = getPilotRank(this.saveRef.pilotXp + pilotXpEarned).current;
    const rankLeveledUp =
      nextRank.level > prevRank.level ? `${nextRank.code} ${nextRank.title}` : undefined;

    const prevMastery = getJetMastery(this.saveRef.jetMasteryXp[this.jetId] ?? 0);
    const nextMastery = getJetMastery(
      (this.saveRef.jetMasteryXp[this.jetId] ?? 0) + jetMasteryXpEarned,
    );
    const masteryLeveledUp = nextMastery.level > prevMastery.level ? nextMastery.level : undefined;

    const cleanBreakdown: DamageBreakdown = {
      cannon: Math.round(this.damageBreakdown.cannon),
      missile: Math.round(this.damageBreakdown.missile),
      wingman: Math.round(this.damageBreakdown.wingman),
      synergy: Math.round(this.damageBreakdown.synergy),
      overdrive: Math.round(this.damageBreakdown.overdrive),
    };

    const log: FlightLogEntry = {
      id: `${Date.now()}-${Math.floor(Math.random() * 9999)}`,
      dateIso: new Date().toISOString(),
      jetId: this.jetId,
      jetName: `${jet.code} ${jet.name}`,
      livery: this.livery,
      spWeaponId: this.spWeaponId,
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
      maxStyleRank: this.maxStyleRank,
      meritEarned: totalRunMerit,
      upgrades: this.equippedUpgrades.map((u) => ({ ...u })),
      synergies: [...this.build.activeSynergies],
      medalsEarned: this.runUnlockedMedals.map((m) => m.id),
      damageBreakdown: cleanBreakdown,
      pilotRankCode: nextRank.code,
    };

    const extras: FlightLogRecordExtras = {
      bossKillsInRun: this.bossKillsInRun,
      codexKillsDelta: { ...this.codexKillsDelta },
      newMedals: this.runUnlockedMedals.map((m) => m.id),
      newLiveries,
      medalBonusMerit,
      pilotXpEarned,
      jetMasteryXpEarned,
      tutorialDone: this.tutorialCompletedThisRun || undefined,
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
    audio.setStyleIntensity(0);
    this.syncMusicState();
    this.emitHud(true);

    this.callbacks.onRunFinished({
      log,
      clearedCampaign,
      extras,
      unlockedMedals: [...this.runUnlockedMedals],
      pilotXpEarned,
      jetMasteryXpEarned,
      masteryLeveledUp,
      rankLeveledUp,
    });
  }

  private emitHud(force: boolean): void {
    if (!force && this.mode === 'title') return;
    const theater = this.getActiveTheater();
    const jet = JET_SPECS[this.jetId];
    const boss = this.enemies.find((e) => e.kind === 'boss');
    const hvt = this.enemies.find((e) => e.isHvt);
    const readyLocks = this.locks.filter((l) => l.progress >= 1).length;

    const snapshot: HudSnapshot = {
      mode: this.mode,
      gameMode: this.gameMode,
      difficulty: this.difficulty,
      jetId: this.jetId,
      livery: this.livery,
      spWeaponId: this.spWeaponId,
      hull: Math.ceil(this.hull),
      maxHull: Math.ceil(this.build.maxHull),
      shield: Math.ceil(this.shield),
      maxShield: Math.ceil(this.build.maxShield),
      shieldRecharging:
        this.timeSinceHit >= this.getEffectiveShieldDelay() && this.shield < this.build.maxShield,
      score: this.score,
      meritRun: Math.round(this.meritRun),
      combo: this.combo,
      maxCombo: this.maxCombo,
      grazeCount: this.grazeCount,
      kills: this.kills,
      styleRank: this.styleRank,
      styleProgress: this.styleProgress,
      styleMult: this.styleMult,
      overdriveCharge: Math.round(this.overdriveCharge),
      overdriveActive: this.overdriveTimer > 0,
      overdriveName: jet.overdriveName,
      locksCount: readyLocks,
      maxLocks: this.getEffectiveMaxLocks(),
      salvoCooldown: this.salvoCooldown,
      salvoCooldownMax: this.getEffectiveSalvoCooldownMax(),
      flareCooldown: this.flareCooldown,
      flareCooldownMax: this.build.flareCooldown,
      ciwsLevel: this.build.ciwsLevel,
      wingmanCount: this.build.wingmanCount,
      autoSalvo: this.autoSalvo,
      ecmJammed: this.ecmJammed,
      rwrThreatCount: this.rwrThreats.length,
      rerollsLeft: this.rerollsLeft,
      corridorKind: this.currentCorridor,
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
      hvtActive: !!hvt,
      hvtName: hvt?.hvtName ?? '',
      hvtTimeLeft: Math.max(0, hvt?.hvtTimer ?? 0),
      hvtHpRatio: hvt ? Math.max(0, hvt.hp / Math.max(1, hvt.maxHp)) : 0,
      equippedUpgrades: this.equippedUpgrades,
      activeSynergies: [...this.build.activeSynergies],
      apexUpgrades: [...this.build.apexUpgrades],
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
    const rollProgress =
      this.rollTimer > 0 ? 1 - this.rollTimer / Math.max(0.01, this.rollDurationActive) : 0;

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
      cancelShards: this.cancelShards,
      vaporCones: this.vfx.vaporCones,
      emlBeams: this.emlBeams,
      ewPulseRings: this.vfx.ewPulseRings,
      alliedStrikes: this.alliedStrikes,
      hazardLanes: this.hazardLanes,
      bossDeathCascade: this.bossDeathCascade,
      styleRank: this.styleRank,
      tutorialHint: this.tutorial.getHint(this.waveInTheater, this.globalWave),
      playerHullRatio: this.hull / Math.max(1, this.build.maxHull),
      feel: this.feel,
      weather: this.weather,
      getBossPartPos: getBossPartPosition,
    };

    renderCombatFrame(this.ctx, rc);
  }
}
