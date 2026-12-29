export type JetId =
  | 'j20'
  | 'su35'
  | 'f22'
  | 'b21'
  | 'j35'
  | 'f15ex'
  | 'yf23'
  | 'adfx01';

export type LiveryId = 'standard' | 'arctic' | 'ace';

export type SpWeaponId =
  | 'aam_std'
  | 'hvaa'
  | 'lagm'
  | 'swarm_pod'
  | 'eml_rail'
  | 'iews_pod';

export type CorridorNodeKind =
  | 'standard'
  | 'ace_intercept'
  | 'black_market'
  | 'tanker_refuel'
  | 'ecm_storm'
  | 'flagship';

export type StyleRank = 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'ACE';

export type TheaterId =
  | 'ocean'
  | 'canyon'
  | 'arctic'
  | 'desert'
  | 'nightcity'
  | 'stratosphere';

export type WeatherType =
  | 'storm'
  | 'canyon_wind'
  | 'blizzard'
  | 'sandstorm'
  | 'night_rain'
  | 'orbital';

export type EnemySpriteKey =
  | 'interceptor'
  | 'bomber'
  | 'ace_fox'
  | 'dreadnought'
  | 'beluga_fortress'
  | 'manticore_gunship'
  | 'night_owl'
  | 'sovereign_orbital'
  | 'ew_jammer'
  | 'gunship'
  | 'stealth_striker'
  | 'supply_transport';

export type EnemyKind =
  | 'interceptor'
  | 'bomber'
  | 'ace_fox'
  | 'drone_swarm'
  | 'ew_jammer'
  | 'gunship'
  | 'cruise_missile'
  | 'aegis_drone'
  | 'stealth_striker'
  | 'supply_transport'
  | 'elite_leader'
  | 'boss';

export type GameModeType = 'campaign' | 'endless' | 'boss_rush' | 'daily';

export type DifficultyId = 'standard' | 'ace' | 'realistic';

export type PickupKind =
  | 'repair'
  | 'shield_cell'
  | 'overdrive_core'
  | 'merit_box'
  | 'rapid_ammo';

export type IconId =
  | 'radar'
  | 'missile'
  | 'flare'
  | 'ciws'
  | 'wingman'
  | 'emp'
  | 'cannon'
  | 'pierce'
  | 'shield'
  | 'armor'
  | 'graze'
  | 'crit'
  | 'overclock'
  | 'stealth'
  | 'synergy'
  | 'flame'
  | 'laser'
  | 'supply'
  | 'reroll'
  | 'medal'
  | 'codex'
  | 'hangar'
  | 'logs'
  | 'save'
  | 'settings'
  | 'sound_on'
  | 'sound_off'
  | 'pause'
  | 'play'
  | 'lock'
  | 'skull'
  | 'bolt'
  | 'crosshair'
  | 'trophy'
  | 'calendar'
  | 'infinity'
  | 'jet'
  | 'warning'
  | 'repair'
  | 'copy'
  | 'download'
  | 'upload'
  | 'folder'
  | 'route'
  | 'shop'
  | 'star';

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
  | '主炮'
  | '电子战'
  | '黑市'
  | '激光'
  | '燃烧'
  | '补给'
  | '协同'
  | '外挂'
  | '觉醒';

export type OverdriveSignatureId =
  | 'phantom_salvo'
  | 'cobra_frenzy'
  | 'rail_sweep'
  | 'carpet_barrage'
  | 'ew_domain'
  | 'missile_storm'
  | 'ghost_bullet_time'
  | 'tls_judgment';

export interface LiverySpec {
  id: LiveryId;
  name: string;
  code: string;
  accent: string;
  filterCss: string;
  canvasTint?: string;
  stripeColor?: string;
  unlockCost: number;
  unlockHint: string;
}

export interface SpWeaponSpec {
  id: SpWeaponId;
  code: string;
  name: string;
  shortName: string;
  role: string;
  icon: IconId;
  unlockCost: number;
  summary: string;
  traits: string[];
  lockCapMult: number; // multiplier on maxLocks (min 1)
  lockSpeedMult: number;
  damageMult: number;
  cooldownMult: number;
  blastRadiusBonus: number;
  speedMult: number;
  projectilesPerLock: number;
  pierceShields?: boolean;
  clearsBulletsOnBlast?: boolean;
  isRailgunBeam?: boolean;
  isEwWave?: boolean;
}

export interface CorridorChoice {
  id: CorridorNodeKind;
  code: string;
  name: string;
  tag: string;
  risk: 'low' | 'medium' | 'high' | 'boss';
  icon: IconId;
  summary: string;
  rewards: string[];
  hazards: string[];
}

export interface FieldShopOffer {
  id: 'field_repair' | 'extra_reroll' | 'extra_module' | 'overdrive_boost';
  name: string;
  cost: number;
  icon: IconId;
  desc: string;
  purchased: boolean;
}

export interface DamageBreakdown {
  cannon: number;
  missile: number;
  wingman: number;
  synergy: number;
  overdrive: number;
}

export interface PilotRankDef {
  level: number;
  code: string;
  title: string;
  minXp: number;
  stars: number; // 1..4
  bars: number; // 1..3
}

export interface JetMasteryBonus {
  level: number; // 1..5
  xp: number;
  nextLevelXp: number;
  speedBonus: number;
  damageBonus: number;
  extraLocks: number;
  overdriveBonus: number;
  unlockedTitle: string;
}

export interface JetSpec {
  id: JetId;
  code: string;
  name: string;
  role: string;
  callsign: string;
  squadron: string;
  accent: string;
  unlockCost: number;
  unlockRequirement?: string;
  summary: string;
  traits: string[];
  stats: {
    mobility: number;
    firepower: number;
    radar: number;
    survival: number;
  };
  overdriveId: OverdriveSignatureId;
  overdriveName: string;
  overdriveDesc: string;
  weaponStyle: 'autocannon' | 'heavy_vulcan' | 'rail_dart' | 'cluster_cannon' | 'ew_pulse' | 'twin_laser' | 'tls_beam';
  baseHull: number;
  baseShield: number;
  speed: number;
  hitboxRadius: number;
  cannonDamage: number;
  cannonRate: number;
  cannonSpread: number;
  piercing: boolean;
  critChance: number;
  maxLocks: number;
  lockSpeed: number;
  missileDamage: number;
  flareCooldown: number;
  startingWingmen: number;
  heavyRockets: boolean;
  ewAuraRadius?: number;
}

export interface BossPartDef {
  id: string;
  name: string;
  offsetX: number;
  offsetY: number;
  radius: number;
  hpRatio: number;
  isCore?: boolean;
  weaponType: 'spread' | 'missile' | 'laser' | 'burst' | 'ace' | 'flak_sweep' | 'ecm' | 'drone_bay' | 'orbital_beam';
}

export interface TheaterSpec {
  id: TheaterId;
  index: number;
  name: string;
  code: string;
  altitude: string;
  weather: string;
  weatherType: WeatherType;
  briefing: string;
  envHazardLabel: string;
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
    phase2Threshold: number;
    phase3Threshold?: number;
    introLine: string;
    phase2Line: string;
    phase3Line?: string;
    defeatLine: string;
    parts: BossPartDef[];
  };
}

export interface UpgradeDef {
  id: string;
  name: string;
  category: 'missile' | 'defense' | 'weapon' | 'drone' | 'ew' | 'blackmarket' | 'overclock';
  rarity: 'standard' | 'tactical' | 'ace' | 'blackmarket' | 'overclock';
  maxStacks: number; // 0 means uncapped
  icon: IconId;
  badges: BadgeTag[];
  description: string;
  effects: string[];
  synergyPartners?: string[];
  apexName?: string;
  apexDesc?: string;
  apply: (state: PlayerBuildState) => void;
}

export interface SynergyDef {
  id: string;
  code: string;
  name: string;
  icon: IconId;
  requires: [string, string];
  summary: string;
  effects: string[];
}

export type HangarUpgradeKey =
  | 'armor'
  | 'shield'
  | 'firepower'
  | 'radar'
  | 'airdropSlots'
  | 'flareCooldown'
  | 'rerolls'
  | 'supplyLuck'
  | 'overdriveDur'
  | 'meritBoost';

export interface HangarUpgradeDef {
  id: HangarUpgradeKey;
  name: string;
  icon: IconId;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  badge: BadgeTag;
  description: string;
  effects: string[];
  perLevelLabel: (level: number) => string;
}

export interface MedalDef {
  id: string;
  code: string;
  name: string;
  icon: IconId;
  tier: 'bronze' | 'silver' | 'gold' | 'ace';
  description: string;
  meritReward: number;
  liveryUnlock?: { jetId: JetId; livery: LiveryId };
}

export interface DailyModifierDef {
  id: string;
  code: string;
  name: string;
  kind: 'buff' | 'hazard' | 'mixed';
  description: string;
}

export interface DailyBriefing {
  dateKey: string;
  seed: number;
  operationCode: string;
  theaterOrder: TheaterId[];
  modifiers: DailyModifierDef[];
  bonusMerit: number;
}

export interface CodexEnemyEntry {
  kind: EnemyKind;
  spriteKey: EnemySpriteKey;
  code: string;
  name: string;
  classification: string;
  threat: 1 | 2 | 3 | 4 | 5;
  summary: string;
  tactics: string;
  isBoss?: boolean;
  bossId?: string;
}

export interface PlayerBuildState {
  maxHull: number;
  maxShield: number;
  shieldRegenRate: number;
  shieldRegenDelay: number;
  moveSpeed: number;
  cannonDamage: number;
  cannonRate: number;
  cannonSpread: number;
  flankCannons: number;
  piercingLevel: number;
  critChance: number;
  critMultiplier: number;
  maxLocks: number;
  lockSpeed: number;
  missileDamage: number;
  missileBlastRadius: number;
  missileCluster: number;
  missileSalvoBonus: number;
  incendiaryLevel: number;
  flareCooldown: number;
  flareBlastLevel: number;
  ciwsLevel: number;
  wingmanCount: number;
  wingmanDamageMult: number;
  empLevel: number;
  ewSlowRadius: number;
  ewJamResist: number;
  grazeRadiusBonus: number;
  grazeChargeBonus: number;
  grazeShieldRestore: number;
  overdriveDuration: number;
  overdriveChargeMult: number;
  nanobotHealPerWave: number;
  supplyMagnetRadius: number;
  supplyDropMult: number;
  meritMult: number;
  glassCannonStacks: number;
  stealthDodgeChance: number;
  executeMarkLevel: number;
  damageReduction: number;
  overclockCount: number;
  spWeaponDamageBonus: number;
  spWeaponCooldownMult: number;
  styleGainMult: number;
  cancelShardMult: number;
  activeSynergies: string[];
  apexUpgrades: string[];
}

export interface EquippedUpgradeEntry {
  id: string;
  name: string;
  count: number;
  rarity: UpgradeDef['rarity'];
  icon: IconId;
  apex?: boolean;
}

export interface AwacsMessage {
  id: number;
  timeText: string;
  sender: string;
  channel: string;
  level: 'info' | 'warn' | 'alert' | 'ace' | 'enemy' | 'synergy';
  text: string;
}

export interface FlightLogEntry {
  id: string;
  dateIso: string;
  jetId: JetId;
  jetName: string;
  livery?: LiveryId;
  spWeaponId?: SpWeaponId;
  gameMode?: GameModeType;
  difficulty?: DifficultyId;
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
  maxStyleRank?: StyleRank;
  meritEarned: number;
  upgrades: EquippedUpgradeEntry[];
  synergies?: string[];
  medalsEarned?: string[];
  damageBreakdown?: DamageBreakdown;
  pilotRankCode?: string;
}

export interface UserSettings {
  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  radioVolume: number; // 0..1
  shakeStrength: number; // 0..1
  reduceFlashing: boolean;
  showDamageNumbers: boolean;
  showHudTapes: boolean;
}

export interface SaveDataV1 {
  version: 1;
  merit: number;
  unlockedJets: JetId[];
  selectedJet: JetId;
  selectedLiveries: Partial<Record<JetId, LiveryId>>;
  unlockedLiveries: string[];
  selectedSpWeapon: SpWeaponId;
  unlockedSpWeapons: SpWeaponId[];
  pilotXp: number;
  jetMasteryXp: Partial<Record<JetId, number>>;
  tutorialDone: boolean;
  autoSalvo: boolean;
  muted: boolean;
  difficulty: DifficultyId;
  gameMode: GameModeType;
  hangar: Record<HangarUpgradeKey, number>;
  bestScore: number;
  bestWave: number;
  bestBossRushSec: number;
  campaignCleared: boolean;
  bossRushCleared: boolean;
  totalSorties: number;
  totalKills: number;
  totalGrazes: number;
  totalBossKills: number;
  unlockedMedals: string[];
  codexKills: Record<string, number>;
  dailyClearedDates: string[];
  settings: UserSettings;
  flightLogs: FlightLogEntry[];
}

export type SaveData = SaveDataV1;

export type GameModeState =
  | 'title'
  | 'playing'
  | 'paused'
  | 'airdrop'
  | 'campaign_clear'
  | 'gameover';

export interface HudSnapshot {
  mode: GameModeState;
  gameMode: GameModeType;
  difficulty: DifficultyId;
  jetId: JetId;
  livery: LiveryId;
  spWeaponId: SpWeaponId;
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
  styleRank: StyleRank;
  styleProgress: number; // 0..1 within current tier
  styleMult: number; // 1.0..3.5
  overdriveCharge: number;
  overdriveActive: boolean;
  overdriveName: string;
  locksCount: number;
  maxLocks: number;
  salvoCooldown: number;
  salvoCooldownMax: number;
  flareCooldown: number;
  flareCooldownMax: number;
  ciwsLevel: number;
  wingmanCount: number;
  autoSalvo: boolean;
  ecmJammed: boolean;
  rwrThreatCount: number;
  rerollsLeft: number;
  corridorKind: CorridorNodeKind;
  theaterIndex: number;
  theaterName: string;
  theaterCode: string;
  theaterAltitude: string;
  waveInTheater: number;
  globalWave: number;
  endlessMode: boolean;
  waveProgress: number;
  bossActive: boolean;
  bossName: string;
  bossCodename: string;
  bossPhase: number;
  bossHpRatio: number;
  bossParts: Array<{ id: string; name: string; hpRatio: number; destroyed: boolean; isCore?: boolean }>;
  hvtActive: boolean;
  hvtName: string;
  hvtTimeLeft: number;
  hvtHpRatio: number;
  equippedUpgrades: EquippedUpgradeEntry[];
  activeSynergies: string[];
  apexUpgrades: string[];
  awacsFeed: AwacsMessage[];
  durationSec: number;
  fps: number;
  dailyCode?: string;
}

export interface RunMedalContext {
  clearedCampaign: boolean;
  gameMode: GameModeType;
  difficulty: DifficultyId;
  jetId: JetId;
  spWeaponId: SpWeaponId;
  score: number;
  wave: number;
  kills: number;
  maxCombo: number;
  grazeCount: number;
  durationSec: number;
  bossKillsInRun: number;
  flawlessBossKilled: boolean;
  synergiesCount: number;
  overclocksCount: number;
  apexCount: number;
  maxStyleRank: StyleRank;
  cancelShardsCollected: number;
  hvtKillsInRun: number;
  blackMarketEntered: boolean;
  theatersCleared: TheaterId[];
  save: SaveDataV1;
}
