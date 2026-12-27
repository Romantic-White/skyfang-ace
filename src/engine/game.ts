import type {
  AwacsMessage,
  EnemySpriteKey,
  EquippedUpgradeEntry,
  FlightLogEntry,
  GameModeState,
  HudSnapshot,
  JetId,
  PlayerBuildState,
  SaveDataV1,
  UpgradeDef,
} from '../types';
import { JET_SPECS } from '../data/jets';
import { THEATERS } from '../data/theaters';
import { AIRDROP_UPGRADES } from '../data/upgrades';
import { assetManager } from './assets';
import { audio } from './audio';

export const PLAYFIELD_W = 560;

interface PlayerBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  pierceLeft: number;
  crit: boolean;
  isWingman?: boolean;
  hitIds: Set<number>;
}

interface MuzzleFlash {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  length: number;
}

interface SmokeTrailPoint {
  x: number;
  y: number;
  age: number;
}

interface LingeringSmokeRibbon {
  pts: SmokeTrailPoint[];
  maxAge: number;
  baseWidth: number;
}

interface HomingMissile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  damage: number;
  blastRadius: number;
  targetEnemyId: number;
  targetPartId?: string;
  life: number;
  trail: SmokeTrailPoint[];
  cluster: number;
}

interface EnemyBullet {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  kind: 'tracer' | 'flak' | 'missile';
  luredByFlareId?: number;
  speed?: number;
  life: number;
  trail?: SmokeTrailPoint[];
  grazed: boolean;
}

interface Flare {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  smokeAccum: number;
  blastPending: boolean;
}

interface WarningTelegraph {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  timer: number;
  duration: number;
  color: string;
  ownerId: number;
}

interface LaserBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  life: number;
  maxLife: number;
  color: string;
  damageTick: number;
}

interface CiwsBurst {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
}

interface DebrisPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  size: number;
  life: number;
  maxLife: number;
  smokeAccum: number;
  burning: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'shrapnel' | 'smoke' | 'fireball' | 'flash' | 'missile_smoke' | 'graze_arc';
  hotBiasX?: number;
  hotBiasY?: number;
}

interface CloudInstance {
  x: number;
  y: number;
  scale: number;
  speed: number;
  alpha: number;
  spriteIndex: number;
  layer: 'mid' | 'fore';
  flipX: boolean;
}

interface BossPartState {
  id: string;
  name: string;
  offsetX: number;
  offsetY: number;
  radius: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  isCore?: boolean;
  weaponType: 'spread' | 'missile' | 'laser' | 'burst' | 'ace';
  fireTimer: number;
  flash: number;
  smokeTimer: number;
  phaseOffset: number;
}

interface EnemyEntity {
  id: number;
  kind: 'interceptor' | 'bomber' | 'ace_fox' | 'boss';
  spriteKey: EnemySpriteKey;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  radius: number;
  hp: number;
  maxHp: number;
  scoreValue: number;
  meritValue: number;
  fireTimer: number;
  age: number;
  flash: number;
  damageSmokeTimer: number;
  patternSeed: number;
  dualAce?: boolean;
  parts?: BossPartState[];
}

interface LockEntry {
  enemyId: number;
  partId?: string;
  progress: number;
  order: number;
}

export interface GameCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onAirdropReady: (choices: UpgradeDef[]) => void;
  onCampaignCleared: (log: FlightLogEntry) => void;
  onGameOver: (log: FlightLogEntry) => void;
}

export class SkyfangGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: GameCallbacks;
  private resizeObserver: ResizeObserver | null = null;
  private rafId = 0;
  private lastTs = 0;
  private fpsSmooth = 60;

  // Strict 1:1 uniform pixel scaling metrics (ZERO distortion on any screen!)
  private uniformScale = 1;
  private worldH = 800;
  private offsetX = 0;

  private mode: GameModeState = 'title';
  private jetId: JetId = 'j20';
  private saveRef: SaveDataV1;
  private build!: PlayerBuildState;

  // Player state
  private px = PLAYFIELD_W / 2;
  private py = 672;
  private pvx = 0;
  private pvy = 0;
  private bankAngle = 0;
  private hitJitter = 0;
  private cannonBarrelToggle = 0;
  private hull = 100;
  private shield = 85;
  private timeSinceHit = 10;
  private hitInvuln = 0;
  private rollTimer = 0;
  private rollDuration = 0.58;
  private flareCooldown = 0;
  private cannonTimer = 0;
  private wingmanFireTimer = 0;
  private ciwsTimer = 0;
  private empTimer = 8;
  private salvoCooldown = 0;
  private readonly salvoCooldownMax = 0.72;
  private overdriveCharge = 0;
  private overdriveTimer = 0;
  private shieldFlash = 0;
  private hullFlash = 0;

  // Delicate high-altitude wingtip condensation ribbons
  private contrailLeft: Array<{ x: number; y: number; alpha: number }> = [];
  private contrailRight: Array<{ x: number; y: number; alpha: number }> = [];

  // Input state
  private keys = new Set<string>();
  private pointerActive = false;
  private pointerTargetX = PLAYFIELD_W / 2;
  private pointerTargetY = 672;
  private touchDragging = false;
  private activeTouchId: number | null = null;
  private touchLastX = 0;
  private touchLastY = 0;
  private autoSalvo = false;

  // Progression & Telemetry
  private score = 0;
  private meritRun = 0;
  private combo = 0;
  private comboTimer = 0;
  private maxCombo = 0;
  private grazeCount = 0;
  private kills = 0;
  private durationSec = 0;
  private theaterIndex = 0;
  private waveInTheater = 1;
  private globalWave = 1;
  private endlessMode = false;
  private waveSpawnQueue: Array<{ delay: number; kind: EnemyEntity['kind']; x: number }> = [];
  private waveElapsed = 0;
  private waveTotalEnemies = 1;
  private waveClearedCount = 0;
  private waveTransitionDelay = 0;

  // Entities
  private nextId = 1;
  private enemies: EnemyEntity[] = [];
  private playerBullets: PlayerBullet[] = [];
  private muzzleFlashes: MuzzleFlash[] = [];
  private missiles: HomingMissile[] = [];
  private enemyBullets: EnemyBullet[] = [];
  private flares: Flare[] = [];
  private warnings: WarningTelegraph[] = [];
  private lasers: LaserBeam[] = [];
  private ciwsBursts: CiwsBurst[] = [];
  private debris: DebrisPiece[] = [];
  private lingeringTrails: LingeringSmokeRibbon[] = [];
  private particles: Particle[] = [];
  private locks: LockEntry[] = [];
  private lockScanAccum = 0;
  private radarSweepPhase = 0;

  // Upgrades & AWACS
  private upgradeCounts = new Map<string, number>();
  private equippedUpgrades: EquippedUpgradeEntry[] = [];
  private pendingAirdropChoices: UpgradeDef[] = [];
  private awacsFeed: AwacsMessage[] = [];
  private awacsSeq = 1;

  // Visual polish
  private scrollY = 0;
  private clouds: CloudInstance[] = [];
  private hitstopTimer = 0;
  private shakeTimer = 0;
  private shakeMag = 0;
  private hudEmitTimer = 0;

  constructor(canvas: HTMLCanvasElement, save: SaveDataV1, callbacks: GameCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
    this.saveRef = save;
    this.autoSalvo = save.autoSalvo;
    this.jetId = save.selectedJet;
    this.callbacks = callbacks;

    this.resizeCanvas();
    this.px = PLAYFIELD_W / 2;
    this.py = this.worldH - 124;
    this.pointerTargetY = this.py;

    this.initClouds();
    this.build = this.computeInitialBuild(this.jetId, this.saveRef);
    this.bindInputs();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
      this.resizeObserver.observe(this.canvas);
    }

    this.pushAwacs('AWACS 天眼', 'info', '战术数据链已连通。请选定座机准备升空截击。');
  }

  public syncSave(save: SaveDataV1): void {
    this.saveRef = save;
    this.autoSalvo = save.autoSalvo;
    if (this.mode === 'title') {
      this.jetId = save.selectedJet;
      this.build = this.computeInitialBuild(this.jetId, save);
      this.hull = this.build.maxHull;
      this.shield = this.build.maxShield;
      this.emitHud(true);
    }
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

  private initClouds(): void {
    this.clouds = [];
    // Mid-altitude volumetric cumulus formations (sparse & natural, never muddy gray ovals!)
    for (let i = 0; i < 7; i++) {
      this.clouds.push({
        x: Math.random() * PLAYFIELD_W,
        y: (i / 7) * (this.worldH + 260) - 120,
        scale: 0.65 + Math.random() * 0.55,
        speed: 62 + Math.random() * 34,
        alpha: 0.36 + Math.random() * 0.22,
        spriteIndex: i % 6,
        layer: 'mid',
        flipX: i % 2 === 1,
      });
    }
    // Foreground wind-sheared cirrus mist wisps
    for (let i = 0; i < 4; i++) {
      this.clouds.push({
        x: Math.random() * PLAYFIELD_W,
        y: (i / 4) * (this.worldH + 220) - 100,
        scale: 0.8 + Math.random() * 0.5,
        speed: 195 + Math.random() * 95,
        alpha: 0.28 + Math.random() * 0.16,
        spriteIndex: i % 3,
        layer: 'fore',
        flipX: i % 2 === 0,
      });
    }
  }

  private computeInitialBuild(jetId: JetId, save: SaveDataV1): PlayerBuildState {
    const jet = JET_SPECS[jetId];
    const h = save.hangar;
    const dmgScale = 1 + h.firepower * 0.1;
    const flareScale = Math.max(0.55, 1 - h.flareCooldown * 0.08);
    return {
      maxHull: jet.baseHull + h.armor * 18,
      maxShield: jet.baseShield + h.shield * 16,
      shieldRegenRate: 14 * (1 + h.shield * 0.12),
      shieldRegenDelay: 3.1,
      moveSpeed: jet.speed,
      cannonDamage: jet.cannonDamage * dmgScale,
      cannonRate: jet.cannonRate,
      cannonSpread: jet.cannonSpread,
      piercingLevel: jet.piercing ? 1 : 0,
      critChance: jet.critChance,
      critMultiplier: 1.65,
      maxLocks: Math.min(12, jet.maxLocks + h.radar),
      lockSpeed: jet.lockSpeed * (1 + h.radar * 0.14),
      missileDamage: jet.missileDamage * dmgScale,
      missileBlastRadius: jet.heavyRockets ? 66 : 38,
      missileCluster: jet.heavyRockets ? 1 : 0,
      flareCooldown: jet.flareCooldown * flareScale,
      flareBlastLevel: 0,
      ciwsLevel: 0,
      wingmanCount: jet.startingWingmen,
      empLevel: 0,
      grazeRadiusBonus: 0,
      grazeChargeBonus: 0,
      grazeShieldRestore: 0,
      overclockCount: 0,
    };
  }

  public startNewSortie(jetId: JetId, save: SaveDataV1): void {
    audio.unlock();
    this.resizeCanvas();
    this.saveRef = save;
    this.jetId = jetId;
    this.autoSalvo = save.autoSalvo;
    this.build = this.computeInitialBuild(jetId, save);

    this.px = PLAYFIELD_W / 2;
    this.py = this.worldH - 124;
    this.pvx = 0;
    this.pvy = 0;
    this.bankAngle = 0;
    this.hitJitter = 0;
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
    this.shieldFlash = 0;
    this.hullFlash = 0;

    this.score = 0;
    this.meritRun = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.grazeCount = 0;
    this.kills = 0;
    this.durationSec = 0;
    this.theaterIndex = 0;
    this.waveInTheater = 1;
    this.globalWave = 1;
    this.endlessMode = false;
    this.waveTransitionDelay = 0;

    this.enemies = [];
    this.playerBullets = [];
    this.muzzleFlashes = [];
    this.missiles = [];
    this.enemyBullets = [];
    this.flares = [];
    this.warnings = [];
    this.lasers = [];
    this.ciwsBursts = [];
    this.debris = [];
    this.lingeringTrails = [];
    this.particles = [];
    this.locks = [];
    this.contrailLeft = [];
    this.contrailRight = [];
    this.upgradeCounts.clear();
    this.equippedUpgrades = [];
    this.pendingAirdropChoices = [];
    this.awacsFeed = [];

    this.mode = 'playing';
    const jet = JET_SPECS[jetId];
    const theater = THEATERS[0];
    this.pushAwacs('AWACS 天眼', 'ace', `${jet.callsign} 升空确认！进入战区 1「${theater.name}」，自由开火！`);
    this.setupWave(0, 1, 1);
    this.emitHud(true);
  }

  public continueEndlessMode(): void {
    if (this.mode !== 'campaign_clear') return;
    this.endlessMode = true;
    this.globalWave += 1;
    this.theaterIndex = (this.theaterIndex + 1) % THEATERS.length;
    this.waveInTheater = 1;
    this.shield = this.build.maxShield;
    this.hull = Math.min(this.build.maxHull, this.hull + Math.round(this.build.maxHull * 0.35));
    this.mode = 'playing';
    this.pushAwacs('AWACS 天眼', 'ace', '已切入【无尽王牌模式】！敌军精锐源源不绝，军工超频全面开放！');
    this.setupWave(this.theaterIndex, this.waveInTheater, this.globalWave);
    this.emitHud(true);
  }

  public getAbortSummary(): { meritEarned: number; score: number; wave: number; kills: number } {
    return {
      meritEarned: this.meritRun,
      score: this.score,
      wave: this.globalWave,
      kills: this.kills,
    };
  }

  public returnToTitle(): void {
    this.mode = 'title';
    this.jetId = this.saveRef.selectedJet;
    this.build = this.computeInitialBuild(this.jetId, this.saveRef);
    this.hull = this.build.maxHull;
    this.shield = this.build.maxShield;
    this.timeSinceHit = 10;
    this.hitInvuln = 0;
    this.rollTimer = 0;
    this.flareCooldown = 0;
    this.salvoCooldown = 0;
    this.overdriveCharge = 0;
    this.overdriveTimer = 0;
    this.shieldFlash = 0;
    this.hullFlash = 0;

    this.score = 0;
    this.meritRun = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.grazeCount = 0;
    this.kills = 0;
    this.durationSec = 0;
    this.theaterIndex = 0;
    this.waveInTheater = 1;
    this.globalWave = 1;
    this.endlessMode = false;
    this.waveSpawnQueue = [];
    this.waveClearedCount = 0;
    this.waveTotalEnemies = 1;
    this.waveTransitionDelay = 0;

    this.enemies = [];
    this.playerBullets = [];
    this.muzzleFlashes = [];
    this.missiles = [];
    this.enemyBullets = [];
    this.flares = [];
    this.warnings = [];
    this.lasers = [];
    this.ciwsBursts = [];
    this.debris = [];
    this.lingeringTrails = [];
    this.particles = [];
    this.locks = [];
    this.contrailLeft = [];
    this.contrailRight = [];
    this.upgradeCounts.clear();
    this.equippedUpgrades = [];
    this.pendingAirdropChoices = [];
    this.awacsFeed = [];
    this.pushAwacs('AWACS 天眼', 'info', '已返航基地机库待命，功勋与武装配置已同步。');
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
    if (this.mode !== 'playing') return false;
    if (this.salvoCooldown > 0) return false;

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
    if (this.mode !== 'playing') return false;
    if (this.flareCooldown > 0 || this.rollTimer > 0) return false;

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
      this.pushAwacs('AWACS 天眼', 'info', `红外热焰弹成功诱偏 ${deflected} 枚敌方来袭导弹！`);
    }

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

    if (this.build.maxHull > prevMaxHull) {
      this.hull = Math.min(this.build.maxHull, this.hull + (this.build.maxHull - prevMaxHull) + 12);
    }
    if (this.build.maxShield > prevMaxShield) {
      this.shield = Math.min(this.build.maxShield, this.shield + (this.build.maxShield - prevMaxShield));
    }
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
    this.pushAwacs('后勤空投组', 'info', `战术模块【${def.name}】挂载完成！`);
    this.pendingAirdropChoices = [];

    this.advanceWaveAfterAirdrop();
    this.emitHud(true);
  }

  private advanceWaveAfterAirdrop(): void {
    this.globalWave += 1;
    if (this.waveInTheater >= 5) {
      this.waveInTheater = 1;
      this.theaterIndex = (this.theaterIndex + 1) % THEATERS.length;
    } else {
      this.waveInTheater += 1;
    }
    this.mode = 'playing';
    this.setupWave(this.theaterIndex, this.waveInTheater, this.globalWave);
  }

  private setupWave(theaterIdx: number, waveInTheater: number, globalWave: number): void {
    const theater = THEATERS[theaterIdx];
    this.waveSpawnQueue = [];
    this.waveElapsed = 0;
    this.waveClearedCount = 0;
    this.warnings = [];
    this.lasers = [];

    if (waveInTheater === 5) {
      this.waveTotalEnemies = 1;
      this.spawnBoss(theater, globalWave);
      this.pushAwacs(
        'AWACS 天眼',
        'alert',
        `[暴击] 高危目标 ${theater.boss.name}（${theater.boss.codename}）切入空域 · 优先 [锁定] 拆解外翼炮塔！`,
      );
      return;
    }

    const baseCount = 8 + waveInTheater * 3 + Math.floor(globalWave * 1.1);
    const total = Math.min(34, baseCount);
    this.waveTotalEnemies = total;

    for (let i = 0; i < total; i++) {
      const delay = 0.45 + i * Math.max(0.32, 0.76 - globalWave * 0.018);
      let kind: EnemyEntity['kind'] = 'interceptor';
      const roll = Math.random();
      if (i > 2 && roll < 0.18 + waveInTheater * 0.04) {
        kind = 'ace_fox';
      } else if (i > 1 && roll < 0.44 + waveInTheater * 0.05) {
        kind = 'bomber';
      }
      const laneX = 64 + ((i * 137 + Math.floor(Math.random() * 90)) % (PLAYFIELD_W - 128));
      this.waveSpawnQueue.push({ delay, kind, x: laneX });
    }

    if (waveInTheater === 1) {
      this.pushAwacs('AWACS 天眼', 'info', `进入战区 ${theater.index + 1}「${theater.name}」 · ${theater.altitude}`);
    } else {
      this.pushAwacs(
        'AWACS 天眼',
        'info',
        `第 ${waveInTheater}/5 波敌机编队来袭（总计 ${total} 架），雷达扫频锁定就绪。`,
      );
    }
  }

  private spawnEnemy(kind: EnemyEntity['kind'], x: number): void {
    const scale = 1 + (this.globalWave - 1) * 0.16 + (this.endlessMode ? (this.globalWave - 20) * 0.12 : 0);
    if (kind === 'interceptor') {
      const hp = Math.round(42 * scale);
      this.enemies.push({
        id: this.nextId++,
        kind,
        spriteKey: 'interceptor',
        x,
        y: -52,
        vx: (Math.random() - 0.5) * 70,
        vy: 112 + Math.random() * 48,
        width: 58,
        height: 66,
        radius: 22,
        hp,
        maxHp: hp,
        scoreValue: 180,
        meritValue: 2,
        fireTimer: 0.7 + Math.random() * 0.9,
        age: 0,
        flash: 0,
        damageSmokeTimer: 0,
        patternSeed: Math.random() * Math.PI * 2,
      });
    } else if (kind === 'bomber') {
      const hp = Math.round(135 * scale);
      this.enemies.push({
        id: this.nextId++,
        kind,
        spriteKey: 'bomber',
        x,
        y: -68,
        vx: (Math.random() - 0.5) * 35,
        vy: 64 + Math.random() * 20,
        width: 88,
        height: 82,
        radius: 34,
        hp,
        maxHp: hp,
        scoreValue: 420,
        meritValue: 5,
        fireTimer: 1.0 + Math.random() * 0.7,
        age: 0,
        flash: 0,
        damageSmokeTimer: 0,
        patternSeed: Math.random() * Math.PI * 2,
      });
    } else {
      const hp = Math.round(98 * scale);
      this.enemies.push({
        id: this.nextId++,
        kind: 'ace_fox',
        spriteKey: 'ace_fox',
        x,
        y: -62,
        vx: (x < PLAYFIELD_W / 2 ? 1 : -1) * 90,
        vy: 96,
        width: 68,
        height: 76,
        radius: 26,
        hp,
        maxHp: hp,
        scoreValue: 560,
        meritValue: 7,
        fireTimer: 1.15 + Math.random() * 0.5,
        age: 0,
        flash: 0,
        damageSmokeTimer: 0,
        patternSeed: Math.random() * Math.PI * 2,
      });
    }
  }

  private spawnBoss(theater: (typeof THEATERS)[number], globalWave: number): void {
    const endlessBoost = this.endlessMode ? 1 + (globalWave - 20) * 0.18 : 1;
    const totalHp = Math.round(theater.boss.baseHp * endlessBoost);
    const parts: BossPartState[] = theater.boss.parts.map((p, idx) => {
      const pHp = Math.round(totalHp * p.hpRatio);
      return {
        id: p.id,
        name: p.name,
        offsetX: p.offsetX,
        offsetY: p.offsetY,
        radius: p.radius,
        hp: pHp,
        maxHp: pHp,
        destroyed: false,
        isCore: p.isCore,
        weaponType: p.weaponType,
        fireTimer: 1.4 + idx * 0.55,
        flash: 0,
        smokeTimer: 0,
        phaseOffset: idx * Math.PI,
      };
    });

    this.enemies.push({
      id: this.nextId++,
      kind: 'boss',
      spriteKey: theater.boss.spriteKey,
      dualAce: theater.boss.dualAce,
      x: PLAYFIELD_W / 2,
      y: -120,
      vx: 0,
      vy: 68,
      width: theater.boss.width,
      height: theater.boss.height,
      radius: 56,
      hp: totalHp,
      maxHp: totalHp,
      scoreValue: 5000 + theater.index * 2500,
      meritValue: 45 + theater.index * 20,
      fireTimer: 2.0,
      age: 0,
      flash: 0,
      damageSmokeTimer: 0,
      patternSeed: 0,
      parts,
    });
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      this.keys.add(code);

      if (this.mode === 'airdrop') {
        const digit = Number(e.key);
        if (digit >= 1 && digit <= 6) {
          this.pickAirdropUpgrade(digit - 1);
        }
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        if (this.mode === 'playing' || this.mode === 'paused') {
          this.togglePause();
        }
        return;
      }

      if (this.mode !== 'playing') return;

      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        e.preventDefault();
        this.triggerBarrelRoll();
      } else if (code === 'KeyJ' || code === 'KeyK') {
        e.preventDefault();
        this.triggerMissileSalvo();
      } else if (code === 'KeyM') {
        this.autoSalvo = !this.autoSalvo;
        this.emitHud(true);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const toLogical = (clientX: number, clientY: number) => {
      const rect = this.canvas.getBoundingClientRect();
      const s = this.uniformScale || rect.width / PLAYFIELD_W || 1;
      return {
        x: (clientX - rect.left) / s - this.offsetX,
        y: (clientY - rect.top) / s,
      };
    };

    this.canvas.addEventListener('mousemove', (e) => {
      if (this.mode !== 'playing' || this.touchDragging) return;
      const pos = toLogical(e.clientX, e.clientY);
      this.pointerActive = true;
      this.pointerTargetX = pos.x;
      this.pointerTargetY = pos.y;
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.pointerActive = false;
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.mode === 'playing') {
        this.triggerMissileSalvo();
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      audio.unlock();
      if (this.mode !== 'playing') return;
      if (e.button === 2) {
        this.triggerMissileSalvo();
      } else if (e.button === 0) {
        const pos = toLogical(e.clientX, e.clientY);
        this.pointerActive = true;
        this.pointerTargetX = pos.x;
        this.pointerTargetY = pos.y;
      }
    });

    this.canvas.addEventListener(
      'touchstart',
      (e) => {
        audio.unlock();
        if (this.mode !== 'playing') return;
        if (this.activeTouchId === null && e.changedTouches.length > 0) {
          const t = e.changedTouches[0];
          this.activeTouchId = t.identifier;
          this.touchDragging = true;
          this.pointerActive = false;
          const pos = toLogical(t.clientX, t.clientY);
          this.touchLastX = pos.x;
          this.touchLastY = pos.y;
        }
      },
      { passive: true },
    );

    this.canvas.addEventListener(
      'touchmove',
      (e) => {
        if (!this.touchDragging || this.mode !== 'playing') return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.activeTouchId) {
            e.preventDefault();
            const pos = toLogical(t.clientX, t.clientY);
            const dx = pos.x - this.touchLastX;
            const dy = pos.y - this.touchLastY;
            this.touchLastX = pos.x;
            this.touchLastY = pos.y;
            this.px = Math.max(28, Math.min(PLAYFIELD_W - 28, this.px + dx * 1.15));
            this.py = Math.max(60, Math.min(this.worldH - 44, this.py + dy * 1.15));
            this.pvx = dx * 28;
            break;
          }
        }
      },
      { passive: false },
    );

    const endTouch = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.activeTouchId) {
          this.activeTouchId = null;
          this.touchDragging = false;
          break;
        }
      }
    };
    this.canvas.addEventListener('touchend', endTouch, { passive: true });
    this.canvas.addEventListener('touchcancel', endTouch, { passive: true });
  }

  private update(dt: number): void {
    const scrollBoost = this.mode === 'playing' && this.overdriveTimer > 0 ? 1.4 : 1;
    this.scrollY += 94 * scrollBoost * dt;
    for (const c of this.clouds) {
      c.y += c.speed * scrollBoost * dt;
      if (c.y > this.worldH + 170) {
        c.y = -170 - Math.random() * 80;
        c.x = Math.random() * PLAYFIELD_W;
      }
    }

    if (this.mode !== 'playing') return;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    this.durationSec += dt;
    this.radarSweepPhase = (this.radarSweepPhase + dt * 2.2) % (Math.PI * 2);

    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.hitJitter > 0) this.hitJitter = Math.max(0, this.hitJitter - dt * 4.5);
    if (this.shieldFlash > 0) this.shieldFlash = Math.max(0, this.shieldFlash - dt * 4.5);
    if (this.hullFlash > 0) this.hullFlash = Math.max(0, this.hullFlash - dt * 2.8);
    if (this.hitInvuln > 0) this.hitInvuln = Math.max(0, this.hitInvuln - dt);
    if (this.rollTimer > 0) this.rollTimer = Math.max(0, this.rollTimer - dt);
    if (this.flareCooldown > 0) this.flareCooldown = Math.max(0, this.flareCooldown - dt);
    if (this.salvoCooldown > 0) this.salvoCooldown = Math.max(0, this.salvoCooldown - dt);

    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
      this.overdriveCharge = (this.overdriveTimer / 6.5) * 100;
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this.timeSinceHit += dt;
    if (this.timeSinceHit >= this.build.shieldRegenDelay && this.shield < this.build.maxShield) {
      this.shield = Math.min(this.build.maxShield, this.shield + this.build.shieldRegenRate * dt);
    }

    this.updatePlayerMovement(dt);
    this.updateWeaponsAndSystems(dt);
    this.updateWaveSpawner(dt);
    this.updateRadarLocks(dt);
    this.updateEnemies(dt);
    this.updateMissiles(dt);
    this.updateProjectiles(dt);
    this.updateFlares(dt);
    this.updateWarningsAndLasers(dt);
    this.updateDebris(dt);
    this.updateParticles(dt);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.08) {
      this.hudEmitTimer = 0;
      this.emitHud(false);
    }
  }

  private updatePlayerMovement(dt: number): void {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;

    const speed = this.build.moveSpeed * (this.overdriveTimer > 0 ? 1.15 : 1);

    if (kx !== 0 || ky !== 0) {
      this.pointerActive = false;
      const len = Math.hypot(kx, ky) || 1;
      this.pvx = (kx / len) * speed;
      this.pvy = (ky / len) * speed;
      this.px += this.pvx * dt;
      this.py += this.pvy * dt;
    } else if (this.pointerActive && !this.touchDragging) {
      const dx = this.pointerTargetX - this.px;
      const dy = this.pointerTargetY - this.py;
      const dist = Math.hypot(dx, dy);
      if (dist > 2) {
        const step = Math.min(dist, speed * 1.45 * dt);
        this.pvx = (dx / dist) * (step / dt);
        this.pvy = (dy / dist) * (step / dt);
        this.px += (dx / dist) * step;
        this.py += (dy / dist) * step;
      } else {
        this.pvx *= 0.8;
        this.pvy *= 0.8;
      }
    } else if (!this.touchDragging) {
      this.pvx *= 0.78;
      this.pvy *= 0.78;
    }

    this.px = Math.max(28, Math.min(PLAYFIELD_W - 28, this.px));
    this.py = Math.max(66, Math.min(this.worldH - 44, this.py));

    const targetBank = Math.max(-1, Math.min(1, this.pvx / 280));
    this.bankAngle += (targetBank - this.bankAngle) * Math.min(1, dt * 11);

    const { w: drawW, h: drawH } = assetManager.getJetDrawSize(this.jetId, 68);
    const bankShrink = 1 - Math.abs(this.bankAngle) * 0.2;
    const tipX = drawW * 0.48 * bankShrink;
    const tipY = this.jetId === 'b21' ? drawH * 0.22 : drawH * 0.26;
    this.contrailLeft.push({ x: this.px - tipX, y: this.py + tipY, alpha: 0.38 });
    this.contrailRight.push({ x: this.px + tipX, y: this.py + tipY, alpha: 0.38 });

    for (const trail of [this.contrailLeft, this.contrailRight]) {
      for (const pt of trail) {
        pt.y += 195 * dt;
        pt.alpha -= dt * 1.3;
      }
      while (trail.length > 0 && (trail[0].alpha <= 0 || trail.length > 22)) {
        trail.shift();
      }
    }
  }

  private updateWeaponsAndSystems(dt: number): void {
    const overdriveMul = this.overdriveTimer > 0 ? 1.35 : 1;

    // 1. 30mm Rotary Autocannon: alternating left/right gunports + ±1.4° realistic ballistic spread (ZERO stiff railway tracks!)
    this.cannonTimer -= dt;
    if (this.cannonTimer <= 0) {
      // Alternating rapid bursts fire twice as rhythmically per gunport while preserving DPS
      const totalBarrels = this.build.cannonSpread;
      const roundsThisPulse = Math.max(1, Math.ceil(totalBarrels / 2));
      const pulseScale = totalBarrels / roundsThisPulse;
      this.cannonTimer = 1 / (this.build.cannonRate * overdriveMul * pulseScale);

      this.cannonBarrelToggle = (this.cannonBarrelToggle + 1) % 2;
      const speed = 920 + this.build.piercingLevel * 120;

      for (let i = 0; i < roundsThisPulse; i++) {
        // Compute gunport lateral offset alternating port/starboard
        const slotIndex = (i * 2 + this.cannonBarrelToggle) % totalBarrels;
        const norm = totalBarrels === 1 ? 0 : slotIndex - (totalBarrels - 1) / 2;
        const gunX = this.px + norm * 9.5 + (Math.random() - 0.5) * 1.8;
        const gunY = this.py - 20 - Math.random() * 5;

        // Subtle realistic ±1.4° ballistic dispersion + slight spread fan if upgraded > 2 barrels
        const fan = totalBarrels > 2 ? norm * 0.028 : 0;
        const jitter = (Math.random() - 0.5) * 0.048; // ±1.38°
        const angle = -Math.PI / 2 + fan + jitter;

        const crit = Math.random() < this.build.critChance;
        const dmg = this.build.cannonDamage * (crit ? this.build.critMultiplier : 1);

        this.playerBullets.push({
          x: gunX,
          y: gunY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          damage: dmg,
          pierceLeft: this.build.piercingLevel,
          crit,
          hitIds: new Set(),
        });

        // Pointed conical muzzle flash + faint transient cordite smoke wisp
        this.muzzleFlashes.push({
          x: gunX,
          y: gunY - 2,
          life: 0.036,
          maxLife: 0.036,
          length: crit ? 14 : 10.5,
        });
      }

      if (Math.random() < 0.42) {
        const side = this.cannonBarrelToggle === 0 ? -1 : 1;
        this.particles.push({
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
      audio.playCannon(this.build.piercingLevel > 0);
    }

    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= dt;
      if (this.muzzleFlashes[i].life <= 0) this.muzzleFlashes.splice(i, 1);
    }

    // 2. AI Stealth Wingmen autonomous burst fire
    if (this.build.wingmanCount > 0) {
      this.wingmanFireTimer -= dt;
      if (this.wingmanFireTimer <= 0) {
        this.wingmanFireTimer = 0.26 / overdriveMul;
        const positions = this.getWingmanPositions();
        for (const wp of positions) {
          const jitter = (Math.random() - 0.5) * 0.03;
          this.playerBullets.push({
            x: wp.x,
            y: wp.y - 12,
            vx: Math.sin(jitter) * 860,
            vy: -Math.cos(jitter) * 860,
            damage: this.build.cannonDamage * 0.65,
            pierceLeft: 0,
            crit: false,
            isWingman: true,
            hitIds: new Set(),
          });
        }
      }
    }

    // 3. CIWS Point-Defense Intercept
    if (this.build.ciwsLevel > 0) {
      this.ciwsTimer -= dt;
      if (this.ciwsTimer <= 0) {
        const range = 122 + this.build.ciwsLevel * 28;
        let bestIdx = -1;
        let bestScore = Infinity;
        for (let i = 0; i < this.enemyBullets.length; i++) {
          const eb = this.enemyBullets[i];
          const d = Math.hypot(eb.x - this.px, eb.y - this.py);
          if (d <= range) {
            const weight = eb.kind === 'missile' ? d * 0.45 : d;
            if (weight < bestScore) {
              bestScore = weight;
              bestIdx = i;
            }
          }
        }
        if (bestIdx >= 0) {
          const target = this.enemyBullets[bestIdx];
          this.enemyBullets.splice(bestIdx, 1);
          this.ciwsBursts.push({ x1: this.px, y1: this.py - 6, x2: target.x, y2: target.y, life: 0.08 });
          this.spawnRicochetSparks(target.x, target.y, 0, -1, 5);
          this.particles.push({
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
          this.addScore(35);
          this.ciwsTimer = Math.max(0.11, 0.36 - this.build.ciwsLevel * 0.085);
        }
      }
    }

    // 4. Periodic EMP pulse if unlocked
    if (this.build.empLevel > 0) {
      this.empTimer -= dt;
      if (this.empTimer <= 0) {
        this.empTimer = Math.max(5.5, 11 - this.build.empLevel * 2.5);
        this.triggerEmpShockwave(165 + this.build.empLevel * 45);
      }
    }

    for (let i = this.ciwsBursts.length - 1; i >= 0; i--) {
      this.ciwsBursts[i].life -= dt;
      if (this.ciwsBursts[i].life <= 0) this.ciwsBursts.splice(i, 1);
    }
  }

  private triggerEmpShockwave(radius: number): void {
    let cleared = 0;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      if (Math.hypot(eb.x - this.px, eb.y - this.py) <= radius) {
        this.spawnRicochetSparks(eb.x, eb.y, 0, -1, 3);
        this.enemyBullets.splice(i, 1);
        cleared += 1;
      }
    }
    for (const en of this.enemies) {
      if (Math.hypot(en.x - this.px, en.y - this.py) <= radius + 40) {
        this.damageEnemy(en, 35 * this.build.empLevel, undefined);
      }
    }
    if (cleared > 0) {
      this.pushAwacs('AWACS 天眼', 'info', `EMP 电磁反制触发，震毁 ${cleared} 枚近距弹药。`);
    }
  }

  private getWingmanPositions(): Array<{ x: number; y: number }> {
    const count = this.build.wingmanCount;
    const offsets: Array<[number, number]> = [
      [-54, 22],
      [54, 22],
      [-86, 42],
      [86, 42],
    ];
    const result: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < Math.min(count, offsets.length); i++) {
      const [ox, oy] = offsets[i];
      result.push({
        x: Math.max(20, Math.min(PLAYFIELD_W - 20, this.px + ox)),
        y: Math.max(50, Math.min(this.worldH - 30, this.py + oy + Math.sin(this.durationSec * 4 + i) * 3.5)),
      });
    }
    return result;
  }

  private collectValidTargets(): Array<{ enemyId: number; partId?: string; x: number; y: number }> {
    const out: Array<{ enemyId: number; partId?: string; x: number; y: number }> = [];
    for (const en of this.enemies) {
      if (en.y < -10 || en.y > this.worldH + 10) continue;
      if (en.parts && en.parts.length > 0) {
        for (const part of en.parts) {
          if (part.destroyed) continue;
          const pos = this.getBossPartPos(en, part);
          out.push({ enemyId: en.id, partId: part.id, x: pos.x, y: pos.y });
        }
      } else {
        out.push({ enemyId: en.id, x: en.x, y: en.y });
      }
    }
    return out;
  }

  private updateRadarLocks(dt: number): void {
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
      if (l.progress < 1) {
        l.progress = Math.min(1, l.progress + dt * 5.2);
      }
    }

    const targets = this.collectValidTargets();
    if (targets.length === 0) return;

    const lockRate = this.build.lockSpeed * (this.overdriveTimer > 0 ? 1.5 : 1);
    this.lockScanAccum += dt * lockRate;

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
        this.locks.push({
          enemyId: best.enemyId,
          partId: best.partId,
          progress: 0.45,
          order,
        });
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

  private launchMissilesAt(targets: Array<{ enemyId: number; partId?: string }>): void {
    this.salvoCooldown = this.salvoCooldownMax;
    const count = targets.length;
    audio.playMissileSalvo(count);

    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const fanAngle = -Math.PI / 2 + side * (0.44 + (i % 4) * 0.17);
      const initSpeed = 230 + (i % 3) * 28;
      const sx = this.px + side * (16 + (i % 3) * 5);
      const sy = this.py + 6;
      this.missiles.push({
        x: sx,
        y: sy,
        vx: Math.cos(fanAngle) * initSpeed,
        vy: Math.sin(fanAngle) * initSpeed,
        speed: 605,
        damage: this.build.missileDamage,
        blastRadius: this.build.missileBlastRadius,
        targetEnemyId: targets[i].enemyId,
        targetPartId: targets[i].partId,
        life: 3.4,
        trail: [{ x: sx, y: sy, age: 0 }],
        cluster: this.build.missileCluster,
      });
      // Faint wispy rocket ignition puff at launch rail
      this.particles.push({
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
        if (targetPart) {
          const pos = this.getBossPartPos(targetEn, targetPart);
          tx = pos.x;
          ty = pos.y;
        } else {
          tx = targetEn.x;
          ty = targetEn.y;
        }

        const desired = Math.atan2(ty - m.y, tx - m.x);
        const current = Math.atan2(m.vy, m.vx);
        let diff = desired - current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turnRate = 9.8 * dt;
        const nextAngle = current + Math.max(-turnRate, Math.min(turnRate, diff));
        const nextSpeed = Math.min(m.speed, Math.hypot(m.vx, m.vy) + 660 * dt);
        m.vx = Math.cos(nextAngle) * nextSpeed;
        m.vy = Math.sin(nextAngle) * nextSpeed;
      }

      m.x += m.vx * dt;
      m.y += m.vy * dt;

      // Update continuous tapered smoke ribbon polyline points
      const ang = Math.atan2(m.vy, m.vx);
      const maxTrailAge = 0.58;
      for (const pt of m.trail) {
        pt.age += dt;
        pt.y += 32 * dt;
      }
      m.trail.push({
        x: m.x - Math.cos(ang) * 8.5,
        y: m.y - Math.sin(ang) * 8.5,
        age: 0,
      });
      while (m.trail.length > 0 && (m.trail[0].age > maxTrailAge || m.trail.length > 42)) {
        m.trail.shift();
      }

      let hit = false;
      for (const en of this.enemies) {
        if (en.parts && en.parts.length > 0) {
          for (const part of en.parts) {
            if (part.destroyed) continue;
            const pos = this.getBossPartPos(en, part);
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
        if (m.trail.length > 1) {
          this.lingeringTrails.push({ pts: m.trail, maxAge: maxTrailAge, baseWidth: 6.2 });
        }
        this.missiles.splice(i, 1);
      }
    }

    // Age & fade lingering smoke ribbons after missile impacts
    for (let i = this.lingeringTrails.length - 1; i >= 0; i--) {
      const r = this.lingeringTrails[i];
      for (const pt of r.pts) {
        pt.age += dt;
        pt.y += 32 * dt;
      }
      while (r.pts.length > 0 && r.pts[0].age > r.maxAge) {
        r.pts.shift();
      }
      if (r.pts.length < 2) {
        this.lingeringTrails.splice(i, 1);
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
    this.damageEnemy(primaryEnemy, m.damage, primaryPart);
    this.spawnExplosion(ex, ey, m.blastRadius > 52 ? 'medium' : 'small');

    if (m.blastRadius > 32) {
      for (const en of this.enemies) {
        if (en.id === primaryEnemy.id && !en.parts) continue;
        if (en.parts) {
          for (const p of en.parts) {
            if (p.destroyed || (en.id === primaryEnemy.id && p.id === primaryPart?.id)) continue;
            const pos = this.getBossPartPos(en, p);
            if (Math.hypot(pos.x - ex, pos.y - ey) <= m.blastRadius + p.radius) {
              this.damageEnemy(en, m.damage * 0.55, p);
            }
          }
        } else if (Math.hypot(en.x - ex, en.y - ey) <= m.blastRadius + en.radius) {
          this.damageEnemy(en, m.damage * 0.65, undefined);
        }
      }
    }
  }

  private updateWaveSpawner(dt: number): void {
    if (this.waveSpawnQueue.length > 0) {
      this.waveElapsed += dt;
      while (this.waveSpawnQueue.length > 0 && this.waveSpawnQueue[0].delay <= this.waveElapsed) {
        const item = this.waveSpawnQueue.shift()!;
        this.spawnEnemy(item.kind, item.x);
      }
    }

    if (this.waveSpawnQueue.length === 0 && this.enemies.length === 0) {
      this.waveTransitionDelay += dt;
      if (this.waveTransitionDelay >= 1.1) {
        this.waveTransitionDelay = 0;

        if (!this.endlessMode && this.theaterIndex === THEATERS.length - 1 && this.waveInTheater === 5) {
          this.finishRun(true);
          return;
        }

        this.openAirdropSelection();
      }
    }
  }

  private openAirdropSelection(): void {
    const slotCount = 3 + this.saveRef.hangar.airdropSlots;
    const eligible = AIRDROP_UPGRADES.filter((u) => {
      if (u.maxStacks === 0) return true;
      return (this.upgradeCounts.get(u.id) ?? 0) < u.maxStacks;
    });

    const nonOc = eligible.filter((u) => u.category !== 'overclock');
    const oc = eligible.filter((u) => u.category === 'overclock');

    const shuffle = <T,>(arr: T[]): T[] => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    const chosen: UpgradeDef[] = [];
    const shuffledMain = shuffle(nonOc);
    const shuffledOc = shuffle(oc);

    const wantOc = this.globalWave >= 4 || shuffledMain.length < slotCount ? 1 : 0;
    for (let i = 0; i < Math.min(slotCount - wantOc, shuffledMain.length); i++) {
      chosen.push(shuffledMain[i]);
    }
    let ocIdx = 0;
    while (chosen.length < slotCount && ocIdx < shuffledOc.length) {
      chosen.push(shuffledOc[ocIdx++]);
    }

    this.pendingAirdropChoices = chosen;
    this.mode = 'airdrop';
    this.emitHud(true);
    this.callbacks.onAirdropReady(chosen);
  }

  private getBossPartPos(boss: EnemyEntity, part: BossPartState): { x: number; y: number } {
    if (boss.dualAce) {
      const t = boss.age * 1.45 + part.phaseOffset;
      return {
        x: PLAYFIELD_W / 2 + Math.sin(t) * 168,
        y: 168 + Math.cos(t * 1.35) * 58,
      };
    }
    return {
      x: boss.x + part.offsetX,
      y: boss.y + part.offsetY,
    };
  }

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      en.age += dt;
      if (en.flash > 0) en.flash = Math.max(0, en.flash - dt * 6);

      if (en.kind === 'boss') {
        this.updateBossBehavior(en, dt);
        continue;
      }

      // Damaged enemy aircraft trail continuous diagonal dark engine smoke plumes
      if (en.hp < en.maxHp * 0.55) {
        en.damageSmokeTimer -= dt;
        if (en.damageSmokeTimer <= 0) {
          en.damageSmokeTimer = 0.055;
          this.particles.push({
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

      if (en.kind === 'interceptor') {
        en.x += (en.vx + Math.sin(en.age * 3 + en.patternSeed) * 65) * dt;
        en.y += en.vy * dt;
        en.fireTimer -= dt;
        if (en.fireTimer <= 0 && en.y > 40 && en.y < this.worldH - 180) {
          en.fireTimer = Math.max(1.15, 2.0 - this.globalWave * 0.035);
          this.fireAimedBullet(en.x, en.y + 20, 270, 11, 'tracer');
        }
      } else if (en.kind === 'bomber') {
        en.x += Math.sin(en.age * 1.4 + en.patternSeed) * 48 * dt;
        en.y += (en.y < 180 ? en.vy : en.vy * 0.55) * dt;
        en.fireTimer -= dt;
        if (en.fireTimer <= 0 && en.y > 35 && en.y < this.worldH - 200) {
          en.fireTimer = Math.max(1.5, 2.35 - this.globalWave * 0.03);
          for (const angOff of [-0.26, 0, 0.26]) {
            const ang = Math.PI / 2 + angOff;
            this.enemyBullets.push({
              id: this.nextId++,
              x: en.x,
              y: en.y + 24,
              vx: Math.cos(ang) * 220,
              vy: Math.sin(ang) * 220,
              radius: 4.5,
              damage: 13,
              kind: 'flak',
              life: 6,
              grazed: false,
            });
          }
          if (Math.random() < 0.65) {
            this.spawnEnemyHomingMissile(en.x, en.y + 26, 218, 16);
          }
        }
      } else if (en.kind === 'ace_fox') {
        en.x += Math.sin(en.age * 2.5 + en.patternSeed) * 145 * dt;
        en.y += (en.y < 210 ? en.vy : 26) * dt;
        en.fireTimer -= dt;
        if (en.fireTimer <= 0 && en.y > 45 && en.y < this.worldH - 220) {
          en.fireTimer = 2.6;
          this.spawnTelegraphLaser(en.id, en.x, en.y + 24, this.px, this.py, 14, '#ff5238');
        }
      }

      en.x = Math.max(32, Math.min(PLAYFIELD_W - 32, en.x));
      if (en.y > this.worldH + 90) {
        this.enemies.splice(i, 1);
        this.waveClearedCount += 1;
      }
    }
  }

  private updateBossBehavior(boss: EnemyEntity, dt: number): void {
    if (!boss.dualAce) {
      if (boss.y < 168) {
        boss.y += boss.vy * dt;
      } else {
        boss.x = PLAYFIELD_W / 2 + Math.sin(boss.age * 0.72) * 102;
        boss.y = 168 + Math.sin(boss.age * 1.35) * 16;
      }
    } else {
      boss.y = 165;
      boss.x = PLAYFIELD_W / 2;
    }

    if (!boss.parts) return;

    for (const part of boss.parts) {
      if (part.flash > 0) part.flash = Math.max(0, part.flash - dt * 6);
      const pos = this.getBossPartPos(boss, part);

      if (part.destroyed) {
        if (!boss.dualAce) {
          part.smokeTimer -= dt;
          if (part.smokeTimer <= 0) {
            part.smokeTimer = 0.05;
            this.particles.push({
              x: pos.x + (Math.random() - 0.5) * 12,
              y: pos.y + (Math.random() - 0.5) * 10,
              vx: -18 + (Math.random() - 0.5) * 20,
              vy: 56 + Math.random() * 42,
              size: 8 + Math.random() * 6,
              endSize: 28 + Math.random() * 12,
              life: 0.85,
              maxLife: 0.85,
              color: 'rgba(24, 26, 32, 0.82)',
              kind: 'smoke',
            });
            if (Math.random() < 0.32) {
              this.particles.push({
                x: pos.x + (Math.random() - 0.5) * 8,
                y: pos.y,
                vx: (Math.random() - 0.5) * 55,
                vy: 35 + Math.random() * 40,
                size: 1.8,
                endSize: 0.5,
                life: 0.25,
                maxLife: 0.25,
                color: '#ff9438',
                kind: 'shrapnel',
              });
            }
          }
        }
        continue;
      }

      part.fireTimer -= dt;
      if (part.fireTimer <= 0 && boss.y >= 120) {
        if (part.weaponType === 'spread') {
          part.fireTimer = 1.65;
          const base = Math.atan2(this.py - pos.y, this.px - pos.x);
          for (let k = -2; k <= 2; k++) {
            const ang = base + k * 0.19;
            this.enemyBullets.push({
              id: this.nextId++,
              x: pos.x,
              y: pos.y + 14,
              vx: Math.cos(ang) * 235,
              vy: Math.sin(ang) * 235,
              radius: 4.5,
              damage: 14,
              kind: 'flak',
              life: 6,
              grazed: false,
            });
          }
        } else if (part.weaponType === 'missile') {
          part.fireTimer = 2.4;
          for (const ox of [-14, 14]) {
            this.spawnEnemyHomingMissile(pos.x + ox, pos.y + 16, 225, 17);
          }
        } else if (part.weaponType === 'laser') {
          part.fireTimer = 3.1;
          this.spawnTelegraphLaser(boss.id, pos.x, pos.y + 16, this.px, this.py, 22, '#ff4838');
        } else if (part.weaponType === 'burst') {
          part.fireTimer = 1.95;
          const bullets = 10;
          for (let k = 0; k < bullets; k++) {
            const ang = (k / bullets) * Math.PI * 2 + boss.age;
            this.enemyBullets.push({
              id: this.nextId++,
              x: pos.x,
              y: pos.y,
              vx: Math.cos(ang) * 210,
              vy: Math.sin(ang) * 210,
              radius: 4.4,
              damage: 14,
              kind: 'tracer',
              life: 6,
              grazed: false,
            });
          }
        } else if (part.weaponType === 'ace') {
          part.fireTimer = 2.1;
          this.spawnTelegraphLaser(boss.id, pos.x, pos.y + 18, this.px, this.py, 15, '#ff5c38');
          const base = Math.atan2(this.py - pos.y, this.px - pos.x);
          for (const off of [-0.22, 0.22]) {
            this.enemyBullets.push({
              id: this.nextId++,
              x: pos.x,
              y: pos.y + 14,
              vx: Math.cos(base + off) * 285,
              vy: Math.sin(base + off) * 285,
              radius: 4.2,
              damage: 13,
              kind: 'tracer',
              life: 5,
              grazed: false,
            });
          }
        }
      }
    }
  }

  private fireAimedBullet(
    x: number,
    y: number,
    speed: number,
    damage: number,
    kind: 'tracer' | 'flak',
  ): void {
    const ang = Math.atan2(this.py - y, this.px - x);
    this.enemyBullets.push({
      id: this.nextId++,
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      radius: 4.2,
      damage,
      kind,
      life: 6,
      grazed: false,
    });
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
    // Subtle launch ignition wisp
    this.particles.push({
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
      timer: 0.9,
      duration: 0.9,
      color,
      ownerId,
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
          damageTick: 0,
        });
        audio.playExplosion('small');
        this.warnings.splice(i, 1);
      }
    }

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.life -= dt;
      l.damageTick -= dt;
      if (l.damageTick <= 0 && this.rollTimer <= 0) {
        const dist = this.pointToSegmentDist(this.px, this.py, l.x1, l.y1, l.x2, l.y2);
        const jetHitbox = JET_SPECS[this.jetId].hitboxRadius;
        if (dist <= l.width * 0.45 + jetHitbox) {
          this.damagePlayer(18, this.px, this.py);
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
        this.particles.push({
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
        const r = 68 + this.build.flareBlastLevel * 22;
        this.spawnExplosion(f.x, f.y, 'small');
        for (let b = this.enemyBullets.length - 1; b >= 0; b--) {
          if (Math.hypot(this.enemyBullets[b].x - f.x, this.enemyBullets[b].y - f.y) <= r) {
            this.enemyBullets.splice(b, 1);
          }
        }
        for (const en of this.enemies) {
          if (Math.hypot(en.x - f.x, en.y - f.y) <= r + en.radius) {
            this.damageEnemy(en, 34 * this.build.flareBlastLevel, undefined);
          }
        }
      }

      if (f.life <= 0) this.flares.splice(i, 1);
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.playerBullets.length - 1; i >= 0; i--) {
      const b = this.playerBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -30 || b.x < -30 || b.x > PLAYFIELD_W + 30) {
        this.playerBullets.splice(i, 1);
        continue;
      }

      let consumed = false;
      for (const en of this.enemies) {
        if (b.hitIds.has(en.id)) continue;

        if (en.parts && en.parts.length > 0) {
          for (const part of en.parts) {
            if (part.destroyed) continue;
            const pos = this.getBossPartPos(en, part);
            if (Math.hypot(b.x - pos.x, b.y - pos.y) <= part.radius + 6) {
              this.damageEnemy(en, b.damage, part);
              this.spawnArmorHitFx(b.x, b.y, b.vx, b.vy, b.crit);
              b.hitIds.add(en.id);
              if (b.pierceLeft > 0) b.pierceLeft -= 1;
              else consumed = true;
              break;
            }
          }
        } else if (Math.hypot(b.x - en.x, b.y - en.y) <= en.radius + 6) {
          this.damageEnemy(en, b.damage, undefined);
          this.spawnArmorHitFx(b.x, b.y, b.vx, b.vy, b.crit);
          b.hitIds.add(en.id);
          if (b.pierceLeft > 0) b.pierceLeft -= 1;
          else consumed = true;
        }

        if (consumed) break;
      }

      if (consumed) this.playerBullets.splice(i, 1);
    }

    const jetHitbox = JET_SPECS[this.jetId].hitboxRadius;
    const grazeOuter = jetHitbox + 26 + this.build.grazeRadiusBonus;

    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      eb.life -= dt;

      if (eb.kind === 'missile' && eb.speed) {
        let tx = this.px;
        let ty = this.py;

        if (eb.luredByFlareId) {
          const flare = this.flares.find((f) => f.id === eb.luredByFlareId);
          if (flare) {
            tx = flare.x;
            ty = flare.y;
            if (Math.hypot(eb.x - flare.x, eb.y - flare.y) < 18) {
              this.spawnExplosion(eb.x, eb.y, 'small');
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
        const turn = (eb.luredByFlareId ? 7.5 : 2.3) * dt;
        const nextA = cur + Math.max(-turn, Math.min(turn, diff));
        eb.vx = Math.cos(nextA) * eb.speed;
        eb.vy = Math.sin(nextA) * eb.speed;

        // Continuous tapered smoke ribbon behind enemy homing missiles
        if (!eb.trail) eb.trail = [];
        const enemyTrailMaxAge = 0.48;
        for (const pt of eb.trail) {
          pt.age += dt;
          pt.y += 26 * dt;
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

      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;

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

  private onGraze(gx: number, gy: number): void {
    this.grazeCount += 1;
    this.bumpCombo(1);
    this.addScore(65);
    audio.playGraze();

    const gain = 6.5 + this.build.grazeChargeBonus * 6.5;
    if (this.overdriveTimer <= 0) {
      this.overdriveCharge = Math.min(100, this.overdriveCharge + gain);
      if (this.overdriveCharge >= 100) this.activateOverdrive();
    }
    this.lockScanAccum += 0.55 + this.build.grazeChargeBonus * 0.5;
    if (this.build.grazeShieldRestore > 0) {
      this.shield = Math.min(this.build.maxShield, this.shield + this.build.grazeShieldRestore);
    }

    // Subtle hairline supersonic static spark at graze point (NO floating arcade text!)
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 85 + Math.random() * 110;
      this.particles.push({
        x: gx,
        y: gy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.4,
        endSize: 0.4,
        life: 0.14,
        maxLife: 0.14,
        color: '#d8f4ff',
        kind: 'graze_arc',
      });
    }
  }

  private activateOverdrive(): void {
    this.overdriveTimer = 6.5;
    this.overdriveCharge = 100;
    this.salvoCooldown = 0;
    audio.playUpgradeConfirm();
    this.pushAwacs('AWACS 天眼', 'ace', '擦弹电容满载！【战术超载】激活，火控与多锁雷达全面增压！');
  }

  /**
   * Realistic hit response: local hull ricochet sparks + shield refraction shimmer + brief airframe shudder
   * (ZERO 8-bit NES whole-plane invisibility blinking!)
   */
  private damagePlayer(amount: number, hitX: number, hitY: number): void {
    if (this.hitInvuln > 0 || this.rollTimer > 0) return;
    this.timeSinceHit = 0;
    this.hitInvuln = 0.42;
    this.hitJitter = 1;

    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, amount);
      this.shield -= absorbed;
      const overflow = amount - absorbed;
      this.shieldFlash = 1;
      this.spawnRicochetSparks(hitX, hitY, 0, -1, 6);
      audio.playHit(overflow <= 0);
      this.triggerShake(4, 0.16);

      if (this.shield <= 0 && this.build.empLevel > 0) {
        this.triggerEmpShockwave(230);
      }
      if (overflow > 0) {
        this.hull = Math.max(0, this.hull - overflow);
        this.hullFlash = 1;
      }
    } else {
      this.hull = Math.max(0, this.hull - amount);
      this.hullFlash = 1;
      this.spawnRicochetSparks(hitX, hitY, 0, -1, 10);
      this.particles.push({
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
      this.triggerShake(8, 0.25);
      this.combo = Math.floor(this.combo * 0.5);
    }

    if (this.hull <= 0) {
      this.spawnExplosion(this.px, this.py, 'boss');
      this.finishRun(false);
    }
    this.emitHud(true);
  }

  private damageEnemy(en: EnemyEntity, damage: number, part: BossPartState | undefined): void {
    if (en.parts && part) {
      if (part.destroyed) return;
      part.hp -= damage;
      part.flash = 1;
      en.flash = 0.35;

      if (part.hp <= 0) {
        part.hp = 0;
        part.destroyed = true;
        const pos = this.getBossPartPos(en, part);
        this.spawnExplosion(pos.x, pos.y, 'boss');
        this.hitstopTimer = 0.045;
        this.triggerShake(11, 0.36);
        this.bumpCombo(5);
        this.addScore(1200);
        this.pushAwacs('AWACS 天眼', 'ace', `漂亮！敌舰【${part.name}】已炸毁，该侧火力永久失效！`);

        const remainingCores = en.parts.filter((p) => p.isCore && !p.destroyed);
        const remainingAny = en.parts.filter((p) => !p.destroyed);
        if (remainingCores.length === 0 || remainingAny.length === 0) {
          this.killEnemy(en);
        }
      }
      en.hp = en.parts.reduce((acc, p) => acc + Math.max(0, p.hp), 0);
      return;
    }

    en.hp -= damage;
    en.flash = 1;
    if (en.hp <= 0) {
      this.killEnemy(en);
    }
  }

  private killEnemy(en: EnemyEntity): void {
    const idx = this.enemies.findIndex((e) => e.id === en.id);
    if (idx < 0) return;
    this.enemies.splice(idx, 1);

    this.kills += 1;
    this.waveClearedCount += 1;
    this.meritRun += en.meritValue;
    this.bumpCombo(en.kind === 'boss' ? 12 : 1);
    this.addScore(en.scoreValue);

    if (this.overdriveTimer <= 0) {
      this.overdriveCharge = Math.min(100, this.overdriveCharge + (en.kind === 'boss' ? 40 : 4.5));
      if (this.overdriveCharge >= 100) this.activateOverdrive();
    }

    if (en.kind === 'boss') {
      this.spawnExplosion(en.x, en.y, 'boss');
      this.hitstopTimer = 0.06;
      this.triggerShake(15, 0.55);
      this.enemyBullets = [];
      this.warnings = [];
      this.lasers = [];
      this.pushAwacs('AWACS 天眼', 'ace', `确认击坠敌军核心目标！战区制空权已夺取，准备接收战术空投！`);
    } else {
      this.spawnExplosion(en.x, en.y, en.kind === 'interceptor' ? 'small' : 'medium');
      if (en.kind === 'ace_fox') {
        this.hitstopTimer = 0.025;
        this.triggerShake(5, 0.16);
      }
    }

    if (this.combo > 0 && this.combo % 25 === 0) {
      this.pushAwacs('AWACS 天眼', 'ace', `王牌连击达成 ${this.combo} HIT！空域压制力惊人！`);
    }
  }

  private bumpCombo(amount: number): void {
    this.combo += amount;
    this.comboTimer = 4.2;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
  }

  private addScore(base: number): void {
    const mult = 1 + Math.min(4, this.combo * 0.035);
    this.score += Math.round(base * mult);
  }

  private triggerShake(mag: number, duration: number): void {
    if (mag >= this.shakeMag || this.shakeTimer <= 0) {
      this.shakeMag = mag;
      this.shakeTimer = duration;
    }
  }

  /**
   * Directional hot metallic ricochet sparks + fine grey-black impact puff when rounds strike armor.
   */
  private spawnArmorHitFx(x: number, y: number, bvx: number, bvy: number, crit: boolean): void {
    const inAng = Math.atan2(-bvy, -bvx); // reflect back toward incoming direction
    const sparkCount = crit ? 6 : 4;
    for (let i = 0; i < sparkCount; i++) {
      const a = inAng + (Math.random() - 0.5) * 1.45;
      const sp = 110 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: crit ? 1.7 : 1.3,
        endSize: 0.4,
        life: 0.14 + Math.random() * 0.12,
        maxLife: 0.26,
        color: i % 2 === 0 ? '#fff6d4' : '#ffaa44',
        kind: 'shrapnel',
      });
    }
    if (Math.random() < 0.55) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 22,
        vy: 28 + Math.random() * 20,
        size: 3.2,
        endSize: 10,
        life: 0.28,
        maxLife: 0.28,
        color: 'rgba(42, 46, 54, 0.55)',
        kind: 'smoke',
      });
    }
  }

  private spawnRicochetSparks(x: number, y: number, nx: number, ny: number, count: number): void {
    const base = Math.atan2(ny, nx);
    for (let i = 0; i < count; i++) {
      const a = base + (Math.random() - 0.5) * 2.4;
      const sp = 95 + Math.random() * 185;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.5,
        endSize: 0.4,
        life: 0.18 + Math.random() * 0.14,
        maxLife: 0.32,
        color: i % 2 === 0 ? '#fff4d2' : '#ff9838',
        kind: 'shrapnel',
      });
    }
  }

  /**
   * Asymmetric Multi-Cluster Volumetric Air-Combat Explosion (ZERO bullseye rings or circular targets!):
   * - 5~9 offset asymmetric rolling fireballs (white-hot off-center core -> fiery orange -> charred crimson)
   * - 9~16 charcoal/dark-grey thick smoke billows swept backward by high-altitude slipstream wind
   * - 4~6 tumbling burning metallic aircraft wreckage fragments trailing thin black smoke
   * - Fast directional incandescent metal sparks
   */
  private spawnExplosion(x: number, y: number, scale: 'small' | 'medium' | 'boss'): void {
    audio.playExplosion(scale);
    const mult = scale === 'boss' ? 2.0 : scale === 'medium' ? 1.25 : 0.85;

    // 1. Brief asymmetric ignition flash
    this.particles.push({
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 6,
      vx: 0,
      vy: 20,
      size: 12 * mult,
      endSize: 32 * mult,
      life: 0.09,
      maxLife: 0.09,
      color: '#fff6de',
      kind: 'flash',
    });

    // 2. 9~16 wind-swept charcoal & dark-grey smoke billows
    const smokeCount = scale === 'boss' ? 16 : scale === 'medium' ? 12 : 8;
    for (let i = 0; i < smokeCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = (4 + Math.random() * 18) * mult;
      const sp = (16 + Math.random() * 62) * mult;
      const shade = 22 + Math.floor(Math.random() * 30);
      this.particles.push({
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        vx: Math.cos(a) * sp - 12,
        vy: Math.sin(a) * sp + 62 + Math.random() * 48, // high-altitude slipstream sweep!
        size: (8 + Math.random() * 8) * mult,
        endSize: (26 + Math.random() * 16) * mult,
        life: 0.65 + Math.random() * 0.48,
        maxLife: 1.13,
        color: `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.78)`,
        kind: 'smoke',
      });
    }

    // 3. 5~9 offset asymmetric rolling fireballs (never a symmetric centered disk!)
    const fireCount = scale === 'boss' ? 10 : scale === 'medium' ? 7 : 5;
    for (let i = 0; i < fireCount; i++) {
      const a = (i / fireCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.8;
      const dist = (5 + Math.random() * 15) * mult;
      const sp = (18 + Math.random() * 54) * mult;
      this.particles.push({
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        vx: Math.cos(a) * sp * 0.9,
        vy: Math.sin(a) * sp * 0.9 + 28,
        size: (6 + Math.random() * 7.5) * mult,
        endSize: (14 + Math.random() * 10) * mult,
        life: 0.24 + Math.random() * 0.22,
        maxLife: 0.46,
        color: i % 2 === 0 ? '#ff8b2b' : '#d63b14',
        kind: 'fireball',
        hotBiasX: (Math.random() - 0.5) * 0.45,
        hotBiasY: (Math.random() - 0.5) * 0.45,
      });
    }

    // 4. 4~6 tumbling burning aircraft wreckage shards trailing thin black smoke!
    const debrisCount = scale === 'boss' ? 7 : scale === 'medium' ? 5 : 4;
    for (let i = 0; i < debrisCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (75 + Math.random() * 165) * Math.sqrt(mult);
      this.debris.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp + 48,
        angle: Math.random() * Math.PI * 2,
        vAngle: (Math.random() - 0.5) * 14,
        size: (3.8 + Math.random() * 4.2) * Math.min(1.4, mult),
        life: 0.65 + Math.random() * 0.45,
        maxLife: 1.1,
        smokeAccum: 0,
        burning: i < Math.ceil(debrisCount * 0.65),
      });
    }

    // 5. Incandescent shrapnel sparks
    const sparkCount = scale === 'boss' ? 24 : scale === 'medium' ? 14 : 9;
    for (let i = 0; i < sparkCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (115 + Math.random() * 235) * Math.sqrt(mult);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.5 + Math.random() * 1.1,
        endSize: 0.4,
        life: 0.24 + Math.random() * 0.24,
        maxLife: 0.48,
        color: i % 3 === 0 ? '#fff4cc' : '#ff9438',
        kind: 'shrapnel',
      });
    }
  }

  private updateDebris(dt: number): void {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx *= 0.97;
      d.vy += 40 * dt;
      d.angle += d.vAngle * dt;

      d.smokeAccum += dt;
      while (d.smokeAccum >= 0.032) {
        d.smokeAccum -= 0.032;
        this.particles.push({
          x: d.x,
          y: d.y,
          vx: (Math.random() - 0.5) * 10,
          vy: 18,
          size: 2.5,
          endSize: 8,
          life: 0.36,
          maxLife: 0.36,
          color: 'rgba(30, 34, 40, 0.65)',
          kind: 'smoke',
        });
      }

      if (d.life <= 0) this.debris.splice(i, 1);
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'shrapnel') {
        p.vx *= 0.93;
        p.vy *= 0.93;
      } else if (p.kind === 'fireball' || p.kind === 'smoke') {
        p.vx *= 0.95;
        p.vy *= 0.97;
      }
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  private pushAwacs(sender: string, level: AwacsMessage['level'], text: string): void {
    const mins = Math.floor(this.durationSec / 60);
    const secs = Math.floor(this.durationSec % 60);
    const timeText = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    this.awacsFeed.unshift({
      id: this.awacsSeq++,
      timeText,
      sender,
      level,
      text,
    });
    if (this.awacsFeed.length > 14) this.awacsFeed.pop();
    if (this.mode === 'playing') audio.playAwacsBeep();
  }

  private computeGrade(cleared: boolean): FlightLogEntry['grade'] {
    if (cleared && this.score >= 45000) return 'S+';
    if (cleared || this.score >= 28000) return 'S';
    if (this.score >= 14000) return 'A';
    if (this.score >= 6000) return 'B';
    return 'C';
  }

  private finishRun(clearedCampaign: boolean): void {
    const theater = THEATERS[this.theaterIndex];
    const jet = JET_SPECS[this.jetId];
    const bonusMerit = clearedCampaign ? 110 : Math.floor(this.score / 850);
    const totalMerit = this.meritRun + bonusMerit;

    const log: FlightLogEntry = {
      id: `${Date.now()}-${Math.floor(Math.random() * 9999)}`,
      dateIso: new Date().toISOString(),
      jetId: this.jetId,
      jetName: `${jet.code} ${jet.name}`,
      score: this.score,
      wave: this.globalWave,
      theaterIndex: this.theaterIndex,
      theaterName: theater.name,
      kills: this.kills,
      maxCombo: this.maxCombo,
      grazeCount: this.grazeCount,
      durationSec: Math.round(this.durationSec),
      clearedCampaign,
      endlessMode: this.endlessMode,
      grade: this.computeGrade(clearedCampaign),
      meritEarned: totalMerit,
      upgrades: this.equippedUpgrades.map((u) => ({ ...u })),
    };

    if (clearedCampaign) {
      this.mode = 'campaign_clear';
      this.emitHud(true);
      this.callbacks.onCampaignCleared(log);
    } else {
      this.mode = 'gameover';
      this.emitHud(true);
      this.callbacks.onGameOver(log);
    }
  }

  private emitHud(force: boolean): void {
    if (!force && this.mode === 'title') return;
    const theater = THEATERS[this.theaterIndex];
    const boss = this.enemies.find((e) => e.kind === 'boss');
    const readyLocks = this.locks.filter((l) => l.progress >= 1).length;

    const snapshot: HudSnapshot = {
      mode: this.mode,
      jetId: this.jetId,
      hull: Math.ceil(this.hull),
      maxHull: Math.ceil(this.build.maxHull),
      shield: Math.ceil(this.shield),
      maxShield: Math.ceil(this.build.maxShield),
      shieldRecharging:
        this.timeSinceHit >= this.build.shieldRegenDelay && this.shield < this.build.maxShield,
      score: this.score,
      meritRun: this.meritRun,
      combo: this.combo,
      maxCombo: this.maxCombo,
      grazeCount: this.grazeCount,
      kills: this.kills,
      overdriveCharge: Math.round(this.overdriveCharge),
      overdriveActive: this.overdriveTimer > 0,
      locksCount: readyLocks,
      maxLocks: this.build.maxLocks,
      salvoCooldown: this.salvoCooldown,
      salvoCooldownMax: this.salvoCooldownMax,
      flareCooldown: this.flareCooldown,
      flareCooldownMax: this.build.flareCooldown,
      ciwsLevel: this.build.ciwsLevel,
      wingmanCount: this.build.wingmanCount,
      autoSalvo: this.autoSalvo,
      theaterIndex: this.theaterIndex,
      theaterName: theater.name,
      theaterCode: theater.code,
      waveInTheater: this.waveInTheater,
      globalWave: this.globalWave,
      endlessMode: this.endlessMode,
      waveProgress: Math.min(1, this.waveClearedCount / Math.max(1, this.waveTotalEnemies)),
      bossActive: !!boss,
      bossName: theater.boss.name,
      bossCodename: theater.boss.codename,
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
      awacsFeed: this.awacsFeed,
      durationSec: this.durationSec,
      fps: Math.round(this.fpsSmooth),
    };

    this.callbacks.onHudUpdate(snapshot);
  }

  private render(): void {
    const ctx = this.ctx;
    const theater = THEATERS[this.theaterIndex];

    ctx.save();
    if (this.shakeTimer > 0) {
      const sx = (Math.random() - 0.5) * 2 * this.shakeMag;
      const sy = (Math.random() - 0.5) * 2 * this.shakeMag;
      ctx.translate(sx, sy);
    }

    // Layer 1: Cosine-feathered seamless satellite theater terrain (full-bleed in landscape too!)
    const fullW = PLAYFIELD_W + this.offsetX * 2;
    ctx.save();
    ctx.translate(-this.offsetX, 0);
    assetManager.drawTheaterBackground(ctx, theater.id, fullW, this.worldH, this.scrollY);
    ctx.restore();

    if (this.offsetX > 12) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 232, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.setLineDash([8, 10]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, this.worldH);
      ctx.moveTo(PLAYFIELD_W, 0);
      ctx.lineTo(PLAYFIELD_W, this.worldH);
      ctx.stroke();
      ctx.restore();
    }

    // Layer 2: Volumetric pre-baked cumulus cloud sprites (ZERO geometric ovals!)
    this.renderCloudLayer(ctx, 'mid');

    if (this.mode !== 'title') {
      this.renderContrails(ctx);
      this.renderWarningsAndLasers(ctx);
      this.renderSmokeAndExplosions(ctx, 'under');
      this.renderEnemies(ctx);
      this.renderDebris(ctx);
      this.renderMissiles(ctx);
      this.renderFlares(ctx);
      this.renderPlayerBullets(ctx);
      this.renderWingmen(ctx);
      this.renderPlayer(ctx);
      this.renderMilitaryHudArc(ctx);
      this.renderCiwsBursts(ctx);
      this.renderEnemyBullets(ctx);
      this.renderSmokeAndExplosions(ctx, 'over');
      this.renderRadarLocks(ctx);
    } else {
      const idleX = PLAYFIELD_W / 2 + Math.sin(performance.now() * 0.0011) * 65;
      const idleY = this.worldH * 0.64 + Math.cos(performance.now() * 0.0015) * 16;
      const idleBank = Math.cos(performance.now() * 0.0011) * 0.3;
      assetManager.drawJet(ctx, this.jetId, idleX, idleY, 76, idleBank, 0, 0.8, true);
    }

    // Layer 3: High-altitude wispy cirrus mist passing rapidly in foreground
    this.renderCloudLayer(ctx, 'fore');

    // Edge vignette ONLY on hull hit
    if (this.hullFlash > 0) {
      const grad = ctx.createRadialGradient(
        PLAYFIELD_W / 2,
        this.worldH / 2,
        PLAYFIELD_W * 0.25,
        PLAYFIELD_W / 2,
        this.worldH / 2,
        this.worldH * 0.65,
      );
      grad.addColorStop(0, 'rgba(210, 32, 32, 0)');
      grad.addColorStop(1, `rgba(215, 36, 42, ${this.hullFlash * 0.42})`);
      ctx.fillStyle = grad;
      ctx.fillRect(-this.offsetX, 0, fullW, this.worldH);
    }

    ctx.restore();
  }

  private renderCloudLayer(ctx: CanvasRenderingContext2D, layer: 'mid' | 'fore'): void {
    for (const c of this.clouds) {
      if (c.layer !== layer) continue;
      const sprite = assetManager.getCloudSprite(c.spriteIndex, layer);
      if (!sprite) continue;
      const dw = sprite.width * c.scale;
      const dh = sprite.height * c.scale;
      ctx.save();
      ctx.globalAlpha = c.alpha;
      ctx.translate(c.x, c.y);
      if (c.flipX) ctx.scale(-1, 1);
      ctx.drawImage(sprite, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }
  }

  private renderMilitaryHudArc(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(this.px, this.py);

    const arcR = 54;
    ctx.strokeStyle = 'rgba(82, 230, 150, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, arcR, -Math.PI * 0.68, -Math.PI * 0.32);
    ctx.stroke();

    for (let i = -2; i <= 2; i++) {
      const a = -Math.PI / 2 + i * 0.14;
      const tickLen = i === 0 ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * arcR, Math.sin(a) * arcR);
      ctx.lineTo(Math.cos(a) * (arcR + tickLen), Math.sin(a) * (arcR + tickLen));
      ctx.stroke();
    }

    const sweepA = -Math.PI / 2 + Math.sin(this.radarSweepPhase) * 0.28;
    ctx.strokeStyle = 'rgba(82, 230, 150, 0.42)';
    ctx.beginPath();
    ctx.moveTo(Math.cos(sweepA) * (arcR - 2), Math.sin(sweepA) * (arcR - 2));
    ctx.lineTo(Math.cos(sweepA) * (arcR + 6), Math.sin(sweepA) * (arcR + 6));
    ctx.stroke();

    // Momentary shield refraction shimmer ONLY on shield hit (never constant!)
    if (this.shieldFlash > 0.05) {
      ctx.strokeStyle = `rgba(196, 236, 255, ${this.shieldFlash * 0.52})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 34, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderContrails(ctx: CanvasRenderingContext2D): void {
    for (const trail of [this.contrailLeft, this.contrailRight]) {
      if (trail.length < 2) continue;
      for (let i = 1; i < trail.length; i++) {
        const prev = trail[i - 1];
        const cur = trail[i];
        ctx.strokeStyle = `rgba(232, 240, 248, ${Math.max(0, cur.alpha * 0.5)})`;
        ctx.lineWidth = 1.0 + (i / trail.length) * 0.7;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(cur.x, cur.y);
        ctx.stroke();
      }
    }
  }

  private renderPlayer(ctx: CanvasRenderingContext2D): void {
    const rollProgress = this.rollTimer > 0 ? 1 - this.rollTimer / this.rollDuration : 0;
    const jitterBank = this.hitJitter > 0 ? Math.sin(performance.now() * 0.09) * 0.22 * this.hitJitter : 0;

    assetManager.drawJet(
      ctx,
      this.jetId,
      this.px,
      this.py,
      68,
      this.bankAngle + jitterBank,
      rollProgress,
      this.overdriveTimer > 0 ? 1.35 : 0.85,
      true,
    );

    // Directional conical muzzle flame bursts from alternating 30mm gunports
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const mf of this.muzzleFlashes) {
      const a = mf.life / mf.maxLife;
      const g = ctx.createLinearGradient(mf.x, mf.y, mf.x, mf.y - mf.length);
      g.addColorStop(0, `rgba(255, 252, 234, ${a})`);
      g.addColorStop(0.45, `rgba(255, 192, 86, ${a * 0.78})`);
      g.addColorStop(1, 'rgba(255, 118, 28, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(mf.x - 2.4, mf.y);
      ctx.lineTo(mf.x + 2.4, mf.y);
      ctx.lineTo(mf.x, mf.y - mf.length);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private renderWingmen(ctx: CanvasRenderingContext2D): void {
    const positions = this.getWingmanPositions();
    for (const wp of positions) {
      assetManager.drawJet(ctx, 'b21', wp.x, wp.y, 32, this.bankAngle * 0.6, 0, 0.6, true);
    }
  }

  private renderEnemies(ctx: CanvasRenderingContext2D): void {
    for (const en of this.enemies) {
      if (en.kind === 'boss' && en.dualAce && en.parts) {
        for (const part of en.parts) {
          if (part.destroyed) continue;
          const pos = this.getBossPartPos(en, part);
          assetManager.drawEnemy(ctx, 'ace_fox', pos.x, pos.y, 96, 108, 0, part.flash);
          this.renderMiniHealthBar(ctx, pos.x, pos.y - 56, 72, part.hp / part.maxHp, '#ff5238', part.name);
        }
        continue;
      }

      assetManager.drawEnemy(ctx, en.spriteKey, en.x, en.y, en.width, en.height, 0, en.flash);

      if (en.kind === 'boss' && en.parts) {
        for (const part of en.parts) {
          const pos = this.getBossPartPos(en, part);
          if (part.destroyed) {
            ctx.fillStyle = 'rgba(18, 20, 24, 0.82)';
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 11, 0, Math.PI * 2);
            ctx.fill();
          } else {
            const r = 16;
            const c = 5;
            ctx.strokeStyle = part.isCore ? 'rgba(255, 82, 56, 0.72)' : 'rgba(255, 184, 76, 0.65)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(pos.x - r, pos.y - r + c); ctx.lineTo(pos.x - r, pos.y - r); ctx.lineTo(pos.x - r + c, pos.y - r);
            ctx.moveTo(pos.x + r - c, pos.y - r); ctx.lineTo(pos.x + r, pos.y - r); ctx.lineTo(pos.x + r, pos.y - r + c);
            ctx.moveTo(pos.x - r, pos.y + r - c); ctx.lineTo(pos.x - r, pos.y + r); ctx.lineTo(pos.x - r + c, pos.y + r);
            ctx.moveTo(pos.x + r - c, pos.y + r); ctx.lineTo(pos.x + r, pos.y + r); ctx.lineTo(pos.x + r, pos.y + r - c);
            ctx.stroke();

            this.renderMiniHealthBar(
              ctx,
              pos.x,
              pos.y + part.radius * 0.78,
              54,
              part.hp / part.maxHp,
              part.isCore ? '#ff5238' : '#e8a445',
            );
          }
        }
      } else if (en.hp < en.maxHp) {
        this.renderMiniHealthBar(ctx, en.x, en.y - en.height * 0.54, 38, en.hp / en.maxHp, '#e87838');
      }
    }
  }

  private renderMiniHealthBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    ratio: number,
    color: string,
    label?: string,
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 16, 0.82)';
    ctx.fillRect(x - w / 2, y, w, 3.5);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, ratio)), 3.5);
    if (label) {
      ctx.fillStyle = '#f2dec0';
      ctx.font = 'bold 10px "Segoe UI", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, y - 4);
    }
    ctx.restore();
  }

  /**
   * Razor-thin high-velocity 30mm rotary cannon tracer needles (lineWidth 1.2~1.6px).
   */
  private renderPlayerBullets(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const b of this.playerBullets) {
      const tailLen = b.pierceLeft > 0 ? 0.036 : 0.028;
      const x0 = b.x;
      const y0 = b.y;
      const x1 = b.x - b.vx * tailLen;
      const y1 = b.y - b.vy * tailLen;

      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      if (b.crit) {
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.24, '#ffe8a3');
        grad.addColorStop(0.7, 'rgba(255, 146, 42, 0.55)');
        grad.addColorStop(1, 'rgba(255, 110, 20, 0)');
      } else if (b.pierceLeft > 0) {
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.28, '#fff2cf');
        grad.addColorStop(0.72, 'rgba(232, 182, 98, 0.45)');
        grad.addColorStop(1, 'rgba(200, 130, 48, 0)');
      } else {
        grad.addColorStop(0, '#fffef2');
        grad.addColorStop(0.25, '#ffd078');
        grad.addColorStop(0.72, 'rgba(228, 128, 36, 0.42)');
        grad.addColorStop(1, 'rgba(195, 88, 18, 0)');
      }

      ctx.strokeStyle = grad;
      ctx.lineWidth = b.crit ? 1.65 : b.isWingman ? 1.15 : 1.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      // Tiny white-hot ballistic tip glint
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x0, y0, b.crit ? 1.25 : 0.95, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Renders a smooth, continuous, tapered translucent smoke ribbon polyline (zero dotted puff gaps!).
   */
  private renderSmokeRibbon(
    ctx: CanvasRenderingContext2D,
    pts: SmokeTrailPoint[],
    maxAge: number,
    baseWidth: number,
    tint: 'player' | 'enemy',
  ): void {
    if (pts.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const outerRgb = tint === 'player' ? '220, 228, 236' : '198, 204, 212';
    const coreRgb = tint === 'player' ? '244, 248, 252' : '226, 230, 236';

    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const lifeRatio = Math.max(0, 1 - p1.age / maxAge); // 1 at nozzle -> 0 at dissipated end
      if (lifeRatio <= 0.02) continue;
      const expand = 1 - lifeRatio; // expands gently as smoke drifts behind missile

      // Outer diffuse plume ribbon
      ctx.strokeStyle = `rgba(${outerRgb}, ${(lifeRatio * lifeRatio * 0.34).toFixed(3)})`;
      ctx.lineWidth = baseWidth * (0.45 + expand * 1.45);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      // Inner denser core smoke ribbon
      ctx.strokeStyle = `rgba(${coreRgb}, ${(lifeRatio * lifeRatio * 0.48).toFixed(3)})`;
      ctx.lineWidth = baseWidth * (0.28 + expand * 0.62);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Detailed AIM-120 / PL-15 air-to-air homing missile silhouette + continuous tapered smoke ribbons.
   */
  private renderMissiles(ctx: CanvasRenderingContext2D): void {
    // Draw lingering fading ribbons first
    for (const r of this.lingeringTrails) {
      this.renderSmokeRibbon(ctx, r.pts, r.maxAge, r.baseWidth, 'player');
    }

    for (const m of this.missiles) {
      this.renderSmokeRibbon(ctx, m.trail, 0.58, 6.2, 'player');

      const ang = Math.atan2(m.vy, m.vx);
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(ang);

      // Rear stabilizing tail fins
      ctx.fillStyle = '#48525e';
      ctx.beginPath();
      ctx.moveTo(-7.5, -1.2);
      ctx.lineTo(-9.5, -4.2);
      ctx.lineTo(-5.5, -4.2);
      ctx.lineTo(-4.5, -1.2);
      ctx.moveTo(-7.5, 1.2);
      ctx.lineTo(-9.5, 4.2);
      ctx.lineTo(-5.5, 4.2);
      ctx.lineTo(-4.5, 1.2);
      ctx.fill();

      // Mid-body guidance strakes
      ctx.fillStyle = '#6c7785';
      ctx.beginPath();
      ctx.moveTo(-1, -1.3);
      ctx.lineTo(-2.5, -3.4);
      ctx.lineTo(1.2, -1.3);
      ctx.moveTo(-1, 1.3);
      ctx.lineTo(-2.5, 3.4);
      ctx.lineTo(1.2, 1.3);
      ctx.fill();

      // Slender matte silver-grey missile body
      ctx.fillStyle = '#d4dce4';
      ctx.fillRect(-7.8, -1.4, 13.8, 2.8);
      // Subtle top highlight & dark warhead band
      ctx.fillStyle = '#8e99a6';
      ctx.fillRect(-7.8, 0.2, 13.8, 1.2);
      ctx.fillStyle = '#b8422e';
      ctx.fillRect(2.4, -1.4, 1.6, 2.8);

      // Pointed conical seeker radome
      ctx.fillStyle = '#eef4fa';
      ctx.beginPath();
      ctx.moveTo(6.0, -1.4);
      ctx.lineTo(10.5, 0);
      ctx.lineTo(6.0, 1.4);
      ctx.closePath();
      ctx.fill();

      // Solid rocket motor exhaust jet
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fg = ctx.createLinearGradient(-7.8, 0, -15.5, 0);
      fg.addColorStop(0, '#fffce6');
      fg.addColorStop(0.45, '#ff9c38');
      fg.addColorStop(1, 'rgba(255, 90, 20, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-7.8, -1.6);
      ctx.lineTo(-15.5, 0);
      ctx.lineTo(-7.8, 1.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }
  }

  private renderFlares(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flares) {
      const a = Math.max(0, f.life / f.maxLife);
      const grad = ctx.createRadialGradient(f.x, f.y, 0.4, f.x, f.y, 12);
      grad.addColorStop(0, `rgba(255, 255, 250, ${a})`);
      grad.addColorStop(0.32, `rgba(255, 224, 152, ${a * 0.92})`);
      grad.addColorStop(0.68, `rgba(255, 142, 46, ${a * 0.42})`);
      grad.addColorStop(1, 'rgba(255, 90, 20, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 252, 235, ${a * 0.78})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(f.x - 5, f.y);
      ctx.lineTo(f.x + 5, f.y);
      ctx.moveTo(f.x, f.y - 5);
      ctx.lineTo(f.x, f.y + 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Realistic military enemy ordnance (ZERO fat pills / ZERO neon dots!):
   * - tracer: razor-sharp needle dart (dark edge 3.0 + bright orange-red/white-hot core 1.8, length 13)
   * - flak: dark metallic heavy conical shell + glowing orange-red tracer tail
   * - missile: slender gunmetal fuselage + pointed cone + tail fins + blazing rocket exhaust
   */
  private renderEnemyBullets(ctx: CanvasRenderingContext2D): void {
    for (const eb of this.enemyBullets) {
      if (eb.kind === 'missile' && eb.trail && eb.trail.length > 1) {
        this.renderSmokeRibbon(ctx, eb.trail, 0.48, 4.8, 'enemy');
      }
      const ang = Math.atan2(eb.vy, eb.vx);
      ctx.save();
      ctx.translate(eb.x, eb.y);
      ctx.rotate(ang);

      if (eb.kind === 'missile') {
        // Tail fins
        ctx.fillStyle = '#2d343e';
        ctx.fillRect(-9, -3.6, 3.2, 7.2);
        // Gunmetal missile body
        ctx.fillStyle = '#4f5a66';
        ctx.fillRect(-8, -1.6, 13.5, 3.2);
        ctx.fillStyle = '#d9442e';
        ctx.fillRect(2.2, -1.6, 2, 3.2);
        // Pointed seeker cone
        ctx.fillStyle = '#b4bfc9';
        ctx.beginPath();
        ctx.moveTo(5.5, -1.6);
        ctx.lineTo(10.2, 0);
        ctx.lineTo(5.5, 1.6);
        ctx.closePath();
        ctx.fill();
        // Rocket flame
        ctx.fillStyle = '#ffaa3d';
        ctx.beginPath();
        ctx.moveTo(-8, -1.6);
        ctx.lineTo(-14.5, 0);
        ctx.lineTo(-8, 1.6);
        ctx.closePath();
        ctx.fill();
      } else if (eb.kind === 'flak') {
        // Heavy AA/bomber metal shell + fiery tracer tail
        const tg = ctx.createLinearGradient(0, 0, -14, 0);
        tg.addColorStop(0, 'rgba(255, 132, 42, 0.92)');
        tg.addColorStop(1, 'rgba(210, 52, 16, 0)');
        ctx.strokeStyle = tg;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2, 0);
        ctx.lineTo(-13.5, 0);
        ctx.stroke();

        // Dark iron shell body with bright orange-white nose tip
        ctx.fillStyle = '#242930';
        ctx.strokeStyle = '#ff9642';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(6.5, 0);
        ctx.lineTo(-2.8, -2.2);
        ctx.lineTo(-3.8, 0);
        ctx.lineTo(-2.8, 2.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fff5d6';
        ctx.beginPath();
        ctx.arc(4.2, 0, 1.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Sharp high-contrast fighter cannon tracer dart (13px tapered arrow needle)
        ctx.strokeStyle = 'rgba(18, 8, 5, 0.65)';
        ctx.lineWidth = 3.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(4.5, 0);
        ctx.stroke();

        const g = ctx.createLinearGradient(5, 0, -10, 0);
        g.addColorStop(0, '#fffdf0');
        g.addColorStop(0.28, '#ff7a2e');
        g.addColorStop(0.75, 'rgba(232, 54, 24, 0.65)');
        g.addColorStop(1, 'rgba(200, 32, 14, 0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(-9.5, 0);
        ctx.lineTo(4.8, 0);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(4.2, 0, 1.05, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderDebris(ctx: CanvasRenderingContext2D): void {
    for (const d of this.debris) {
      const a = Math.max(0, d.life / d.maxLife);
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      ctx.globalAlpha = a;

      // Irregular torn metal wing/fuselage shard
      ctx.fillStyle = '#2d333c';
      ctx.strokeStyle = d.burning ? '#ff8b38' : '#7a8796';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-d.size, -d.size * 0.4);
      ctx.lineTo(d.size * 0.9, -d.size * 0.65);
      ctx.lineTo(d.size * 0.5, d.size * 0.6);
      ctx.lineTo(-d.size * 0.7, d.size * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (d.burning) {
        ctx.fillStyle = '#ffd278';
        ctx.beginPath();
        ctx.arc(0, 0, d.size * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderWarningsAndLasers(ctx: CanvasRenderingContext2D): void {
    for (const w of this.warnings) {
      const ratio = 1 - w.timer / w.duration;
      const pulse = 0.55 + Math.sin(ratio * 28) * 0.35;
      ctx.save();
      ctx.strokeStyle = ratio > 0.72 ? `rgba(255, 72, 52, ${pulse})` : `rgba(255, 174, 62, ${pulse * 0.82})`;
      ctx.lineWidth = 1.4 + ratio * 1.4;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = 'rgba(255, 82, 56, 0.14)';
      ctx.lineWidth = w.width;
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.stroke();
      ctx.restore();
    }

    for (const l of this.lasers) {
      const a = Math.max(0, l.life / l.maxLife);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = l.color;
      ctx.globalAlpha = a * 0.8;
      ctx.lineWidth = l.width * (0.65 + a * 0.45);
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();

      ctx.strokeStyle = '#fff9ee';
      ctx.globalAlpha = a;
      ctx.lineWidth = l.width * 0.3;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderCiwsBursts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const b of this.ciwsBursts) {
      const grad = ctx.createLinearGradient(b.x1, b.y1, b.x2, b.y2);
      grad.addColorStop(0, 'rgba(255, 224, 150, 0.15)');
      grad.addColorStop(1, 'rgba(255, 248, 220, 0.92)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  private renderRadarLocks(ctx: CanvasRenderingContext2D): void {
    const seen = new Map<
      string,
      { x: number; y: number; orders: number[]; locked: boolean; topBarY?: number }
    >();

    for (const l of this.locks) {
      const en = this.enemies.find((e) => e.id === l.enemyId);
      if (!en) continue;
      let tx = en.x;
      let ty = en.y;
      let topBarY: number | undefined;
      if (l.partId && en.parts) {
        const p = en.parts.find((pp) => pp.id === l.partId && !pp.destroyed);
        if (!p) continue;
        const pos = this.getBossPartPos(en, p);
        tx = pos.x;
        ty = pos.y;
        if (en.dualAce) {
          // Dual-ace boss draws HP bar + name label above at pos.y - 56
          topBarY = pos.y - 68;
        }
      } else if (en.hp < en.maxHp) {
        topBarY = en.y - en.height * 0.54;
      }
      const key = `${l.enemyId}:${l.partId ?? ''}`;
      const existing = seen.get(key);
      if (existing) {
        existing.orders.push(l.order);
        existing.locked = existing.locked && l.progress >= 1;
      } else {
        seen.set(key, { x: tx, y: ty, orders: [l.order], locked: l.progress >= 1, topBarY });
      }
    }

    ctx.save();
    ctx.font = '700 9.5px Consolas, "JetBrains Mono", monospace';
    ctx.lineWidth = 1.2;

    for (const item of seen.values()) {
      const x = Math.round(item.x) + 0.5;
      const y = Math.round(item.y) + 0.5;
      const color = item.locked ? '#ff5238' : '#52e696';
      const box = item.locked ? 19 : 25;
      const c = 6;

      ctx.strokeStyle = color;

      const x0 = x - box;
      const y0 = y - box;
      const x1 = x + box;
      const y1 = y + box;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + c); ctx.lineTo(x0, y0); ctx.lineTo(x0 + c, y0);
      ctx.moveTo(x1 - c, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + c);
      ctx.moveTo(x0, y1 - c); ctx.lineTo(x0, y1); ctx.lineTo(x0 + c, y1);
      ctx.moveTo(x1 - c, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - c);
      ctx.stroke();

      if (item.locked) {
        const d = 7;
        ctx.beginPath();
        ctx.moveTo(x, y - d);
        ctx.lineTo(x + d, y);
        ctx.lineTo(x, y + d);
        ctx.lineTo(x - d, y);
        ctx.closePath();
        ctx.stroke();
      }

      const num = String(item.orders[0]).padStart(2, '0');
      const tag = item.orders.length > 1 ? `LK-${num} ×${item.orders.length}` : `LK-${num}`;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';

      // Keep lock tag strictly separated ABOVE enemy HP bar (12px clearance), flipping cleanly below bracket only if near top viewport edge
      let labelY = item.topBarY !== undefined ? Math.min(y0 - 6, item.topBarY - 12) : y0 - 6;
      if (labelY < 14) {
        labelY = y1 + 12;
      }
      ctx.fillText(tag, x, labelY);
    }
    ctx.restore();
  }

  private renderSmokeAndExplosions(ctx: CanvasRenderingContext2D, pass: 'under' | 'over'): void {
    for (const p of this.particles) {
      const isUnder = p.kind === 'smoke' || p.kind === 'missile_smoke';
      if ((pass === 'under') !== isUnder) continue;

      const t = 1 - Math.max(0, p.life / p.maxLife);
      const a = Math.max(0, p.life / p.maxLife);
      const radius = p.size + (p.endSize - p.size) * t;

      ctx.save();
      if (p.kind === 'smoke' || p.kind === 'missile_smoke') {
        // Silky volumetric smoke puff (smooth falloff from core to outer wisps, zero beaded edges)
        const g = ctx.createRadialGradient(
          p.x - radius * 0.16,
          p.y - radius * 0.16,
          radius * 0.04,
          p.x,
          p.y,
          radius,
        );
        g.addColorStop(0, p.color);
        g.addColorStop(0.38, p.color);
        g.addColorStop(1, 'rgba(210, 218, 226, 0)');
        ctx.globalAlpha = a * (p.kind === 'missile_smoke' ? 0.62 : 0.86);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'fireball') {
        // Off-center turbulent fireball (never a bullseye target!)
        const hx = p.x + (p.hotBiasX ?? 0) * radius;
        const hy = p.y + (p.hotBiasY ?? 0) * radius;
        const g = ctx.createRadialGradient(hx, hy, radius * 0.05, p.x, p.y, radius);
        g.addColorStop(0, '#fff3c4');
        g.addColorStop(0.32, p.color);
        g.addColorStop(0.72, 'rgba(110, 24, 10, 0.55)');
        g.addColorStop(1, 'rgba(42, 10, 6, 0)');
        ctx.globalAlpha = a;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'flash') {
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, radius);
        g.addColorStop(0, `rgba(255, 255, 245, ${a})`);
        g.addColorStop(0.42, `rgba(255, 198, 112, ${a * 0.68})`);
        g.addColorStop(1, 'rgba(255, 120, 40, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shrapnel' || p.kind === 'graze_arc') {
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = a;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
