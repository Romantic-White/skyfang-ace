export type JetId = 'j20' | 'su35' | 'f22' | 'b21';

export type TheaterId = 'ocean' | 'canyon' | 'arctic' | 'stratosphere';

export type EnemySpriteKey = 'interceptor' | 'bomber' | 'ace_fox' | 'dreadnought';

export type BadgeTag =
  | '锁定'
  | '热焰弹'
  | '近防拦截'
  | '擦弹'
  | '护盾'
  | '装甲'
  | '僚机'
  | '电磁脉冲'
  | '穿甲'
  | '齐射'
  | '隐身'
  | '超频'
  | '暴击'
  | '主炮';

export interface JetSpec {
  id: JetId;
  code: string;
  name: string;
  role: string;
  callsign: string;
  accent: string;
  unlockCost: number;
  summary: string;
  traits: string[];
  baseHull: number;
  baseShield: number;
  speed: number;
  hitboxRadius: number;
  cannonDamage: number;
  cannonRate: number; // shots per second
  cannonSpread: number; // barrel count
  piercing: boolean;
  critChance: number;
  maxLocks: number;
  lockSpeed: number; // locks per second
  missileDamage: number;
  flareCooldown: number;
  startingWingmen: number;
  heavyRockets: boolean;
}

export interface BossPartDef {
  id: string;
  name: string;
  offsetX: number;
  offsetY: number;
  radius: number;
  hpRatio: number;
  isCore?: boolean;
  weaponType: 'spread' | 'missile' | 'laser' | 'burst' | 'ace';
}

export interface TheaterSpec {
  id: TheaterId;
  index: number;
  name: string;
  code: string;
  altitude: string;
  weather: string;
  briefing: string;
  palette: {
    baseTop: string;
    baseBottom: string;
    grid: string;
    cloudShadow: string;
    cloudLight: string;
    accent: string;
  };
  boss: {
    id: string;
    name: string;
    codename: string;
    spriteKey: EnemySpriteKey;
    dualAce?: boolean;
    baseHp: number;
    width: number;
    height: number;
    parts: BossPartDef[];
  };
}

export interface UpgradeDef {
  id: string;
  name: string;
  category: 'missile' | 'defense' | 'weapon' | 'drone' | 'overclock';
  rarity: 'standard' | 'tactical' | 'ace' | 'overclock';
  maxStacks: number; // 0 means uncapped (infinite overclock)
  icon: string;
  badges: BadgeTag[];
  description: string;
  effects: string[];
  apply: (state: PlayerBuildState) => void;
}

export interface HangarUpgradeDef {
  id: HangarUpgradeKey;
  name: string;
  icon: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  badge: BadgeTag;
  description: string;
  effects: string[];
  perLevelLabel: (level: number) => string;
}

export type HangarUpgradeKey =
  | 'armor'
  | 'shield'
  | 'firepower'
  | 'radar'
  | 'airdropSlots'
  | 'flareCooldown';

export interface PlayerBuildState {
  maxHull: number;
  maxShield: number;
  shieldRegenRate: number;
  shieldRegenDelay: number;
  moveSpeed: number;
  cannonDamage: number;
  cannonRate: number;
  cannonSpread: number;
  piercingLevel: number;
  critChance: number;
  critMultiplier: number;
  maxLocks: number;
  lockSpeed: number;
  missileDamage: number;
  missileBlastRadius: number;
  missileCluster: number;
  flareCooldown: number;
  flareBlastLevel: number;
  ciwsLevel: number;
  wingmanCount: number;
  empLevel: number;
  grazeRadiusBonus: number;
  grazeChargeBonus: number;
  grazeShieldRestore: number;
  overclockCount: number;
}

export interface EquippedUpgradeEntry {
  id: string;
  name: string;
  count: number;
  rarity: UpgradeDef['rarity'];
  icon: string;
}

export interface AwacsMessage {
  id: number;
  timeText: string;
  sender: string;
  level: 'info' | 'warn' | 'alert' | 'ace';
  text: string;
}

export interface FlightLogEntry {
  id: string;
  dateIso: string;
  jetId: JetId;
  jetName: string;
  score: number;
  wave: number;
  theaterIndex: number;
  theaterName: string;
  kills: number;
  maxCombo: number;
  grazeCount: number;
  durationSec: number;
  clearedCampaign: boolean;
  endlessMode: boolean;
  grade: 'S+' | 'S' | 'A' | 'B' | 'C';
  meritEarned: number;
  upgrades: EquippedUpgradeEntry[];
}

export interface SaveDataV1 {
  version: 1;
  merit: number;
  unlockedJets: JetId[];
  selectedJet: JetId;
  autoSalvo: boolean;
  muted: boolean;
  hangar: Record<HangarUpgradeKey, number>;
  bestScore: number;
  bestWave: number;
  campaignCleared: boolean;
  totalSorties: number;
  totalKills: number;
  flightLogs: FlightLogEntry[];
}

export type GameModeState =
  | 'title'
  | 'playing'
  | 'paused'
  | 'airdrop'
  | 'campaign_clear'
  | 'gameover';

export interface HudSnapshot {
  mode: GameModeState;
  jetId: JetId;
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  shieldRecharging: boolean;
  score: number;
  meritRun: number;
  combo: number;
  maxCombo: number;
  grazeCount: number;
  kills: number;
  overdriveCharge: number; // 0..100
  overdriveActive: boolean;
  locksCount: number;
  maxLocks: number;
  salvoCooldown: number;
  salvoCooldownMax: number;
  flareCooldown: number;
  flareCooldownMax: number;
  ciwsLevel: number;
  wingmanCount: number;
  autoSalvo: boolean;
  theaterIndex: number;
  theaterName: string;
  theaterCode: string;
  waveInTheater: number; // 1..5 (5 is Boss)
  globalWave: number;
  endlessMode: boolean;
  waveProgress: number; // 0..1
  bossActive: boolean;
  bossName: string;
  bossCodename: string;
  bossHpRatio: number;
  bossParts: Array<{ id: string; name: string; hpRatio: number; destroyed: boolean; isCore?: boolean }>;
  equippedUpgrades: EquippedUpgradeEntry[];
  awacsFeed: AwacsMessage[];
  durationSec: number;
  fps: number;
}
