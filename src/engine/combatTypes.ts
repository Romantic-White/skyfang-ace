import type {
  BossPartDef,
  CorridorChoice,
  CorridorNodeKind,
  DifficultyId,
  EnemyKind,
  EnemySpriteKey,
  FieldShopOffer,
  FlightLogEntry,
  GameModeState,
  HudSnapshot,
  JetId,
  JetSpec,
  LiveryId,
  MedalDef,
  OverdriveSignatureId,
  PickupKind,
  PlayerBuildState,
  SpWeaponId,
  StyleRank,
  SynergyDef,
  TheaterSpec,
  UpgradeDef,
  UserSettings,
} from '../types';
import type { SpawnPattern } from '../data/waves';
import type { GameFeelController } from './feel';
import type { WeatherSystem } from './weather';
import type { FlightLogRecordExtras } from './storage';

export const PLAYFIELD_W = 560;

export interface AirdropPromptPayload {
  choices: UpgradeDef[];
  rerollsLeft: number;
  waveLabel: string;
  isBossRushPack?: boolean;
  packRemaining?: number;
  ownedIds: string[];
  ownedCounts: Record<string, number>;
  activeSynergies: string[];
  apexUpgrades: string[];
  runMerit: number;
  shopOffers: FieldShopOffer[];
  isBlackMarket?: boolean;
  corridorChoices?: CorridorChoice[];
  selectedCorridorId?: CorridorNodeKind;
}

export interface RunFinishPayload {
  log: FlightLogEntry;
  clearedCampaign: boolean;
  extras: FlightLogRecordExtras;
  unlockedMedals: MedalDef[];
  pilotXpEarned: number;
  jetMasteryXpEarned: number;
  masteryLeveledUp?: number;
  rankLeveledUp?: string;
}

export interface GameCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onAirdropReady: (payload: AirdropPromptPayload) => void;
  onRunFinished: (payload: RunFinishPayload) => void;
  onMedalUnlocked?: (medal: MedalDef) => void;
  onSynergyUnlocked?: (synergy: SynergyDef) => void;
}

export interface DifficultyConfig {
  id: DifficultyId;
  enemyHpMult: number;
  bulletSpeedMult: number;
  enemyDamageMult: number;
  meritMult: number;
  shieldRegenMult: number;
  shieldDelayAdd: number;
}

export const DIFFICULTY_CONFIGS: Record<DifficultyId, DifficultyConfig> = {
  standard: {
    id: 'standard',
    enemyHpMult: 1.0,
    bulletSpeedMult: 1.0,
    enemyDamageMult: 1.0,
    meritMult: 1.0,
    shieldRegenMult: 1.0,
    shieldDelayAdd: 0,
  },
  ace: {
    id: 'ace',
    enemyHpMult: 1.22,
    bulletSpeedMult: 1.16,
    enemyDamageMult: 1.12,
    meritMult: 1.35,
    shieldRegenMult: 1.0,
    shieldDelayAdd: 0,
  },
  realistic: {
    id: 'realistic',
    enemyHpMult: 1.42,
    bulletSpeedMult: 1.28,
    enemyDamageMult: 1.25,
    meritMult: 1.8,
    shieldRegenMult: 0.35,
    shieldDelayAdd: 1.8,
  },
};

export interface PlayerBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  pierceLeft: number;
  crit: boolean;
  weaponStyle: JetSpec['weaponStyle'];
  isWingman?: boolean;
  isFlank?: boolean;
  isMicroDart?: boolean;
  splashRadius?: number;
  homingTargetId?: number;
  life: number;
  hitIds: Set<number>;
}

export interface MuzzleFlash {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  length: number;
  color?: string;
}

export interface SmokeTrailPoint {
  x: number;
  y: number;
  age: number;
}

export interface LingeringSmokeRibbon {
  pts: SmokeTrailPoint[];
  maxAge: number;
  baseWidth: number;
  tint: 'player' | 'enemy';
}

export interface HomingMissile {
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
  isMini?: boolean;
  spWeaponKind?: SpWeaponId;
  pierceShields?: boolean;
  clearsBullets?: boolean;
  splitOnHit?: boolean;
}

export interface EnemyBullet {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  kind: 'tracer' | 'flak' | 'missile' | 'plasma';
  luredByFlareId?: number;
  speed?: number;
  life: number;
  trail?: SmokeTrailPoint[];
  grazed: boolean;
}

export interface Flare {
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

export interface WarningTelegraph {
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
  damage: number;
}

export interface CruiseTelegraph {
  x: number;
  timer: number;
  duration: number;
}

export interface LaserBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  life: number;
  maxLife: number;
  color: string;
  damage: number;
  damageTick: number;
}

export interface CiwsBurst {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
}

export interface DebrisPiece {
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

export interface Particle {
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

export interface CloudInstance {
  x: number;
  y: number;
  scale: number;
  speed: number;
  alpha: number;
  spriteIndex: number;
  layer: 'mid' | 'fore';
  flipX: boolean;
}

export interface PickupEntity {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
}

export interface BurnZone {
  x: number;
  y: number;
  radius: number;
  dps: number;
  life: number;
  maxLife: number;
  tickAccum: number;
}

export interface ElectricArc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface CancelShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  kind: 'merit' | 'overdrive';
  trail: Array<{ x: number; y: number }>;
}

export interface VaporCone {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface EmlBeam {
  x: number;
  y1: number;
  y2: number;
  width: number;
  life: number;
  maxLife: number;
}

export interface EwPulseRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface AlliedStrike {
  x: number;
  y: number;
  vy: number;
  targetY: number;
  life: number;
  detonated: boolean;
}

export interface HazardLane {
  x: number;
  width: number;
  timer: number;
  duration: number;
  activeLife: number;
  struck: boolean;
}

export interface BossDeathCascade {
  x: number;
  y: number;
  width: number;
  height: number;
  spriteKey: EnemySpriteKey;
  dualAce?: boolean;
  timer: number;
  duration: number;
  nextBlastTimer: number;
  blastStep: number;
}

export interface TutorialHint {
  keyBadge: string;
  text: string;
  progress?: string;
}

export interface BossPartState {
  id: string;
  name: string;
  offsetX: number;
  offsetY: number;
  radius: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  isCore?: boolean;
  weaponType: BossPartDef['weaponType'];
  fireTimer: number;
  flash: number;
  smokeTimer: number;
  phaseOffset: number;
  sweepAngle: number;
}

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  spriteKey: EnemySpriteKey;
  bossId?: string;
  codexKey: string;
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
  altFireTimer: number;
  age: number;
  flash: number;
  damageSmokeTimer: number;
  patternSeed: number;
  pattern: SpawnPattern;
  hoverY: number;
  isElite?: boolean;
  dualAce?: boolean;
  isHvt?: boolean;
  hvtTimer?: number;
  hvtMaxTimer?: number;
  hvtName?: string;
  bossPhase: number;
  phase2Threshold: number;
  phase3Threshold?: number;
  bossSpawnedDrones?: boolean;
  stealthAlpha: number;
  revealTimer: number;
  shieldedByAegis: boolean;
  aegisSourceId?: number;
  burnTimer: number;
  burnDps: number;
  stunTimer: number;
  gunshipSweepPhase: number;
  parts?: BossPartState[];
}

export interface LockEntry {
  enemyId: number;
  partId?: string;
  progress: number;
  order: number;
}

export interface ExecuteMarkState {
  enemyId: number;
  partId?: string;
  guaranteedCrit: boolean;
  timer: number;
}

export interface CombatRenderContext {
  mode: GameModeState;
  worldH: number;
  offsetX: number;
  scrollY: number;
  timeSec: number;
  theater: TheaterSpec;
  jetId: JetId;
  livery: LiveryId;
  overdriveId: OverdriveSignatureId;
  overdriveActive: boolean;
  overdriveRatio: number;
  px: number;
  py: number;
  pvx: number;
  pvy: number;
  bankAngle: number;
  hitJitter: number;
  rollProgress: number;
  stealthAlpha: number;
  shieldFlash: number;
  hullFlash: number;
  radarSweepPhase: number;
  ewAuraRadius: number;
  ecmJammed: boolean;
  rwrThreats: Array<{ angle: number; urgency: number }>;
  build: PlayerBuildState;
  settings: UserSettings;
  clouds: CloudInstance[];
  contrailLeft: Array<{ x: number; y: number; alpha: number }>;
  contrailRight: Array<{ x: number; y: number; alpha: number }>;
  cruiseTelegraphs: CruiseTelegraph[];
  warnings: WarningTelegraph[];
  lasers: LaserBeam[];
  burnZones: BurnZone[];
  pickups: PickupEntity[];
  enemies: EnemyEntity[];
  debris: DebrisPiece[];
  lingeringTrails: LingeringSmokeRibbon[];
  missiles: HomingMissile[];
  flares: Flare[];
  playerBullets: PlayerBullet[];
  muzzleFlashes: MuzzleFlash[];
  wingmen: Array<{ x: number; y: number }>;
  shockwaves: ShockwaveRing[];
  electricArcs: ElectricArc[];
  ciwsBursts: CiwsBurst[];
  enemyBullets: EnemyBullet[];
  particles: Particle[];
  locks: LockEntry[];
  executeMark: ExecuteMarkState | null;
  cancelShards: CancelShard[];
  vaporCones: VaporCone[];
  emlBeams: EmlBeam[];
  ewPulseRings: EwPulseRing[];
  alliedStrikes: AlliedStrike[];
  hazardLanes: HazardLane[];
  bossDeathCascade: BossDeathCascade | null;
  styleRank: StyleRank;
  tutorialHint: TutorialHint | null;
  playerHullRatio: number;
  feel: GameFeelController;
  weather: WeatherSystem;
  getBossPartPos: (boss: EnemyEntity, part: BossPartState) => { x: number; y: number };
}
