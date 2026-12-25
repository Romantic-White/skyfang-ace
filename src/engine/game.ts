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
export const PLAYFIELD_H = 800;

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
  trail: Array<{ x: number; y: number; alpha: number }>;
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
  homing?: boolean;
  luredByFlareId?: number;
  speed?: number;
  life: number;
  color: string;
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
  kind: 'laser' | 'dive';
  fired: boolean;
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

interface CiwsBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'spark' | 'smoke' | 'fire' | 'ring' | 'graze' | 'emp';
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  scale: number;
}

interface CloudPuff {
  x: number;
  y: number;
  rx: number;
  ry: number;
  speed: number;
  alpha: number;
  layer: 'mid' | 'fore';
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
  // For dual ace bosses, individual dynamic offsets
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
  patternSeed: number;
  dualAce?: boolean;
  parts?: BossPartState[];
}

interface LockEntry {
  enemyId: number;
  partId?: string;
  progress: number; // 0..1 (1 = locked!)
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
  private rafId = 0;
  private lastTs = 0;
  private fpsSmooth = 60;

  private mode: GameModeState = 'title';
  private jetId: JetId = 'j20';
  private saveRef: SaveDataV1;
  private build!: PlayerBuildState;

  // Player state
  private px = PLAYFIELD_W / 2;
  private py = PLAYFIELD_H - 128;
  private pvx = 0;
  private pvy = 0;
  private bankAngle = 0;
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

  // Wingtip contrail ribbons
  private contrailLeft: Array<{ x: number; y: number; alpha: number }> = [];
  private contrailRight: Array<{ x: number; y: number; alpha: number }> = [];

  // Input state
  private keys = new Set<string>();
  private pointerActive = false;
  private pointerTargetX = PLAYFIELD_W / 2;
  private pointerTargetY = PLAYFIELD_H - 128;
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
  private waveInTheater = 1; // 1..5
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
  private missiles: HomingMissile[] = [];
  private enemyBullets: EnemyBullet[] = [];
  private flares: Flare[] = [];
  private warnings: WarningTelegraph[] = [];
  private lasers: LaserBeam[] = [];
  private ciwsBeams: CiwsBeam[] = [];
  private particles: Particle[] = [];
  private floatTexts: FloatingText[] = [];
  private locks: LockEntry[] = [];
  private lockScanAccum = 0;
  private radarSweepAngle = 0;

  // Upgrades & AWACS
  private upgradeCounts = new Map<string, number>();
  private equippedUpgrades: EquippedUpgradeEntry[] = [];
  private pendingAirdropChoices: UpgradeDef[] = [];
  private awacsFeed: AwacsMessage[] = [];
  private awacsSeq = 1;

  // Visual polish
  private scrollY = 0;
  private clouds: CloudPuff[] = [];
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

    this.initClouds();
    this.build = this.computeInitialBuild(this.jetId, this.saveRef);
    this.bindInputs();
    this.resizeCanvas();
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
  }

  public resizeCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(PLAYFIELD_W * dpr);
    this.canvas.height = Math.round(PLAYFIELD_H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private initClouds(): void {
    this.clouds = [];
    for (let i = 0; i < 16; i++) {
      this.clouds.push({
        x: Math.random() * PLAYFIELD_W,
        y: Math.random() * PLAYFIELD_H,
        rx: 75 + Math.random() * 110,
        ry: 40 + Math.random() * 68,
        speed: 82 + Math.random() * 55,
        alpha: 0.14 + Math.random() * 0.14,
        layer: 'mid',
      });
    }
    for (let i = 0; i < 10; i++) {
      this.clouds.push({
        x: Math.random() * PLAYFIELD_W,
        y: Math.random() * PLAYFIELD_H,
        rx: 55 + Math.random() * 95,
        ry: 24 + Math.random() * 44,
        speed: 225 + Math.random() * 135,
        alpha: 0.08 + Math.random() * 0.1,
        layer: 'fore',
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
    this.saveRef = save;
    this.jetId = jetId;
    this.autoSalvo = save.autoSalvo;
    this.build = this.computeInitialBuild(jetId, save);

    this.px = PLAYFIELD_W / 2;
    this.py = PLAYFIELD_H - 124;
    this.pvx = 0;
    this.pvy = 0;
    this.bankAngle = 0;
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
    this.missiles = [];
    this.enemyBullets = [];
    this.flares = [];
    this.warnings = [];
    this.lasers = [];
    this.ciwsBeams = [];
    this.particles = [];
    this.floatTexts = [];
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
    // Restore shield & partial hull for endless dive
    this.shield = this.build.maxShield;
    this.hull = Math.min(this.build.maxHull, this.hull + Math.round(this.build.maxHull * 0.35));
    this.mode = 'playing';
    this.pushAwacs('AWACS 天眼', 'ace', '已切入【无尽王牌模式】！敌军精锐源源不绝，军工超频全面开放！');
    this.setupWave(this.theaterIndex, this.waveInTheater, this.globalWave);
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.mode = 'title';
    this.enemies = [];
    this.enemyBullets = [];
    this.warnings = [];
    this.lasers = [];
    this.locks = [];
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
      // Quick-fire smart salvo at nearest visible enemies even if radar hasn't finished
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

    // Eject burning orange-red thermal flares behind aircraft
    const count = 8 + this.build.flareBlastLevel * 2;
    for (let i = 0; i < count; i++) {
      const spread = (i / Math.max(1, count - 1) - 0.5) * 2.2;
      this.flares.push({
        id: this.nextId++,
        x: this.px + spread * 14,
        y: this.py + 18 + Math.abs(spread) * 6,
        vx: spread * 125 + (Math.random() - 0.5) * 30,
        vy: 95 + Math.random() * 65,
        life: 1.45,
        maxLife: 1.45,
        blastPending: this.build.flareBlastLevel > 0,
      });
    }

    // Immediate tactical flare decoy effect: deflect all active enemy homing missiles!
    let deflected = 0;
    for (const eb of this.enemyBullets) {
      if (eb.homing && this.flares.length > 0) {
        const flare = this.flares[Math.floor(Math.random() * this.flares.length)];
        eb.luredByFlareId = flare.id;
        deflected += 1;
      }
    }
    if (deflected > 0) {
      this.spawnFloatText(this.px, this.py - 34, `热焰弹诱偏 ×${deflected}`, '#ffb84d', 1.15);
      this.addScore(deflected * 120);
    }

    // Trigger ring flash
    this.particles.push({
      x: this.px,
      y: this.py,
      vx: 0,
      vy: 0,
      size: 16,
      life: 0.32,
      maxLife: 0.32,
      color: '#ff9d3b',
      kind: 'ring',
    });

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

    // Apply immediate healing / shield boost from max increases
    if (this.build.maxHull > prevMaxHull) {
      this.hull = Math.min(this.build.maxHull, this.hull + (this.build.maxHull - prevMaxHull) + 12);
    }
    if (this.build.maxShield > prevMaxShield) {
      this.shield = Math.min(this.build.maxShield, this.shield + (this.build.maxShield - prevMaxShield));
    }
    // Small post-wave repair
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

    // Advance to next wave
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
      // Boss Wave!
      this.waveTotalEnemies = 1;
      this.spawnBoss(theater, globalWave);
      this.pushAwacs(
        'AWACS 天眼',
        'alert',
        `高危警报！${theater.boss.name}（${theater.boss.codename}）切入空域，优先拆解外翼炮塔！`,
      );
      return;
    }

    // Build wave formation queue
    const baseCount = 8 + waveInTheater * 3 + Math.floor(globalWave * 1.1);
    const total = Math.min(34, baseCount);
    this.waveTotalEnemies = total;

    for (let i = 0; i < total; i++) {
      const delay = 0.55 + i * Math.max(0.32, 0.78 - globalWave * 0.018);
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
        y: -48,
        vx: (Math.random() - 0.5) * 70,
        vy: 112 + Math.random() * 48,
        width: 54,
        height: 60,
        radius: 22,
        hp,
        maxHp: hp,
        scoreValue: 180,
        meritValue: 2,
        fireTimer: 0.7 + Math.random() * 0.9,
        age: 0,
        flash: 0,
        patternSeed: Math.random() * Math.PI * 2,
      });
    } else if (kind === 'bomber') {
      const hp = Math.round(135 * scale);
      this.enemies.push({
        id: this.nextId++,
        kind,
        spriteKey: 'bomber',
        x,
        y: -64,
        vx: (Math.random() - 0.5) * 35,
        vy: 64 + Math.random() * 20,
        width: 82,
        height: 76,
        radius: 34,
        hp,
        maxHp: hp,
        scoreValue: 420,
        meritValue: 5,
        fireTimer: 1.0 + Math.random() * 0.7,
        age: 0,
        flash: 0,
        patternSeed: Math.random() * Math.PI * 2,
      });
    } else {
      // ace_fox fast elite flanker
      const hp = Math.round(98 * scale);
      this.enemies.push({
        id: this.nextId++,
        kind: 'ace_fox',
        spriteKey: 'ace_fox',
        x,
        y: -58,
        vx: (x < PLAYFIELD_W / 2 ? 1 : -1) * 90,
        vy: 96,
        width: 64,
        height: 72,
        radius: 26,
        hp,
        maxHp: hp,
        scoreValue: 560,
        meritValue: 7,
        fireTimer: 1.15 + Math.random() * 0.5,
        age: 0,
        flash: 0,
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
      return {
        x: ((clientX - rect.left) / Math.max(1, rect.width)) * PLAYFIELD_W,
        y: ((clientY - rect.top) / Math.max(1, rect.height)) * PLAYFIELD_H,
      };
    };

    // Desktop mouse hover follow + right-click salvo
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

    // Mobile single-finger direct drag flight (1:1 relative delta so fingertip never obscures aircraft)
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
            this.px = Math.max(26, Math.min(PLAYFIELD_W - 26, this.px + dx * 1.15));
            this.py = Math.max(60, Math.min(PLAYFIELD_H - 44, this.py + dy * 1.15));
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
    // Scroll background clouds even on title screen for living sky ambiance
    const scrollBoost = this.mode === 'playing' && this.overdriveTimer > 0 ? 1.45 : 1;
    this.scrollY += 96 * scrollBoost * dt;
    for (const c of this.clouds) {
      c.y += c.speed * scrollBoost * dt;
      if (c.y - c.ry > PLAYFIELD_H + 60) {
        c.y = -c.ry - 40;
        c.x = Math.random() * PLAYFIELD_W;
      }
    }

    if (this.mode !== 'playing') {
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    this.durationSec += dt;
    this.radarSweepAngle = (this.radarSweepAngle + dt * 2.4) % (Math.PI * 2);

    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.shieldFlash > 0) this.shieldFlash = Math.max(0, this.shieldFlash - dt * 3.2);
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

    // Deflector shield auto recharge out of combat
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

    this.px = Math.max(26, Math.min(PLAYFIELD_W - 26, this.px));
    this.py = Math.max(66, Math.min(PLAYFIELD_H - 44, this.py));

    // Smooth banking roll response
    const targetBank = Math.max(-1, Math.min(1, this.pvx / 280));
    this.bankAngle += (targetBank - this.bankAngle) * Math.min(1, dt * 11);

    // Update dual wingtip white contrails
    const wingSpan = this.jetId === 'b21' ? 28 : 23;
    const bankShrink = 1 - Math.abs(this.bankAngle) * 0.25;
    this.contrailLeft.push({ x: this.px - wingSpan * bankShrink, y: this.py + 14, alpha: 0.65 });
    this.contrailRight.push({ x: this.px + wingSpan * bankShrink, y: this.py + 14, alpha: 0.65 });

    for (const trail of [this.contrailLeft, this.contrailRight]) {
      for (const pt of trail) {
        pt.y += 185 * dt;
        pt.alpha -= dt * 1.65;
      }
      while (trail.length > 0 && (trail[0].alpha <= 0 || trail.length > 26)) {
        trail.shift();
      }
    }
  }

  private updateWeaponsAndSystems(dt: number): void {
    const overdriveMul = this.overdriveTimer > 0 ? 1.35 : 1;

    // 1. Primary Autocannon (continuous fire during combat)
    this.cannonTimer -= dt;
    if (this.cannonTimer <= 0) {
      this.cannonTimer = 1 / (this.build.cannonRate * overdriveMul);
      const count = this.build.cannonSpread;
      const spreadAngle = count <= 2 ? 0.03 : 0.055;
      for (let i = 0; i < count; i++) {
        const offset = count === 1 ? 0 : i - (count - 1) / 2;
        const angle = -Math.PI / 2 + offset * spreadAngle;
        const speed = 780 + this.build.piercingLevel * 120;
        const crit = Math.random() < this.build.critChance;
        const dmg = this.build.cannonDamage * (crit ? this.build.critMultiplier : 1);
        this.playerBullets.push({
          x: this.px + offset * 10,
          y: this.py - 22,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          damage: dmg,
          pierceLeft: this.build.piercingLevel,
          crit,
          hitIds: new Set(),
        });
      }
      audio.playCannon(this.build.piercingLevel > 0);
    }

    // 2. AI Stealth Wingmen autonomous burst fire
    if (this.build.wingmanCount > 0) {
      this.wingmanFireTimer -= dt;
      if (this.wingmanFireTimer <= 0) {
        this.wingmanFireTimer = 0.28 / overdriveMul;
        const positions = this.getWingmanPositions();
        for (const wp of positions) {
          this.playerBullets.push({
            x: wp.x,
            y: wp.y - 12,
            vx: 0,
            vy: -760,
            damage: this.build.cannonDamage * 0.65,
            pierceLeft: 0,
            crit: false,
            isWingman: true,
            hitIds: new Set(),
          });
        }
      }
    }

    // 3. CIWS Close-In Laser Interception System
    if (this.build.ciwsLevel > 0) {
      this.ciwsTimer -= dt;
      if (this.ciwsTimer <= 0) {
        const range = 115 + this.build.ciwsLevel * 28;
        let bestIdx = -1;
        let bestScore = Infinity;
        for (let i = 0; i < this.enemyBullets.length; i++) {
          const eb = this.enemyBullets[i];
          const d = Math.hypot(eb.x - this.px, eb.y - this.py);
          if (d <= range) {
            // Prioritize enemy homing missiles first!
            const weight = eb.homing ? d * 0.45 : d;
            if (weight < bestScore) {
              bestScore = weight;
              bestIdx = i;
            }
          }
        }
        if (bestIdx >= 0) {
          const target = this.enemyBullets[bestIdx];
          this.enemyBullets.splice(bestIdx, 1);
          this.ciwsBeams.push({ x1: this.px, y1: this.py - 6, x2: target.x, y2: target.y, life: 0.12 });
          this.spawnSparks(target.x, target.y, '#58f3ff', 6);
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

    for (let i = this.ciwsBeams.length - 1; i >= 0; i--) {
      this.ciwsBeams[i].life -= dt;
      if (this.ciwsBeams[i].life <= 0) this.ciwsBeams.splice(i, 1);
    }
  }

  private triggerEmpShockwave(radius: number): void {
    this.particles.push({
      x: this.px,
      y: this.py,
      vx: 0,
      vy: 0,
      size: radius,
      life: 0.36,
      maxLife: 0.36,
      color: '#63e8ff',
      kind: 'emp',
    });
    let cleared = 0;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      if (Math.hypot(eb.x - this.px, eb.y - this.py) <= radius) {
        this.spawnSparks(eb.x, eb.y, '#63e8ff', 4);
        this.enemyBullets.splice(i, 1);
        cleared += 1;
      }
    }
    for (const en of this.enemies) {
      if (Math.hypot(en.x - this.px, en.y - this.py) <= radius + 40) {
        this.damageEnemy(en, 35 * this.build.empLevel, undefined, false);
      }
    }
    if (cleared > 0) {
      this.spawnFloatText(this.px, this.py - 40, `EMP 清除 ×${cleared}`, '#63e8ff', 1.1);
    }
  }

  private getWingmanPositions(): Array<{ x: number; y: number }> {
    const count = this.build.wingmanCount;
    const offsets: Array<[number, number]> = [
      [-46, 18],
      [46, 18],
      [-76, 36],
      [76, 36],
    ];
    const result: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < Math.min(count, offsets.length); i++) {
      const [ox, oy] = offsets[i];
      result.push({
        x: Math.max(18, Math.min(PLAYFIELD_W - 18, this.px + ox)),
        y: Math.max(50, Math.min(PLAYFIELD_H - 30, this.py + oy + Math.sin(this.durationSec * 4 + i) * 4)),
      });
    }
    return result;
  }

  private collectValidTargets(): Array<{ enemyId: number; partId?: string; x: number; y: number }> {
    const out: Array<{ enemyId: number; partId?: string; x: number; y: number }> = [];
    for (const en of this.enemies) {
      if (en.y < -10 || en.y > PLAYFIELD_H + 10) continue;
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
    // Prune invalid locks
    this.locks = this.locks.filter((l) => {
      const en = this.enemies.find((e) => e.id === l.enemyId);
      if (!en) return false;
      if (l.partId && en.parts) {
        const part = en.parts.find((p) => p.id === l.partId);
        return !!part && !part.destroyed;
      }
      return true;
    });

    // Advance locking progress
    for (const l of this.locks) {
      if (l.progress < 1) {
        l.progress = Math.min(1, l.progress + dt * 5.2);
      }
    }

    const targets = this.collectValidTargets();
    if (targets.length === 0) return;

    // Acquire new locks within forward radar cone
    const lockRate = this.build.lockSpeed * (this.overdriveTimer > 0 ? 1.5 : 1);
    this.lockScanAccum += dt * lockRate;

    while (this.lockScanAccum >= 1 && this.locks.length < this.build.maxLocks) {
      this.lockScanAccum -= 1;
      // Prefer targets inside forward radar sector ahead of player, allow stacking locks on Boss parts!
      const inCone = targets.filter((t) => t.y < this.py + 90);
      const pool = inCone.length > 0 ? inCone : targets;
      // Pick target with fewest existing locks first so locks fan across formations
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

    // Auto-salvo trigger when enabled and locks reach full capacity (or all targets locked for a beat)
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
      const fanAngle = -Math.PI / 2 + side * (0.42 + (i % 4) * 0.18);
      const initSpeed = 240 + (i % 3) * 30;
      this.missiles.push({
        x: this.px + side * (14 + (i % 3) * 5),
        y: this.py + 4,
        vx: Math.cos(fanAngle) * initSpeed,
        vy: Math.sin(fanAngle) * initSpeed,
        speed: 590,
        damage: this.build.missileDamage,
        blastRadius: this.build.missileBlastRadius,
        targetEnemyId: targets[i].enemyId,
        targetPartId: targets[i].partId,
        life: 3.4,
        trail: [],
        cluster: this.build.missileCluster,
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

      // Resolve target coordinates (retarget if original died)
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

        // Smooth curved homing steering
        const desired = Math.atan2(ty - m.y, tx - m.x);
        const current = Math.atan2(m.vy, m.vx);
        let diff = desired - current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turnRate = 9.5 * dt;
        const nextAngle = current + Math.max(-turnRate, Math.min(turnRate, diff));
        const nextSpeed = Math.min(m.speed, Math.hypot(m.vx, m.vy) + 640 * dt);
        m.vx = Math.cos(nextAngle) * nextSpeed;
        m.vy = Math.sin(nextAngle) * nextSpeed;
      }

      m.x += m.vx * dt;
      m.y += m.vy * dt;

      // Dense white curling smoke ribbon
      m.trail.push({ x: m.x, y: m.y, alpha: 0.85 });
      for (const pt of m.trail) pt.alpha -= dt * 2.2;
      while (m.trail.length > 18 || (m.trail.length > 0 && m.trail[0].alpha <= 0)) {
        m.trail.shift();
      }

      // Check impact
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
    this.damageEnemy(primaryEnemy, m.damage, primaryPart, true);
    this.spawnExplosion(ex, ey, m.blastRadius > 52 ? 'medium' : 'small');

    // Splash damage to nearby targets
    if (m.blastRadius > 32) {
      for (const en of this.enemies) {
        if (en.id === primaryEnemy.id && !en.parts) continue;
        if (en.parts) {
          for (const p of en.parts) {
            if (p.destroyed || (en.id === primaryEnemy.id && p.id === primaryPart?.id)) continue;
            const pos = this.getBossPartPos(en, p);
            if (Math.hypot(pos.x - ex, pos.y - ey) <= m.blastRadius + p.radius) {
              this.damageEnemy(en, m.damage * 0.55, p, false);
            }
          }
        } else if (Math.hypot(en.x - ex, en.y - ey) <= m.blastRadius + en.radius) {
          this.damageEnemy(en, m.damage * 0.65, undefined, false);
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

    // Check wave completion
    if (this.waveSpawnQueue.length === 0 && this.enemies.length === 0) {
      this.waveTransitionDelay += dt;
      if (this.waveTransitionDelay >= 1.1) {
        this.waveTransitionDelay = 0;

        // Did we just defeat Theater 4 Boss in standard campaign?
        if (!this.endlessMode && this.theaterIndex === THEATERS.length - 1 && this.waveInTheater === 5) {
          this.finishRun(true);
          return;
        }

        // Open Tactical Airdrop Selection (3..6 choices)
        this.openAirdropSelection();
      }
    }
  }

  private openAirdropSelection(): void {
    const slotCount = 3 + this.saveRef.hangar.airdropSlots; // 3..6 choices!
    const eligible = AIRDROP_UPGRADES.filter((u) => {
      if (u.maxStacks === 0) return true;
      return (this.upgradeCounts.get(u.id) ?? 0) < u.maxStacks;
    });

    // Guarantee mix of tactical/ace modules + at least 1 overclock option when appropriate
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

    // Reserve 1 slot for Overclock in later waves or when main pool runs low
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
      // Twin Red Fox ace fighters weave independently across the airspace!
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

      if (en.kind === 'interceptor') {
        en.x += (en.vx + Math.sin(en.age * 3 + en.patternSeed) * 65) * dt;
        en.y += en.vy * dt;
        en.fireTimer -= dt;
        if (en.fireTimer <= 0 && en.y > 40 && en.y < PLAYFIELD_H - 180) {
          en.fireTimer = Math.max(1.15, 2.0 - this.globalWave * 0.035);
          this.fireAimedBullet(en.x, en.y + 20, 265, 11, '#ff734a');
        }
      } else if (en.kind === 'bomber') {
        en.x += Math.sin(en.age * 1.4 + en.patternSeed) * 48 * dt;
        en.y += (en.y < 180 ? en.vy : en.vy * 0.55) * dt;
        en.fireTimer -= dt;
        if (en.fireTimer <= 0 && en.y > 35 && en.y < PLAYFIELD_H - 200) {
          en.fireTimer = Math.max(1.5, 2.35 - this.globalWave * 0.03);
          // Fires 3-way spread + 1 slow homing missile (great for flares & CIWS!)
          for (const angOff of [-0.28, 0, 0.28]) {
            const ang = Math.PI / 2 + angOff;
            this.enemyBullets.push({
              id: this.nextId++,
              x: en.x,
              y: en.y + 24,
              vx: Math.cos(ang) * 215,
              vy: Math.sin(ang) * 215,
              radius: 5.5,
              damage: 13,
              life: 6,
              color: '#ff9642',
              grazed: false,
            });
          }
          if (Math.random() < 0.65) {
            this.spawnEnemyHomingMissile(en.x, en.y + 26, 215, 16);
          }
        }
      } else if (en.kind === 'ace_fox') {
        // High-speed maneuvering ace that telegraphs sniper lasers 0.9s before firing!
        en.x += Math.sin(en.age * 2.5 + en.patternSeed) * 145 * dt;
        en.y += (en.y < 210 ? en.vy : 26) * dt;
        en.fireTimer -= dt;
        if (en.fireTimer <= 0 && en.y > 45 && en.y < PLAYFIELD_H - 220) {
          en.fireTimer = 2.6;
          this.spawnTelegraphLaser(en.id, en.x, en.y + 24, this.px, this.py, 14, '#ff4848');
        }
      }

      en.x = Math.max(32, Math.min(PLAYFIELD_W - 32, en.x));
      if (en.y > PLAYFIELD_H + 85) {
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
        // Destroyed wing hardpoints emit persistent dark smoke & sparks!
        if (!boss.dualAce) {
          part.smokeTimer -= dt;
          if (part.smokeTimer <= 0) {
            part.smokeTimer = 0.08;
            this.particles.push({
              x: pos.x + (Math.random() - 0.5) * 12,
              y: pos.y + (Math.random() - 0.5) * 10,
              vx: (Math.random() - 0.5) * 28,
              vy: 45 + Math.random() * 35,
              size: 10 + Math.random() * 10,
              life: 0.72,
              maxLife: 0.72,
              color: 'rgba(32, 36, 44, 0.72)',
              kind: 'smoke',
            });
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
              vx: Math.cos(ang) * 230,
              vy: Math.sin(ang) * 230,
              radius: 5.5,
              damage: 14,
              life: 6,
              color: '#ff9642',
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
          this.spawnTelegraphLaser(boss.id, pos.x, pos.y + 16, this.px, this.py, 22, '#ff4252');
        } else if (part.weaponType === 'burst') {
          part.fireTimer = 1.95;
          const bullets = 10;
          for (let k = 0; k < bullets; k++) {
            const ang = (k / bullets) * Math.PI * 2 + boss.age;
            this.enemyBullets.push({
              id: this.nextId++,
              x: pos.x,
              y: pos.y,
              vx: Math.cos(ang) * 205,
              vy: Math.sin(ang) * 205,
              radius: 5.5,
              damage: 14,
              life: 6,
              color: '#ff5d7a',
              grazed: false,
            });
          }
        } else if (part.weaponType === 'ace') {
          part.fireTimer = 2.1;
          this.spawnTelegraphLaser(boss.id, pos.x, pos.y + 18, this.px, this.py, 15, '#ff6838');
          const base = Math.atan2(this.py - pos.y, this.px - pos.x);
          for (const off of [-0.22, 0.22]) {
            this.enemyBullets.push({
              id: this.nextId++,
              x: pos.x,
              y: pos.y + 14,
              vx: Math.cos(base + off) * 280,
              vy: Math.sin(base + off) * 280,
              radius: 5,
              damage: 13,
              life: 5,
              color: '#ffb04f',
              grazed: false,
            });
          }
        }
      }
    }
  }

  private fireAimedBullet(x: number, y: number, speed: number, damage: number, color: string): void {
    const ang = Math.atan2(this.py - y, this.px - x);
    this.enemyBullets.push({
      id: this.nextId++,
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      radius: 5,
      damage,
      life: 6,
      color,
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
      radius: 6.5,
      damage,
      homing: true,
      speed,
      life: 4.8,
      color: '#ff3b4e',
      grazed: false,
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
    const len = 960;
    this.warnings.push({
      id: this.nextId++,
      x1,
      y1,
      x2: x1 + Math.cos(ang) * len,
      y2: y1 + Math.sin(ang) * len,
      width,
      timer: 0.9, // Strict 0.9s fair telegraph window!
      duration: 0.9,
      color,
      ownerId,
      kind: 'laser',
      fired: false,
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
          this.damagePlayer(18);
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

      // Glowing smoke spark trail behind each flare
      if (Math.random() < 0.45) {
        this.particles.push({
          x: f.x,
          y: f.y,
          vx: (Math.random() - 0.5) * 20,
          vy: 30,
          size: 3.5,
          life: 0.28,
          maxLife: 0.28,
          color: '#ffbe66',
          kind: 'fire',
        });
      }

      if (f.blastPending && f.life < f.maxLife * 0.52) {
        f.blastPending = false;
        const r = 68 + this.build.flareBlastLevel * 22;
        this.particles.push({
          x: f.x,
          y: f.y,
          vx: 0,
          vy: 0,
          size: r,
          life: 0.24,
          maxLife: 0.24,
          color: '#ff8a38',
          kind: 'ring',
        });
        for (let b = this.enemyBullets.length - 1; b >= 0; b--) {
          if (Math.hypot(this.enemyBullets[b].x - f.x, this.enemyBullets[b].y - f.y) <= r) {
            this.enemyBullets.splice(b, 1);
          }
        }
        for (const en of this.enemies) {
          if (Math.hypot(en.x - f.x, en.y - f.y) <= r + en.radius) {
            this.damageEnemy(en, 34 * this.build.flareBlastLevel, undefined, false);
          }
        }
      }

      if (f.life <= 0) this.flares.splice(i, 1);
    }
  }

  private updateProjectiles(dt: number): void {
    // Player bullets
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
              this.damageEnemy(en, b.damage, part, b.crit);
              this.spawnSparks(b.x, b.y, b.crit ? '#ffd45e' : '#73eeff', 4);
              b.hitIds.add(en.id);
              if (b.pierceLeft > 0) {
                b.pierceLeft -= 1;
              } else {
                consumed = true;
              }
              break;
            }
          }
        } else if (Math.hypot(b.x - en.x, b.y - en.y) <= en.radius + 6) {
          this.damageEnemy(en, b.damage, undefined, b.crit);
          this.spawnSparks(b.x, b.y, b.crit ? '#ffd45e' : '#73eeff', 4);
          b.hitIds.add(en.id);
          if (b.pierceLeft > 0) {
            b.pierceLeft -= 1;
          } else {
            consumed = true;
          }
        }

        if (consumed) break;
      }

      if (consumed) this.playerBullets.splice(i, 1);
    }

    // Enemy bullets & homing missiles
    const jetHitbox = JET_SPECS[this.jetId].hitboxRadius;
    const grazeOuter = jetHitbox + 26 + this.build.grazeRadiusBonus;

    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      eb.life -= dt;

      if (eb.homing && eb.speed) {
        let tx = this.px;
        let ty = this.py;

        // If lured by player thermal flare, steer straight into flare and detonate harmlessly!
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

        if (Math.random() < 0.45) {
          this.particles.push({
            x: eb.x,
            y: eb.y,
            vx: 0,
            vy: 15,
            size: 3.5,
            life: 0.26,
            maxLife: 0.26,
            color: 'rgba(255, 220, 200, 0.55)',
            kind: 'smoke',
          });
        }
      }

      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;

      if (
        eb.life <= 0 ||
        eb.x < -40 ||
        eb.x > PLAYFIELD_W + 40 ||
        eb.y < -40 ||
        eb.y > PLAYFIELD_H + 40
      ) {
        this.enemyBullets.splice(i, 1);
        continue;
      }

      if (this.rollTimer <= 0) {
        const d = Math.hypot(eb.x - this.px, eb.y - this.py);
        if (d <= jetHitbox + eb.radius) {
          this.damagePlayer(eb.damage);
          this.spawnSparks(eb.x, eb.y, '#ff5940', 8);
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

    // Charge Tactical Overdrive & accelerate radar lock
    const gain = (6.5 + this.build.grazeChargeBonus * 6.5);
    if (this.overdriveTimer <= 0) {
      this.overdriveCharge = Math.min(100, this.overdriveCharge + gain);
      if (this.overdriveCharge >= 100) {
        this.activateOverdrive();
      }
    }
    this.lockScanAccum += 0.55 + this.build.grazeChargeBonus * 0.5;
    if (this.build.grazeShieldRestore > 0) {
      this.shield = Math.min(this.build.maxShield, this.shield + this.build.grazeShieldRestore);
    }

    // Crisp cyan electric graze sparks
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 70 + Math.random() * 120;
      this.particles.push({
        x: gx,
        y: gy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 2.8,
        life: 0.22,
        maxLife: 0.22,
        color: '#5cf4ff',
        kind: 'graze',
      });
    }
    this.spawnFloatText(gx, gy - 14, 'GRAZE!', '#66f5ff', 0.9);
  }

  private activateOverdrive(): void {
    this.overdriveTimer = 6.5;
    this.overdriveCharge = 100;
    this.salvoCooldown = 0;
    audio.playUpgradeConfirm();
    this.spawnFloatText(this.px, this.py - 44, '⚡ 战术超载启动!', '#5cf4ff', 1.35);
    this.pushAwacs('AWACS 天眼', 'ace', '擦弹电容满载！【战术超载】激活，火控与多锁雷达全面增压！');
  }

  private damagePlayer(amount: number): void {
    if (this.hitInvuln > 0 || this.rollTimer > 0) return;
    this.timeSinceHit = 0;
    this.hitInvuln = 0.42;

    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, amount);
      this.shield -= absorbed;
      const overflow = amount - absorbed;
      this.shieldFlash = 1;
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

  private damageEnemy(
    en: EnemyEntity,
    damage: number,
    part: BossPartState | undefined,
    isHeavyHit: boolean,
  ): void {
    if (en.parts && part) {
      if (part.destroyed) return;
      part.hp -= damage;
      part.flash = 1;
      en.flash = 0.4;

      if (part.hp <= 0) {
        part.hp = 0;
        part.destroyed = true;
        const pos = this.getBossPartPos(en, part);
        this.spawnExplosion(pos.x, pos.y, 'boss');
        this.hitstopTimer = 0.045;
        this.triggerShake(11, 0.36);
        this.bumpCombo(5);
        this.addScore(1200);
        this.spawnFloatText(pos.x, pos.y - 16, `${part.name} 摧毁!`, '#ffca57', 1.25);
        this.pushAwacs('AWACS 天眼', 'ace', `漂亮！敌舰【${part.name}】已炸毁，该侧火力永久失效！`);

        // Check if boss defeated: either all cores destroyed or all parts destroyed
        const remainingCores = en.parts.filter((p) => p.isCore && !p.destroyed);
        const remainingAny = en.parts.filter((p) => !p.destroyed);
        if (remainingCores.length === 0 || remainingAny.length === 0) {
          this.killEnemy(en);
        }
      }
      // Keep aggregate boss HP synced
      en.hp = en.parts.reduce((acc, p) => acc + Math.max(0, p.hp), 0);
      return;
    }

    en.hp -= damage;
    en.flash = 1;
    if (isHeavyHit && Math.random() < 0.35) {
      this.spawnFloatText(en.x, en.y - 16, `${Math.round(damage)}`, '#ffd569', 0.92);
    }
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
      // Clear enemy bullets on Boss kill for huge catharsis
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

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 2.2 + Math.random() * 2,
        life: 0.2 + Math.random() * 0.16,
        maxLife: 0.36,
        color,
        kind: 'spark',
      });
    }
  }

  private spawnExplosion(x: number, y: number, scale: 'small' | 'medium' | 'boss'): void {
    audio.playExplosion(scale);
    const count = scale === 'boss' ? 42 : scale === 'medium' ? 20 : 11;
    const maxR = scale === 'boss' ? 115 : scale === 'medium' ? 58 : 34;

    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: maxR,
      life: scale === 'boss' ? 0.45 : 0.28,
      maxLife: scale === 'boss' ? 0.45 : 0.28,
      color: '#ff9f43',
      kind: 'ring',
    });

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (scale === 'boss' ? 95 : 55) + Math.random() * (scale === 'boss' ? 220 : 130);
      const isSmoke = i % 3 === 0;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: isSmoke ? 12 + Math.random() * 14 : 4 + Math.random() * 7,
        life: isSmoke ? 0.65 : 0.34 + Math.random() * 0.22,
        maxLife: isSmoke ? 0.65 : 0.56,
        color: isSmoke ? 'rgba(42, 48, 56, 0.72)' : i % 2 === 0 ? '#ffd26a' : '#ff6b2e',
        kind: isSmoke ? 'smoke' : 'fire',
      });
    }
  }

  private spawnFloatText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.floatTexts.push({ x, y, vy: -46, text, color, life: 0.9, scale });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'fire' || p.kind === 'spark') {
        p.vx *= 0.94;
        p.vy *= 0.94;
      }
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      if (ft.life <= 0) this.floatTexts.splice(i, 1);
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

    // Layer 1: Seamless satellite theater terrain + tactical radar grid
    assetManager.drawTheaterBackground(ctx, theater.id, PLAYFIELD_W, PLAYFIELD_H, this.scrollY);

    // Layer 2: Mid-altitude drifting cloud shadows & stratus layers
    for (const c of this.clouds) {
      if (c.layer !== 'mid') continue;
      ctx.save();
      ctx.fillStyle = theater.palette.cloudShadow;
      ctx.globalAlpha = c.alpha;
      ctx.beginPath();
      ctx.ellipse(c.x + 18, c.y + 24, c.rx, c.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theater.palette.cloudLight;
      ctx.globalAlpha = c.alpha * 0.9;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.rx * 0.92, c.ry * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (this.mode !== 'title') {
      this.renderRadarSector(ctx);
      this.renderContrails(ctx);
      this.renderWarningsAndLasers(ctx);
      this.renderFlares(ctx);
      this.renderEnemies(ctx);
      this.renderMissiles(ctx);
      this.renderPlayerBullets(ctx);
      this.renderWingmen(ctx);
      this.renderPlayer(ctx);
      this.renderCiwsBeams(ctx);
      this.renderEnemyBullets(ctx);
      this.renderRadarLocks(ctx);
      this.renderParticlesAndTexts(ctx);
    } else {
      // Title screen ambient patrol jet flyover
      const idleX = PLAYFIELD_W / 2 + Math.sin(performance.now() * 0.0012) * 65;
      const idleY = PLAYFIELD_H * 0.62 + Math.cos(performance.now() * 0.0016) * 18;
      const idleBank = Math.cos(performance.now() * 0.0012) * 0.35;
      assetManager.drawJet(ctx, this.jetId, idleX, idleY, 76, idleBank, 0, 0.75);
    }

    // Layer 3: Foreground fast-passing high-altitude mist wisps
    for (const c of this.clouds) {
      if (c.layer !== 'fore') continue;
      ctx.save();
      ctx.fillStyle = 'rgba(215, 240, 255, 0.11)';
      ctx.globalAlpha = c.alpha;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.rx, c.ry * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Screen-edge combat feedback (cyan shield flash / red hull damage flash)
    if (this.hullFlash > 0) {
      const grad = ctx.createRadialGradient(
        PLAYFIELD_W / 2,
        PLAYFIELD_H / 2,
        PLAYFIELD_W * 0.25,
        PLAYFIELD_W / 2,
        PLAYFIELD_H / 2,
        PLAYFIELD_H * 0.65,
      );
      grad.addColorStop(0, 'rgba(255, 42, 42, 0)');
      grad.addColorStop(1, `rgba(255, 38, 48, ${this.hullFlash * 0.45})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, PLAYFIELD_W, PLAYFIELD_H);
    }
    if (this.shieldFlash > 0) {
      ctx.strokeStyle = `rgba(74, 240, 255, ${this.shieldFlash * 0.65})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, PLAYFIELD_W - 6, PLAYFIELD_H - 6);
    }

    ctx.restore();
  }

  private renderRadarSector(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(this.px, this.py);

    // Forward phased-array radar scan cone
    const r = 215;
    const sweepGrad = ctx.createRadialGradient(0, 0, 12, 0, 0, r);
    sweepGrad.addColorStop(0, 'rgba(56, 232, 255, 0.14)');
    sweepGrad.addColorStop(1, 'rgba(56, 232, 255, 0.01)');
    ctx.fillStyle = sweepGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.closePath();
    ctx.fill();

    // Dynamic sweep beam line inside sector
    const beamAngle = -Math.PI * 0.5 + Math.sin(this.radarSweepAngle) * (Math.PI * 0.27);
    ctx.strokeStyle = 'rgba(72, 240, 255, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(beamAngle) * r, Math.sin(beamAngle) * r);
    ctx.stroke();

    // CIWS range ring if installed
    if (this.build.ciwsLevel > 0) {
      const ciwsR = 115 + this.build.ciwsLevel * 28;
      ctx.strokeStyle = 'rgba(88, 243, 255, 0.16)';
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, ciwsR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  private renderContrails(ctx: CanvasRenderingContext2D): void {
    for (const trail of [this.contrailLeft, this.contrailRight]) {
      if (trail.length < 2) continue;
      for (let i = 1; i < trail.length; i++) {
        const prev = trail[i - 1];
        const cur = trail[i];
        ctx.strokeStyle = `rgba(235, 248, 255, ${Math.max(0, cur.alpha * 0.58)})`;
        ctx.lineWidth = 1.6 + (i / trail.length) * 1.4;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(cur.x, cur.y);
        ctx.stroke();
      }
    }
  }

  private renderPlayer(ctx: CanvasRenderingContext2D): void {
    const rollProgress = this.rollTimer > 0 ? 1 - this.rollTimer / this.rollDuration : 0;

    // Overdrive aura
    if (this.overdriveTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(92, 244, 255, 0.7)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(this.px, this.py, 36 + Math.sin(this.durationSec * 16) * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Deflector shield shimmer ring
    if (this.shield > 0) {
      const shieldAlpha = 0.18 + this.shieldFlash * 0.55;
      ctx.save();
      ctx.strokeStyle = `rgba(74, 232, 255, ${shieldAlpha})`;
      ctx.lineWidth = this.shieldFlash > 0 ? 3 : 1.4;
      ctx.beginPath();
      ctx.arc(this.px, this.py, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const blinkSkip = this.hitInvuln > 0 && Math.floor(this.hitInvuln * 24) % 2 === 0;
    if (!blinkSkip) {
      assetManager.drawJet(
        ctx,
        this.jetId,
        this.px,
        this.py,
        66,
        this.bankAngle,
        rollProgress,
        this.overdriveTimer > 0 ? 1.4 : 0.85,
      );
    }

    // Tiny crisp precision hitbox core indicator
    ctx.save();
    ctx.fillStyle = this.rollTimer > 0 ? '#ffbd4a' : '#70f8ff';
    ctx.beginPath();
    ctx.arc(this.px, this.py, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private renderWingmen(ctx: CanvasRenderingContext2D): void {
    const positions = this.getWingmanPositions();
    for (const wp of positions) {
      assetManager.drawJet(ctx, 'b21', wp.x, wp.y, 30, this.bankAngle * 0.6, 0, 0.6);
    }
  }

  private renderEnemies(ctx: CanvasRenderingContext2D): void {
    for (const en of this.enemies) {
      if (en.kind === 'boss' && en.dualAce && en.parts) {
        for (const part of en.parts) {
          if (part.destroyed) continue;
          const pos = this.getBossPartPos(en, part);
          assetManager.drawEnemy(ctx, 'ace_fox', pos.x, pos.y, 92, 102, 0, part.flash);
          this.renderMiniHealthBar(ctx, pos.x, pos.y - 54, 72, part.hp / part.maxHp, '#ff594d', part.name);
        }
        continue;
      }

      assetManager.drawEnemy(ctx, en.spriteKey, en.x, en.y, en.width, en.height, 0, en.flash);

      if (en.kind === 'boss' && en.parts) {
        // Draw destructible hardpoint markers & individual health bars
        for (const part of en.parts) {
          const pos = this.getBossPartPos(en, part);
          if (part.destroyed) {
            ctx.fillStyle = 'rgba(18, 22, 28, 0.8)';
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 110, 60, 0.6)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(pos.x - 8, pos.y - 8);
            ctx.lineTo(pos.x + 8, pos.y + 8);
            ctx.moveTo(pos.x + 8, pos.y - 8);
            ctx.lineTo(pos.x - 8, pos.y + 8);
            ctx.stroke();
          } else {
            ctx.strokeStyle = part.isCore ? 'rgba(255, 92, 92, 0.78)' : 'rgba(255, 184, 76, 0.72)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, part.radius * 0.62, 0, Math.PI * 2);
            ctx.stroke();
            this.renderMiniHealthBar(
              ctx,
              pos.x,
              pos.y + part.radius * 0.78,
              54,
              part.hp / part.maxHp,
              part.isCore ? '#ff4a5e' : '#ffb14a',
            );
          }
        }
      } else if (en.hp < en.maxHp) {
        this.renderMiniHealthBar(ctx, en.x, en.y - en.height * 0.52, 38, en.hp / en.maxHp, '#ff734a');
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
    ctx.fillStyle = 'rgba(6, 14, 22, 0.8)';
    ctx.fillRect(x - w / 2, y, w, 5);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, ratio)), 5);
    if (label) {
      ctx.fillStyle = '#ffe5bf';
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, y - 4);
    }
    ctx.restore();
  }

  private renderPlayerBullets(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.playerBullets) {
      const color = b.crit ? '#ffd85e' : b.pierceLeft > 0 ? '#69f7ff' : b.isWingman ? '#c299ff' : '#94f2ff';
      ctx.strokeStyle = color;
      ctx.lineWidth = b.crit ? 3.4 : b.pierceLeft > 0 ? 3 : 2.3;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderMissiles(ctx: CanvasRenderingContext2D): void {
    for (const m of this.missiles) {
      // Curling dense white smoke trail
      if (m.trail.length > 1) {
        for (let i = 1; i < m.trail.length; i++) {
          const p0 = m.trail[i - 1];
          const p1 = m.trail[i];
          ctx.strokeStyle = `rgba(242, 248, 255, ${Math.max(0, p1.alpha * 0.78)})`;
          ctx.lineWidth = 2.2 + (1 - i / m.trail.length) * 3.8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }

      // Missile body & booster spark
      const ang = Math.atan2(m.vy, m.vx);
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#eef8ff';
      ctx.fillRect(-7, -2, 14, 4);
      ctx.fillStyle = '#ff8c38';
      ctx.beginPath();
      ctx.arc(-8, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderFlares(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flares) {
      const a = Math.max(0, f.life / f.maxLife);
      const grad = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, 15);
      grad.addColorStop(0, `rgba(255, 252, 224, ${a})`);
      grad.addColorStop(0.45, `rgba(255, 146, 46, ${a * 0.9})`);
      grad.addColorStop(1, 'rgba(255, 68, 22, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderEnemyBullets(ctx: CanvasRenderingContext2D): void {
    for (const eb of this.enemyBullets) {
      ctx.save();
      if (eb.homing) {
        const ang = Math.atan2(eb.vy, eb.vx);
        ctx.translate(eb.x, eb.y);
        ctx.rotate(ang);
        ctx.fillStyle = '#ff384e';
        ctx.strokeStyle = '#ffd599';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-7, -4.5);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-7, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = eb.color;
        ctx.beginPath();
        ctx.arc(eb.x, eb.y, eb.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff5e0';
        ctx.beginPath();
        ctx.arc(eb.x, eb.y, eb.radius * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderWarningsAndLasers(ctx: CanvasRenderingContext2D): void {
    for (const w of this.warnings) {
      const ratio = 1 - w.timer / w.duration;
      const pulse = 0.55 + Math.sin(ratio * 28) * 0.4;
      ctx.save();
      ctx.strokeStyle = ratio > 0.72 ? `rgba(255, 58, 66, ${pulse})` : `rgba(255, 168, 56, ${pulse * 0.85})`;
      ctx.lineWidth = 2 + ratio * 2;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Thin outer corridor guide
      ctx.strokeStyle = 'rgba(255, 72, 72, 0.22)';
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
      ctx.globalAlpha = a * 0.85;
      ctx.lineWidth = l.width * (0.7 + a * 0.5);
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();

      ctx.strokeStyle = '#fff8ee';
      ctx.globalAlpha = a;
      ctx.lineWidth = l.width * 0.34;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderCiwsBeams(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.ciwsBeams) {
      ctx.strokeStyle = '#62f5ff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderRadarLocks(ctx: CanvasRenderingContext2D): void {
    // Group locks by target so multi-locked Boss parts show clean badge counts
    const seen = new Map<string, { x: number; y: number; orders: number[]; locked: boolean }>();

    for (const l of this.locks) {
      const en = this.enemies.find((e) => e.id === l.enemyId);
      if (!en) continue;
      let tx = en.x;
      let ty = en.y;
      if (l.partId && en.parts) {
        const p = en.parts.find((pp) => pp.id === l.partId && !pp.destroyed);
        if (!p) continue;
        const pos = this.getBossPartPos(en, p);
        tx = pos.x;
        ty = pos.y;
      }
      const key = `${l.enemyId}:${l.partId ?? ''}`;
      const existing = seen.get(key);
      if (existing) {
        existing.orders.push(l.order);
        existing.locked = existing.locked && l.progress >= 1;
      } else {
        seen.set(key, { x: tx, y: ty, orders: [l.order], locked: l.progress >= 1 });
      }
    }

    ctx.save();
    ctx.font = 'bold 10px "Segoe UI", monospace';
    for (const item of seen.values()) {
      const color = item.locked ? '#ff4655' : '#45ff9e';
      const box = item.locked ? 22 : 28;
      const c = 7;

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;

      // 4 tactical corner brackets
      const x0 = item.x - box;
      const y0 = item.y - box;
      const x1 = item.x + box;
      const y1 = item.y + box;

      ctx.beginPath();
      ctx.moveTo(x0, y0 + c); ctx.lineTo(x0, y0); ctx.lineTo(x0 + c, y0);
      ctx.moveTo(x1 - c, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + c);
      ctx.moveTo(x0, y1 - c); ctx.lineTo(x0, y1); ctx.lineTo(x0 + c, y1);
      ctx.moveTo(x1 - c, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - c);
      ctx.stroke();

      const tag =
        item.orders.length > 1
          ? `[LOCK ${item.orders[0]}×${item.orders.length}]`
          : `[LOCK ${item.orders[0]}]`;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.fillText(tag, item.x, y0 - 5);
    }
    ctx.restore();
  }

  private renderParticlesAndTexts(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      if (p.kind === 'ring' || p.kind === 'emp') {
        const radius = p.size * (1 - a * 0.65);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = a * 0.85;
        ctx.lineWidth = p.kind === 'emp' ? 4 : 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (p.kind === 'smoke' ? 1.3 - a * 0.4 : a), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.textAlign = 'center';
    for (const ft of this.floatTexts) {
      ctx.globalAlpha = Math.min(1, ft.life * 1.4);
      ctx.fillStyle = ft.color;
      ctx.font = `900 ${Math.round(13 * ft.scale)}px "Segoe UI", sans-serif`;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }
}
