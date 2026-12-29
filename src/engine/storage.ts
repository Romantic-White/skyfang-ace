import type {
  DamageBreakdown,
  DifficultyId,
  EquippedUpgradeEntry,
  FlightLogEntry,
  GameModeType,
  HangarUpgradeKey,
  IconId,
  JetId,
  LiveryId,
  SaveDataV1,
  SpWeaponId,
  StyleRank,
  UpgradeDef,
  UserSettings,
} from '../types';
import { HANGAR_UPGRADES } from '../data/hangar';
import { JET_ORDER, JET_SPECS, LIVERY_ORDER, getLiveryKey } from '../data/jets';
import { MEDALS } from '../data/medals';
import { getJetMastery } from '../data/ranks';
import { SP_WEAPON_ORDER } from '../data/spWeapons';
import { THEATERS } from '../data/theaters';
import { AIRDROP_UPGRADES } from '../data/upgrades';

const STORAGE_KEY = 'skyfang_ace_save_v1';
export const SAVE_PREFIX = 'SKYFANG1:';
export const SAVE_V2_PREFIX = 'SKYFANG2:';
const SAVE_SALT = 'SKYFANG_ACE_V010_RW_CHECKSUM';
const SAVE_V2_SALT = 'skyfang-ace:v2:';
const MAX_LOGS = 50;
const MAX_DAILY_DATES = 180;

const VALID_DIFFICULTIES: readonly DifficultyId[] = ['standard', 'ace', 'realistic'];
const VALID_GAME_MODES: readonly GameModeType[] = ['campaign', 'endless', 'boss_rush', 'daily'];
const VALID_GRADES: readonly FlightLogEntry['grade'][] = ['S+', 'S', 'A', 'B', 'C'];
const VALID_STYLE_RANKS: readonly StyleRank[] = ['D', 'C', 'B', 'A', 'S', 'SS', 'ACE'];
const VALID_RARITIES: readonly UpgradeDef['rarity'][] = [
  'standard',
  'tactical',
  'ace',
  'blackmarket',
  'overclock',
];

const VALID_ICONS: ReadonlySet<IconId> = new Set<IconId>([
  'radar',
  'missile',
  'flare',
  'ciws',
  'wingman',
  'emp',
  'cannon',
  'pierce',
  'shield',
  'armor',
  'graze',
  'crit',
  'overclock',
  'stealth',
  'synergy',
  'flame',
  'laser',
  'supply',
  'reroll',
  'medal',
  'codex',
  'hangar',
  'logs',
  'save',
  'settings',
  'sound_on',
  'sound_off',
  'pause',
  'play',
  'lock',
  'skull',
  'bolt',
  'crosshair',
  'trophy',
  'calendar',
  'infinity',
  'jet',
  'warning',
  'repair',
  'copy',
  'download',
  'upload',
  'folder',
  'route',
  'shop',
  'star',
]);

const UPGRADE_CATALOG = new Map<string, UpgradeDef>(
  AIRDROP_UPGRADES.map((u) => [u.id, u]),
);

const MEDAL_CATALOG = new Map(MEDALS.map((m) => [m.id, m]));

export interface FlightLogRecordExtras {
  bossKillsInRun?: number;
  codexKillsDelta?: Record<string, number>;
  newMedals?: string[];
  newLiveries?: string[];
  dailyClearedDate?: string;
  bossRushCleared?: boolean;
  bossRushDurationSec?: number;
  medalBonusMerit?: number;
  pilotXpEarned?: number;
  jetMasteryXpEarned?: number;
  tutorialDone?: boolean;
}

export function createDefaultSettings(): UserSettings {
  return {
    masterVolume: 0.8,
    musicVolume: 0.55,
    sfxVolume: 0.85,
    radioVolume: 0.75,
    shakeStrength: 0.85,
    reduceFlashing: false,
    showDamageNumbers: true,
    showHudTapes: true,
  };
}

export function createDefaultSave(): SaveDataV1 {
  return {
    version: 1,
    merit: 0,
    unlockedJets: ['j20'],
    selectedJet: 'j20',
    selectedLiveries: {},
    unlockedLiveries: [],
    selectedSpWeapon: 'aam_std',
    unlockedSpWeapons: ['aam_std'],
    pilotXp: 0,
    jetMasteryXp: {},
    tutorialDone: false,
    autoSalvo: false,
    muted: false,
    difficulty: 'standard',
    gameMode: 'campaign',
    hangar: {
      armor: 0,
      shield: 0,
      firepower: 0,
      radar: 0,
      airdropSlots: 0,
      flareCooldown: 0,
      rerolls: 0,
      supplyLuck: 0,
      overdriveDur: 0,
      meritBoost: 0,
    },
    bestScore: 0,
    bestWave: 0,
    bestBossRushSec: 0,
    campaignCleared: false,
    bossRushCleared: false,
    totalSorties: 0,
    totalKills: 0,
    totalGrazes: 0,
    totalBossKills: 0,
    unlockedMedals: [],
    codexKills: {},
    dailyClearedDates: [],
    settings: createDefaultSettings(),
    flightLogs: [],
  };
}

function toNonNegInt(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.max(0, Math.floor(num)) : 0;
}

function clampUnit(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(1, Math.round(num * 1000) / 1000));
}

function isValidDateKey(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isValidLiveryKey(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const idx = val.indexOf(':');
  if (idx <= 0) return false;
  const jetId = val.slice(0, idx) as JetId;
  const liveryId = val.slice(idx + 1) as LiveryId;
  return JET_ORDER.includes(jetId) && LIVERY_ORDER.includes(liveryId);
}

function sanitizeIcon(val: unknown, upgradeId: string): IconId {
  if (typeof val === 'string' && VALID_ICONS.has(val as IconId)) {
    return val as IconId;
  }
  return UPGRADE_CATALOG.get(upgradeId)?.icon ?? 'bolt';
}

function sanitizeRarity(val: unknown, upgradeId: string): UpgradeDef['rarity'] {
  if (typeof val === 'string' && VALID_RARITIES.includes(val as UpgradeDef['rarity'])) {
    return val as UpgradeDef['rarity'];
  }
  return UPGRADE_CATALOG.get(upgradeId)?.rarity ?? 'standard';
}

function sanitizeSettings(raw: unknown): UserSettings {
  const def = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Record<string, unknown>;
  return {
    masterVolume: clampUnit(obj.masterVolume, def.masterVolume),
    musicVolume: clampUnit(obj.musicVolume, def.musicVolume),
    sfxVolume: clampUnit(obj.sfxVolume, def.sfxVolume),
    radioVolume: clampUnit(obj.radioVolume, def.radioVolume),
    shakeStrength: clampUnit(obj.shakeStrength, def.shakeStrength),
    reduceFlashing: typeof obj.reduceFlashing === 'boolean' ? obj.reduceFlashing : def.reduceFlashing,
    showDamageNumbers:
      typeof obj.showDamageNumbers === 'boolean' ? obj.showDamageNumbers : def.showDamageNumbers,
    showHudTapes: typeof obj.showHudTapes === 'boolean' ? obj.showHudTapes : def.showHudTapes,
  };
}

function sanitizeDamageBreakdown(raw: unknown): DamageBreakdown | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  if (Array.isArray(raw)) {
    if (raw.length < 5) return undefined;
    const nums = raw.slice(0, 5).map((v) => Number(v));
    if (!nums.every((n) => Number.isFinite(n))) return undefined;
    return {
      cannon: Math.max(0, Math.floor(nums[0])),
      missile: Math.max(0, Math.floor(nums[1])),
      wingman: Math.max(0, Math.floor(nums[2])),
      synergy: Math.max(0, Math.floor(nums[3])),
      overdrive: Math.max(0, Math.floor(nums[4])),
    };
  }
  const obj = raw as Record<string, unknown>;
  const keys: Array<keyof DamageBreakdown> = [
    'cannon',
    'missile',
    'wingman',
    'synergy',
    'overdrive',
  ];
  let hasAnyNumeric = false;
  const result: DamageBreakdown = {
    cannon: 0,
    missile: 0,
    wingman: 0,
    synergy: 0,
    overdrive: 0,
  };
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      hasAnyNumeric = true;
      result[key] = Math.max(0, Math.floor(val));
    }
  }
  return hasAnyNumeric ? result : undefined;
}

function sanitizeFlightLogEntry(raw: unknown): FlightLogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  if (typeof e.score !== 'number' || !Number.isFinite(e.score)) return null;

  const jetId: JetId = JET_ORDER.includes(e.jetId as JetId) ? (e.jetId as JetId) : 'j20';
  const jetSpec = JET_SPECS[jetId];
  const theaterIndex = Math.max(0, Math.floor(Number(e.theaterIndex) || 0));
  const grade: FlightLogEntry['grade'] = VALID_GRADES.includes(e.grade as FlightLogEntry['grade'])
    ? (e.grade as FlightLogEntry['grade'])
    : 'C';

  const upgrades: EquippedUpgradeEntry[] = [];
  if (Array.isArray(e.upgrades)) {
    for (const item of e.upgrades) {
      if (!item || typeof item !== 'object') continue;
      const u = item as Record<string, unknown>;
      if (typeof u.id !== 'string' || !u.id) continue;
      const def = UPGRADE_CATALOG.get(u.id);
      const cleanUpgrade: EquippedUpgradeEntry = {
        id: u.id,
        name: typeof u.name === 'string' && u.name ? u.name : (def?.name ?? u.id),
        count: Math.max(1, Math.floor(Number(u.count) || 1)),
        rarity: sanitizeRarity(u.rarity, u.id),
        icon: sanitizeIcon(u.icon, u.id),
      };
      if (u.apex === true) cleanUpgrade.apex = true;
      upgrades.push(cleanUpgrade);
    }
  }

  const entry: FlightLogEntry = {
    id: typeof e.id === 'string' && e.id ? e.id : `log_${Date.now()}`,
    dateIso: typeof e.dateIso === 'string' && e.dateIso ? e.dateIso : new Date().toISOString(),
    jetId,
    jetName:
      typeof e.jetName === 'string' && e.jetName
        ? e.jetName
        : `${jetSpec.code} ${jetSpec.name}`,
    score: Math.max(0, Math.floor(e.score)),
    wave: Math.max(1, Math.floor(Number(e.wave) || 1)),
    theaterIndex,
    theaterName:
      typeof e.theaterName === 'string' && e.theaterName
        ? e.theaterName
        : (THEATERS[theaterIndex]?.name ?? THEATERS[0].name),
    kills: Math.max(0, Math.floor(Number(e.kills) || 0)),
    maxCombo: Math.max(0, Math.floor(Number(e.maxCombo) || 0)),
    grazeCount: Math.max(0, Math.floor(Number(e.grazeCount) || 0)),
    durationSec: Math.max(0, Number(e.durationSec) || 0),
    clearedCampaign: Boolean(e.clearedCampaign),
    endlessMode: Boolean(e.endlessMode),
    grade,
    meritEarned: Math.max(0, Math.floor(Number(e.meritEarned) || 0)),
    upgrades,
  };

  if (typeof e.livery === 'string' && LIVERY_ORDER.includes(e.livery as LiveryId)) {
    entry.livery = e.livery as LiveryId;
  }
  if (typeof e.spWeaponId === 'string' && SP_WEAPON_ORDER.includes(e.spWeaponId as SpWeaponId)) {
    entry.spWeaponId = e.spWeaponId as SpWeaponId;
  }
  if (typeof e.gameMode === 'string' && VALID_GAME_MODES.includes(e.gameMode as GameModeType)) {
    entry.gameMode = e.gameMode as GameModeType;
  }
  if (typeof e.difficulty === 'string' && VALID_DIFFICULTIES.includes(e.difficulty as DifficultyId)) {
    entry.difficulty = e.difficulty as DifficultyId;
  }
  if (typeof e.maxStyleRank === 'string' && VALID_STYLE_RANKS.includes(e.maxStyleRank as StyleRank)) {
    entry.maxStyleRank = e.maxStyleRank as StyleRank;
  }
  const cleanBreakdown = sanitizeDamageBreakdown(e.damageBreakdown);
  if (cleanBreakdown) {
    entry.damageBreakdown = cleanBreakdown;
  }
  if (typeof e.pilotRankCode === 'string') {
    const trimmedCode = e.pilotRankCode.trim();
    if (trimmedCode.length > 0) {
      entry.pilotRankCode = trimmedCode.slice(0, 32);
    }
  }
  if (Array.isArray(e.synergies)) {
    const cleanSynergies = Array.from(
      new Set(e.synergies.filter((s): s is string => typeof s === 'string' && s.length > 0)),
    );
    if (cleanSynergies.length > 0) entry.synergies = cleanSynergies;
  }
  if (Array.isArray(e.medalsEarned)) {
    const cleanMedals = Array.from(
      new Set(e.medalsEarned.filter((m): m is string => typeof m === 'string' && m.length > 0)),
    );
    if (cleanMedals.length > 0) entry.medalsEarned = cleanMedals;
  }

  return entry;
}

function fnv1a32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

function fnv1a32Lower(input: string): string {
  return fnv1a32(input).toLowerCase();
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64Utf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  const chunkSize = 0x4000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    let chunkStr = '';
    for (let j = 0; j < slice.length; j++) {
      chunkStr += String.fromCharCode(slice[j]);
    }
    parts.push(chunkStr);
  }
  return btoa(parts.join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const clean = b64url.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9\-_]+={0,2}$/.test(clean)) {
    throw new Error('Invalid Base64URL characters');
  }
  let base64 = clean.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4;
  if (pad === 1) {
    throw new Error('Invalid Base64URL length');
  }
  if (pad > 0) {
    base64 += '='.repeat(4 - pad);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function supportsDeflateRaw(): boolean {
  return (
    typeof CompressionStream === 'function' &&
    typeof DecompressionStream === 'function'
  );
}

async function compressDeflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const writePromise = writer.write(copy).then(() => writer.close());
  const reader = cs.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function decompressDeflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const writePromise = writer
    .write(copy)
    .then(() => writer.close())
    .catch(() => undefined);
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

type SlimUpgrade =
  | [string, number]
  | [string, number, 1]
  | [string, number, string, UpgradeDef['rarity'], string]
  | [string, number, string, UpgradeDef['rarity'], string, 1];

interface SlimFlightLog {
  id: string;
  d: number | string;
  j: JetId;
  jn?: string;
  lv?: LiveryId;
  sw?: SpWeaponId;
  gm?: GameModeType;
  df?: DifficultyId;
  s: number;
  w: number;
  ti: number;
  tn?: string;
  k: number;
  mc: number;
  gz: number;
  dur: number;
  cc?: 1;
  em?: 1;
  g: FlightLogEntry['grade'];
  sr?: StyleRank;
  me: number;
  u?: SlimUpgrade[];
  sy?: string[];
  md?: string[];
  db?: [number, number, number, number, number];
  pr?: string;
}

interface SlimSettings {
  mv?: number;
  uv?: number;
  sv?: number;
  rv?: number;
  sh?: number;
  rf?: 0 | 1;
  dn?: 0 | 1;
  ht?: 0 | 1;
}

interface SlimSkyfangV2 {
  v: 2;
  m?: number;
  uj?: JetId[];
  sj?: JetId;
  sl?: Partial<Record<JetId, LiveryId>>;
  ul?: string[];
  sw?: SpWeaponId;
  usw?: SpWeaponId[];
  px?: number;
  jmx?: Partial<Record<JetId, number>>;
  td?: 1;
  as?: 1;
  mu?: 1;
  df?: DifficultyId;
  gm?: GameModeType;
  h?: Record<string, number>;
  bs?: number;
  bw?: number;
  bbr?: number;
  cc?: 1;
  brc?: 1;
  ts?: number;
  tk?: number;
  tg?: number;
  tbk?: number;
  um?: string[];
  ck?: Record<string, number>;
  dc?: string[];
  st?: SlimSettings;
  fl?: SlimFlightLog[];
}

function slimSaveForV2(save: SaveDataV1): SlimSkyfangV2 {
  const slim: SlimSkyfangV2 = { v: 2 };
  if (save.merit > 0) slim.m = save.merit;
  if (!(save.unlockedJets.length === 1 && save.unlockedJets[0] === 'j20')) {
    slim.uj = save.unlockedJets;
  }
  if (save.selectedJet !== 'j20') slim.sj = save.selectedJet;

  const sl: Partial<Record<JetId, LiveryId>> = {};
  for (const [k, v] of Object.entries(save.selectedLiveries)) {
    if (v && v !== 'standard') sl[k as JetId] = v;
  }
  if (Object.keys(sl).length > 0) slim.sl = sl;
  if (save.unlockedLiveries.length > 0) slim.ul = save.unlockedLiveries;

  if (save.selectedSpWeapon !== 'aam_std') slim.sw = save.selectedSpWeapon;
  if (!(save.unlockedSpWeapons.length === 1 && save.unlockedSpWeapons[0] === 'aam_std')) {
    slim.usw = save.unlockedSpWeapons;
  }
  if (save.pilotXp > 0) slim.px = Math.floor(save.pilotXp);

  const jmx: Partial<Record<JetId, number>> = {};
  for (const [k, xp] of Object.entries(save.jetMasteryXp)) {
    if (typeof xp === 'number' && xp > 0) jmx[k as JetId] = Math.floor(xp);
  }
  if (Object.keys(jmx).length > 0) slim.jmx = jmx;
  if (save.tutorialDone) slim.td = 1;

  if (save.autoSalvo) slim.as = 1;
  if (save.muted) slim.mu = 1;
  if (save.difficulty !== 'standard') slim.df = save.difficulty;
  if (save.gameMode !== 'campaign') slim.gm = save.gameMode;

  const h: Record<string, number> = {};
  for (const [k, lv] of Object.entries(save.hangar)) {
    if (typeof lv === 'number' && lv > 0) h[k] = lv;
  }
  if (Object.keys(h).length > 0) slim.h = h;

  if (save.bestScore > 0) slim.bs = save.bestScore;
  if (save.bestWave > 0) slim.bw = save.bestWave;
  if (save.bestBossRushSec > 0) slim.bbr = Math.round(save.bestBossRushSec * 100) / 100;
  if (save.campaignCleared) slim.cc = 1;
  if (save.bossRushCleared) slim.brc = 1;
  if (save.totalSorties > 0) slim.ts = save.totalSorties;
  if (save.totalKills > 0) slim.tk = save.totalKills;
  if (save.totalGrazes > 0) slim.tg = save.totalGrazes;
  if (save.totalBossKills > 0) slim.tbk = save.totalBossKills;
  if (save.unlockedMedals.length > 0) slim.um = save.unlockedMedals;

  const ck: Record<string, number> = {};
  for (const [k, count] of Object.entries(save.codexKills)) {
    if (typeof count === 'number' && count > 0) ck[k] = Math.floor(count);
  }
  if (Object.keys(ck).length > 0) slim.ck = ck;
  if (save.dailyClearedDates.length > 0) slim.dc = save.dailyClearedDates;

  const defSettings = createDefaultSettings();
  const st: SlimSettings = {};
  if (save.settings.masterVolume !== defSettings.masterVolume) st.mv = save.settings.masterVolume;
  if (save.settings.musicVolume !== defSettings.musicVolume) st.uv = save.settings.musicVolume;
  if (save.settings.sfxVolume !== defSettings.sfxVolume) st.sv = save.settings.sfxVolume;
  if (save.settings.radioVolume !== defSettings.radioVolume) st.rv = save.settings.radioVolume;
  if (save.settings.shakeStrength !== defSettings.shakeStrength) st.sh = save.settings.shakeStrength;
  if (save.settings.reduceFlashing !== defSettings.reduceFlashing) {
    st.rf = save.settings.reduceFlashing ? 1 : 0;
  }
  if (save.settings.showDamageNumbers !== defSettings.showDamageNumbers) {
    st.dn = save.settings.showDamageNumbers ? 1 : 0;
  }
  if (save.settings.showHudTapes !== defSettings.showHudTapes) {
    st.ht = save.settings.showHudTapes ? 1 : 0;
  }
  if (Object.keys(st).length > 0) slim.st = st;

  if (save.flightLogs.length > 0) {
    slim.fl = save.flightLogs.map((log): SlimFlightLog => {
      const parsedMs = Date.parse(log.dateIso);
      const compactDate =
        !Number.isNaN(parsedMs) && new Date(parsedMs).toISOString() === log.dateIso
          ? parsedMs
          : log.dateIso;
      const jetSpec = JET_SPECS[log.jetId];
      const defaultJetName = jetSpec ? `${jetSpec.code} ${jetSpec.name}` : '';
      const defaultTheaterName = THEATERS[log.theaterIndex]?.name ?? '';

      const slLog: SlimFlightLog = {
        id: log.id,
        d: compactDate,
        j: log.jetId,
        s: log.score,
        w: log.wave,
        ti: log.theaterIndex,
        k: log.kills,
        mc: log.maxCombo,
        gz: log.grazeCount,
        dur: log.durationSec,
        g: log.grade,
        me: log.meritEarned,
      };
      if (log.jetName !== defaultJetName) slLog.jn = log.jetName;
      if (log.theaterName !== defaultTheaterName) slLog.tn = log.theaterName;
      if (log.livery && log.livery !== 'standard') slLog.lv = log.livery;
      if (log.spWeaponId) slLog.sw = log.spWeaponId;
      if (log.gameMode && log.gameMode !== 'campaign') slLog.gm = log.gameMode;
      if (log.difficulty && log.difficulty !== 'standard') slLog.df = log.difficulty;
      if (log.clearedCampaign) slLog.cc = 1;
      if (log.endlessMode) slLog.em = 1;
      if (log.maxStyleRank) slLog.sr = log.maxStyleRank;
      if (log.upgrades.length > 0) {
        slLog.u = log.upgrades.map((u): SlimUpgrade => {
          const def = UPGRADE_CATALOG.get(u.id);
          const matchesCatalog =
            def && def.name === u.name && def.rarity === u.rarity && def.icon === u.icon;
          if (matchesCatalog) {
            return u.apex ? [u.id, u.count, 1] : [u.id, u.count];
          }
          return u.apex
            ? [u.id, u.count, u.name, u.rarity, u.icon, 1]
            : [u.id, u.count, u.name, u.rarity, u.icon];
        });
      }
      if (log.synergies && log.synergies.length > 0) slLog.sy = log.synergies;
      if (log.medalsEarned && log.medalsEarned.length > 0) slLog.md = log.medalsEarned;
      if (log.damageBreakdown) {
        slLog.db = [
          toNonNegInt(log.damageBreakdown.cannon),
          toNonNegInt(log.damageBreakdown.missile),
          toNonNegInt(log.damageBreakdown.wingman),
          toNonNegInt(log.damageBreakdown.synergy),
          toNonNegInt(log.damageBreakdown.overdrive),
        ];
      }
      if (log.pilotRankCode) slLog.pr = log.pilotRankCode;
      return slLog;
    });
  }

  return slim;
}

function expandV2Save(raw: unknown): SaveDataV1 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const s = raw as Partial<SlimSkyfangV2>;
  if (s.v !== 2) return null;

  const flightLogs: FlightLogEntry[] = [];
  if (Array.isArray(s.fl)) {
    for (const item of s.fl) {
      if (!item || typeof item !== 'object') continue;
      const jetId: JetId = JET_ORDER.includes(item.j as JetId) ? (item.j as JetId) : 'j20';
      const jetSpec = JET_SPECS[jetId];
      const theaterIdx = Math.max(0, Math.floor(Number(item.ti) || 0));
      const dateIso =
        typeof item.d === 'number' && Number.isFinite(item.d)
          ? new Date(item.d).toISOString()
          : typeof item.d === 'string'
            ? item.d
            : new Date().toISOString();

      const upgrades: EquippedUpgradeEntry[] = [];
      if (Array.isArray(item.u)) {
        for (const su of item.u) {
          if (!Array.isArray(su) || typeof su[0] !== 'string' || typeof su[1] !== 'number') {
            continue;
          }
          const def = UPGRADE_CATALOG.get(su[0]);
          const hasCustomMeta = typeof su[2] === 'string';
          const expandedUpgrade: EquippedUpgradeEntry = {
            id: su[0],
            count: Math.max(1, Math.floor(su[1])),
            name: hasCustomMeta ? (su[2] as string) : (def?.name ?? su[0]),
            rarity: sanitizeRarity(hasCustomMeta ? su[3] : undefined, su[0]),
            icon: sanitizeIcon(hasCustomMeta ? su[4] : undefined, su[0]),
          };
          if (su[2] === 1 || su[5] === 1) {
            expandedUpgrade.apex = true;
          }
          upgrades.push(expandedUpgrade);
        }
      }

      const logEntry: FlightLogEntry = {
        id: String(item.id ?? ''),
        dateIso,
        jetId,
        jetName: typeof item.jn === 'string' ? item.jn : `${jetSpec.code} ${jetSpec.name}`,
        score: Math.max(0, Math.floor(Number(item.s) || 0)),
        wave: Math.max(1, Math.floor(Number(item.w) || 1)),
        theaterIndex: theaterIdx,
        theaterName:
          typeof item.tn === 'string'
            ? item.tn
            : (THEATERS[theaterIdx]?.name ?? THEATERS[0].name),
        kills: Math.max(0, Math.floor(Number(item.k) || 0)),
        maxCombo: Math.max(0, Math.floor(Number(item.mc) || 0)),
        grazeCount: Math.max(0, Math.floor(Number(item.gz) || 0)),
        durationSec: Math.max(0, Number(item.dur) || 0),
        clearedCampaign: item.cc === 1,
        endlessMode: item.em === 1,
        grade: VALID_GRADES.includes(item.g as FlightLogEntry['grade']) ? item.g : 'C',
        meritEarned: Math.max(0, Math.floor(Number(item.me) || 0)),
        upgrades,
      };

      if (item.lv) logEntry.livery = item.lv;
      if (item.sw) logEntry.spWeaponId = item.sw;
      if (item.gm) logEntry.gameMode = item.gm;
      if (item.df) logEntry.difficulty = item.df;
      if (item.sr) logEntry.maxStyleRank = item.sr;
      if (Array.isArray(item.sy) && item.sy.length > 0) logEntry.synergies = item.sy;
      if (Array.isArray(item.md) && item.md.length > 0) logEntry.medalsEarned = item.md;
      const expandedBreakdown = sanitizeDamageBreakdown(item.db);
      if (expandedBreakdown) logEntry.damageBreakdown = expandedBreakdown;
      if (typeof item.pr === 'string' && item.pr.trim().length > 0) {
        logEntry.pilotRankCode = item.pr.trim();
      }

      flightLogs.push(logEntry);
    }
  }

  const defSettings = createDefaultSettings();
  const st = s.st;
  const expandedSettings: UserSettings = {
    masterVolume: st?.mv ?? defSettings.masterVolume,
    musicVolume: st?.uv ?? defSettings.musicVolume,
    sfxVolume: st?.sv ?? defSettings.sfxVolume,
    radioVolume: st?.rv ?? defSettings.radioVolume,
    shakeStrength: st?.sh ?? defSettings.shakeStrength,
    reduceFlashing: st?.rf !== undefined ? st.rf === 1 : defSettings.reduceFlashing,
    showDamageNumbers: st?.dn !== undefined ? st.dn === 1 : defSettings.showDamageNumbers,
    showHudTapes: st?.ht !== undefined ? st.ht === 1 : defSettings.showHudTapes,
  };

  return sanitizeSave({
    version: 1,
    merit: s.m ?? 0,
    unlockedJets: s.uj ?? ['j20'],
    selectedJet: s.sj ?? 'j20',
    selectedLiveries: s.sl ?? {},
    unlockedLiveries: s.ul ?? [],
    selectedSpWeapon: s.sw ?? 'aam_std',
    unlockedSpWeapons: s.usw ?? ['aam_std'],
    pilotXp: s.px ?? 0,
    jetMasteryXp: s.jmx ?? {},
    tutorialDone: s.td === 1,
    autoSalvo: s.as === 1,
    muted: s.mu === 1,
    difficulty: s.df ?? 'standard',
    gameMode: s.gm ?? 'campaign',
    hangar: s.h ?? {},
    bestScore: s.bs ?? 0,
    bestWave: s.bw ?? 0,
    bestBossRushSec: s.bbr ?? 0,
    campaignCleared: s.cc === 1,
    bossRushCleared: s.brc === 1,
    totalSorties: s.ts ?? 0,
    totalKills: s.tk ?? 0,
    totalGrazes: s.tg ?? 0,
    totalBossKills: s.tbk ?? 0,
    unlockedMedals: s.um ?? [],
    codexKills: s.ck ?? {},
    dailyClearedDates: s.dc ?? [],
    settings: expandedSettings,
    flightLogs,
  });
}

function sanitizeSave(raw: unknown): SaveDataV1 {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Record<string, unknown>;

  const unlocked: JetId[] = Array.isArray(obj.unlockedJets)
    ? obj.unlockedJets.filter((x): x is JetId => JET_ORDER.includes(x as JetId))
    : ['j20'];
  if (!unlocked.includes('j20')) unlocked.unshift('j20');
  const uniqueUnlockedJets = Array.from(new Set(unlocked));

  const selectedJet =
    typeof obj.selectedJet === 'string' && uniqueUnlockedJets.includes(obj.selectedJet as JetId)
      ? (obj.selectedJet as JetId)
      : 'j20';

  const unlockedLiveries = Array.isArray(obj.unlockedLiveries)
    ? Array.from(new Set(obj.unlockedLiveries.filter(isValidLiveryKey)))
    : [];
  const unlockedLiverySet = new Set(unlockedLiveries);

  const selectedLiveries: Partial<Record<JetId, LiveryId>> = {};
  if (obj.selectedLiveries && typeof obj.selectedLiveries === 'object') {
    for (const [k, v] of Object.entries(obj.selectedLiveries as Record<string, unknown>)) {
      if (!JET_ORDER.includes(k as JetId)) continue;
      if (typeof v !== 'string' || !LIVERY_ORDER.includes(v as LiveryId)) continue;
      const jetId = k as JetId;
      const liveryId = v as LiveryId;
      if (liveryId === 'standard' || unlockedLiverySet.has(getLiveryKey(jetId, liveryId))) {
        selectedLiveries[jetId] = liveryId;
      }
    }
  }

  const unlockedSpRaw: SpWeaponId[] = Array.isArray(obj.unlockedSpWeapons)
    ? obj.unlockedSpWeapons.filter((x): x is SpWeaponId => SP_WEAPON_ORDER.includes(x as SpWeaponId))
    : ['aam_std'];
  if (!unlockedSpRaw.includes('aam_std')) unlockedSpRaw.unshift('aam_std');
  const unlockedSpWeapons = Array.from(new Set(unlockedSpRaw));

  const selectedSpWeapon: SpWeaponId =
    typeof obj.selectedSpWeapon === 'string' &&
    unlockedSpWeapons.includes(obj.selectedSpWeapon as SpWeaponId)
      ? (obj.selectedSpWeapon as SpWeaponId)
      : 'aam_std';

  const pilotXp = Math.max(0, Math.floor(Number(obj.pilotXp) || 0));

  const jetMasteryXp: Partial<Record<JetId, number>> = {};
  if (obj.jetMasteryXp && typeof obj.jetMasteryXp === 'object') {
    for (const [k, v] of Object.entries(obj.jetMasteryXp as Record<string, unknown>)) {
      if (!JET_ORDER.includes(k as JetId)) continue;
      const xpVal = Math.floor(Number(v) || 0);
      if (xpVal > 0) jetMasteryXp[k as JetId] = xpVal;
    }
  }

  const tutorialDone = Boolean(obj.tutorialDone);

  const difficulty: DifficultyId = VALID_DIFFICULTIES.includes(obj.difficulty as DifficultyId)
    ? (obj.difficulty as DifficultyId)
    : 'standard';

  const gameMode: GameModeType = VALID_GAME_MODES.includes(obj.gameMode as GameModeType)
    ? (obj.gameMode as GameModeType)
    : 'campaign';

  const hangar: Record<HangarUpgradeKey, number> = { ...def.hangar };
  if (obj.hangar && typeof obj.hangar === 'object') {
    const hObj = obj.hangar as Record<string, unknown>;
    for (const u of HANGAR_UPGRADES) {
      const val = Number(hObj[u.id] ?? 0);
      hangar[u.id] = Number.isFinite(val)
        ? Math.max(0, Math.min(u.maxLevel, Math.floor(val)))
        : 0;
    }
  }

  const bestBossRushNum = Number(obj.bestBossRushSec);
  const bestBossRushSec =
    Number.isFinite(bestBossRushNum) && bestBossRushNum > 0
      ? Math.round(bestBossRushNum * 100) / 100
      : 0;

  const unlockedMedals = Array.isArray(obj.unlockedMedals)
    ? Array.from(
        new Set(
          obj.unlockedMedals.filter(
            (id): id is string =>
              typeof id === 'string' &&
              id.length > 0 &&
              (MEDAL_CATALOG.size === 0 || MEDAL_CATALOG.has(id)),
          ),
        ),
      )
    : [];

  const codexKills: Record<string, number> = {};
  if (obj.codexKills && typeof obj.codexKills === 'object') {
    for (const [k, v] of Object.entries(obj.codexKills as Record<string, unknown>)) {
      if (!k) continue;
      const n = Math.floor(Number(v) || 0);
      if (n > 0) codexKills[k] = n;
    }
  }

  const dailyClearedDates = Array.isArray(obj.dailyClearedDates)
    ? Array.from(new Set(obj.dailyClearedDates.filter(isValidDateKey))).slice(-MAX_DAILY_DATES)
    : [];

  const flightLogs: FlightLogEntry[] = [];
  if (Array.isArray(obj.flightLogs)) {
    for (const rawLog of obj.flightLogs) {
      const cleaned = sanitizeFlightLogEntry(rawLog);
      if (cleaned) flightLogs.push(cleaned);
      if (flightLogs.length >= MAX_LOGS) break;
    }
  }

  return {
    version: 1,
    merit: Math.max(0, Math.floor(Number(obj.merit) || 0)),
    unlockedJets: uniqueUnlockedJets,
    selectedJet,
    selectedLiveries,
    unlockedLiveries,
    selectedSpWeapon,
    unlockedSpWeapons,
    pilotXp,
    jetMasteryXp,
    tutorialDone,
    autoSalvo: Boolean(obj.autoSalvo),
    muted: Boolean(obj.muted),
    difficulty,
    gameMode,
    hangar,
    bestScore: Math.max(0, Math.floor(Number(obj.bestScore) || 0)),
    bestWave: Math.max(0, Math.floor(Number(obj.bestWave) || 0)),
    bestBossRushSec,
    campaignCleared: Boolean(obj.campaignCleared),
    bossRushCleared: Boolean(obj.bossRushCleared),
    totalSorties: Math.max(0, Math.floor(Number(obj.totalSorties) || 0)),
    totalKills: Math.max(0, Math.floor(Number(obj.totalKills) || 0)),
    totalGrazes: Math.max(0, Math.floor(Number(obj.totalGrazes) || 0)),
    totalBossKills: Math.max(0, Math.floor(Number(obj.totalBossKills) || 0)),
    unlockedMedals,
    codexKills,
    dailyClearedDates,
    settings: sanitizeSettings(obj.settings),
    flightLogs,
  };
}

export function loadSave(): SaveDataV1 {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    return sanitizeSave(JSON.parse(raw));
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save: SaveDataV1): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function recordFlightLog(
  save: SaveDataV1,
  entry: FlightLogEntry,
  extras?: FlightLogRecordExtras,
): SaveDataV1 {
  const existingMedalSet = new Set(save.unlockedMedals);
  const candidateMedals = [
    ...(extras?.newMedals ?? []),
    ...(entry.medalsEarned ?? []),
  ];
  const newlyUnlockedMedals: string[] = [];
  const nextLiverySet = new Set(save.unlockedLiveries);
  let autoMedalBonusMerit = 0;

  for (const medalId of candidateMedals) {
    if (!medalId || existingMedalSet.has(medalId)) continue;
    existingMedalSet.add(medalId);
    newlyUnlockedMedals.push(medalId);

    const def = MEDAL_CATALOG.get(medalId);
    if (def) {
      autoMedalBonusMerit += Math.max(0, Math.floor(def.meritReward));
      if (def.liveryUnlock) {
        nextLiverySet.add(getLiveryKey(def.liveryUnlock.jetId, def.liveryUnlock.livery));
      }
    }
  }

  if (extras?.newLiveries) {
    for (const key of extras.newLiveries) {
      if (isValidLiveryKey(key)) nextLiverySet.add(key);
    }
  }

  const medalBonusMerit =
    extras?.medalBonusMerit !== undefined
      ? Math.max(0, Math.floor(extras.medalBonusMerit))
      : autoMedalBonusMerit;

  const nextCodexKills: Record<string, number> = { ...save.codexKills };
  if (extras?.codexKillsDelta) {
    for (const [k, delta] of Object.entries(extras.codexKillsDelta)) {
      const add = Math.max(0, Math.floor(delta));
      if (k && add > 0) {
        nextCodexKills[k] = (nextCodexKills[k] ?? 0) + add;
      }
    }
  }

  const isBossRushClear =
    Boolean(extras?.bossRushCleared) ||
    (entry.gameMode === 'boss_rush' && entry.clearedCampaign);
  const bossRushSec = extras?.bossRushDurationSec ?? entry.durationSec;
  let nextBestBossRushSec = save.bestBossRushSec;
  if (isBossRushClear && Number.isFinite(bossRushSec) && bossRushSec > 0) {
    const rounded = Math.round(bossRushSec * 100) / 100;
    nextBestBossRushSec =
      nextBestBossRushSec > 0 ? Math.min(nextBestBossRushSec, rounded) : rounded;
  }

  const nextDailyDates = [...save.dailyClearedDates];
  const dailyDateCandidate =
    extras?.dailyClearedDate ??
    (entry.gameMode === 'daily' && entry.clearedCampaign ? entry.dateIso.slice(0, 10) : undefined);
  if (isValidDateKey(dailyDateCandidate) && !nextDailyDates.includes(dailyDateCandidate)) {
    nextDailyDates.push(dailyDateCandidate);
  }

  const isCampaignClear =
    entry.clearedCampaign &&
    entry.gameMode !== 'boss_rush' &&
    entry.gameMode !== 'daily';

  const storedEntry: FlightLogEntry =
    newlyUnlockedMedals.length > 0 && (!entry.medalsEarned || entry.medalsEarned.length === 0)
      ? { ...entry, medalsEarned: newlyUnlockedMedals }
      : entry;

  const pilotXpGain = toNonNegInt(extras?.pilotXpEarned ?? 0);
  const nextPilotXp = save.pilotXp + pilotXpGain;

  const masteryGain = toNonNegInt(extras?.jetMasteryXpEarned ?? 0);
  const nextJetMasteryXp: Partial<Record<JetId, number>> = { ...save.jetMasteryXp };
  const updatedJetMasteryXp = (nextJetMasteryXp[entry.jetId] ?? 0) + masteryGain;
  if (updatedJetMasteryXp > 0) {
    nextJetMasteryXp[entry.jetId] = updatedJetMasteryXp;
  }
  if (getJetMastery(updatedJetMasteryXp).level >= 3) {
    nextLiverySet.add(getLiveryKey(entry.jetId, 'arctic'));
  }

  const next: SaveDataV1 = {
    ...save,
    merit: save.merit + Math.max(0, Math.floor(entry.meritEarned)) + medalBonusMerit,
    unlockedLiveries: Array.from(nextLiverySet),
    pilotXp: nextPilotXp,
    jetMasteryXp: nextJetMasteryXp,
    tutorialDone: save.tutorialDone || Boolean(extras?.tutorialDone),
    bestScore: Math.max(save.bestScore, Math.floor(entry.score)),
    bestWave: Math.max(save.bestWave, Math.floor(entry.wave)),
    bestBossRushSec: nextBestBossRushSec,
    campaignCleared: save.campaignCleared || isCampaignClear,
    bossRushCleared: save.bossRushCleared || isBossRushClear,
    totalSorties: save.totalSorties + 1,
    totalKills: save.totalKills + Math.max(0, Math.floor(entry.kills)),
    totalGrazes: save.totalGrazes + Math.max(0, Math.floor(entry.grazeCount)),
    totalBossKills: save.totalBossKills + Math.max(0, Math.floor(extras?.bossKillsInRun ?? 0)),
    unlockedMedals: Array.from(existingMedalSet),
    codexKills: nextCodexKills,
    dailyClearedDates: nextDailyDates.slice(-MAX_DAILY_DATES),
    flightLogs: [storedEntry, ...save.flightLogs]
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_LOGS),
  };
  persistSave(next);
  return next;
}

export function commitAbortedSortie(
  save: SaveDataV1,
  summary: {
    meritEarned: number;
    score: number;
    wave: number;
    kills: number;
    grazeCount?: number;
    bossKills?: number;
    codexKillsDelta?: Record<string, number>;
  },
): SaveDataV1 {
  const nextCodexKills: Record<string, number> = { ...save.codexKills };
  if (summary.codexKillsDelta) {
    for (const [k, delta] of Object.entries(summary.codexKillsDelta)) {
      const add = Math.max(0, Math.floor(delta));
      if (k && add > 0) {
        nextCodexKills[k] = (nextCodexKills[k] ?? 0) + add;
      }
    }
  }

  const next: SaveDataV1 = {
    ...save,
    merit: save.merit + Math.max(0, Math.floor(summary.meritEarned)),
    bestScore: Math.max(save.bestScore, Math.floor(summary.score)),
    bestWave: Math.max(save.bestWave, Math.floor(summary.wave)),
    totalKills: save.totalKills + Math.max(0, Math.floor(summary.kills)),
    totalGrazes: save.totalGrazes + Math.max(0, Math.floor(summary.grazeCount ?? 0)),
    totalBossKills: save.totalBossKills + Math.max(0, Math.floor(summary.bossKills ?? 0)),
    codexKills: nextCodexKills,
  };
  persistSave(next);
  return next;
}

/**
 * Legacy v1 synchronous encoder (`SKYFANG1:...`), kept as fallback.
 */
export function encodeSaveCode(save: SaveDataV1): string {
  const payload = toBase64Utf8(JSON.stringify(save));
  const checksum = fnv1a32(`${SAVE_SALT}:${payload}`);
  return `${SAVE_PREFIX}${checksum}.${payload}`;
}

/**
 * Compact v2 encoder (`SKYFANG2:<fnv1a8>:<b64url>`) with structure slimming + deflate-raw.
 * Falls back gracefully to legacy `SKYFANG1:` if CompressionStream is unavailable.
 */
export async function encodeSaveCodeAsync(
  save: SaveDataV1,
): Promise<{ code: string; version: 1 | 2 }> {
  if (!supportsDeflateRaw()) {
    return { code: encodeSaveCode(save), version: 1 };
  }
  try {
    const slimJson = JSON.stringify(slimSaveForV2(save));
    const checksum = fnv1a32Lower(`${SAVE_V2_SALT}${slimJson}`);
    const compressed = await compressDeflateRaw(new TextEncoder().encode(slimJson));
    return {
      code: `${SAVE_V2_PREFIX}${checksum}:${bytesToBase64Url(compressed)}`,
      version: 2,
    };
  } catch {
    return { code: encodeSaveCode(save), version: 1 };
  }
}

export function decodeSaveCode(
  code: string,
): { ok: true; data: SaveDataV1; codeVersion?: 1 | 2 } | { ok: false; error: string } {
  const trimmed = code.trim();
  if (!trimmed) {
    return { ok: false, error: '存档码为空，请粘贴完整的 SKYFANG2: 或 SKYFANG1: 存档码。' };
  }
  const compact = trimmed.replace(/\s+/g, '');
  if (!compact.startsWith(SAVE_PREFIX)) {
    return {
      ok: false,
      error:
        '识别失败：该内容不是《苍穹截击 · Skyfang Ace》专属存档（需以 SKYFANG2: 或 SKYFANG1: 开头），已拒绝跨游戏导入。',
    };
  }
  const body = compact.slice(SAVE_PREFIX.length);
  const dot = body.indexOf('.');
  if (dot !== 8) {
    return { ok: false, error: '存档格式已损坏：缺少有效 FNV-1a 校验头。' };
  }
  const checksum = body.slice(0, 8).toUpperCase();
  const payload = body.slice(9);
  const expected = fnv1a32(`${SAVE_SALT}:${payload}`);
  if (checksum !== expected) {
    return { ok: false, error: '防篡改校验未通过（FNV-1a 不匹配），请确认存档码未被截断或改动。' };
  }
  try {
    const json = JSON.parse(fromBase64Utf8(payload)) as unknown;
    if (!json || typeof json !== 'object' || (json as { version?: number }).version !== 1) {
      return { ok: false, error: '存档版本号不受支持。' };
    }
    return { ok: true, data: sanitizeSave(json), codeVersion: 1 };
  } catch {
    return { ok: false, error: '存档载荷解析失败，文件可能已损坏。' };
  }
}

export async function decodeSaveCodeAsync(
  code: string,
): Promise<{ ok: true; data: SaveDataV1; codeVersion?: 1 | 2 } | { ok: false; error: string }> {
  const trimmed = code.trim();
  if (!trimmed) {
    return { ok: false, error: '存档码为空，请粘贴完整的 SKYFANG2: 或 SKYFANG1: 存档码。' };
  }
  const compact = trimmed.replace(/\s+/g, '');
  if (!compact.startsWith(SAVE_V2_PREFIX)) {
    return decodeSaveCode(trimmed);
  }

  const body = compact.slice(SAVE_V2_PREFIX.length);
  const sep = body.indexOf(':');
  if (sep !== 8) {
    return { ok: false, error: 'SKYFANG2 存档格式已损坏：缺少有效 8 位 FNV-1a 校验头。' };
  }

  const checksum = body.slice(0, 8).toLowerCase();
  if (!/^[0-9a-f]{8}$/.test(checksum)) {
    return { ok: false, error: 'SKYFANG2 校验头格式无效，请确认完整复制。' };
  }

  const b64 = body.slice(9);
  if (!b64) {
    return { ok: false, error: 'SKYFANG2 压缩数据段为空，请确认完整复制。' };
  }

  if (!supportsDeflateRaw()) {
    return {
      ok: false,
      error: '当前浏览器不支持原生解压缩（DecompressionStream），请升级浏览器或使用 .json 存档。',
    };
  }

  let slimJson = '';
  try {
    const compressed = base64UrlToBytes(b64);
    const rawBytes = await decompressDeflateRaw(compressed);
    slimJson = new TextDecoder('utf-8', { fatal: true }).decode(rawBytes);
  } catch {
    return { ok: false, error: 'SKYFANG2 存档解压失败：内容可能截断或已被修改。' };
  }

  const expected = fnv1a32Lower(`${SAVE_V2_SALT}${slimJson}`);
  if (checksum !== expected) {
    return { ok: false, error: '防篡改校验未通过（FNV-1a 不匹配），请确认存档码未被截断或改动。' };
  }

  try {
    const parsed = JSON.parse(slimJson) as unknown;
    const expanded = expandV2Save(parsed);
    if (!expanded) {
      return { ok: false, error: 'SKYFANG2 存档数据结构无效。' };
    }
    return { ok: true, data: expanded, codeVersion: 2 };
  } catch {
    return { ok: false, error: 'SKYFANG2 存档载荷解析失败，文件可能已损坏。' };
  }
}

export function exportSaveJson(save: SaveDataV1): string {
  const code = encodeSaveCode(save);
  return JSON.stringify(
    {
      game: 'skyfang-ace',
      version: 'v2.0.0',
      author: 'Romantic-White',
      exportedAt: new Date().toISOString(),
      code,
    },
    null,
    2,
  );
}

export async function exportSaveJsonAsync(save: SaveDataV1): Promise<string> {
  const { code } = await encodeSaveCodeAsync(save);
  return JSON.stringify(
    {
      game: 'skyfang-ace',
      version: 'v2.0.0',
      author: 'Romantic-White',
      exportedAt: new Date().toISOString(),
      code,
    },
    null,
    2,
  );
}

export function importSaveJson(text: string): { ok: true; data: SaveDataV1 } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (trimmed.startsWith(SAVE_PREFIX)) {
    return decodeSaveCode(trimmed);
  }
  try {
    const parsed = JSON.parse(trimmed) as { game?: string; code?: string };
    if (parsed.game !== 'skyfang-ace' || typeof parsed.code !== 'string') {
      return { ok: false, error: '该 JSON 文件不属于《苍穹截击 · Skyfang Ace》，已拒绝导入。' };
    }
    return decodeSaveCode(parsed.code);
  } catch {
    return { ok: false, error: '无法解析导入内容，请提供有效的 SKYFANG2: / SKYFANG1: 存档码或官方导出的 JSON 文件。' };
  }
}

export async function importSaveJsonAsync(
  text: string,
): Promise<{ ok: true; data: SaveDataV1; codeVersion?: 1 | 2 } | { ok: false; error: string }> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: '存档内容为空，请粘贴 SKYFANG2: / SKYFANG1: 存档码或选择 .json 文件。' };
  }
  const compact = trimmed.replace(/\s+/g, '');
  if (compact.startsWith(SAVE_V2_PREFIX) || compact.startsWith(SAVE_PREFIX)) {
    return decodeSaveCodeAsync(trimmed);
  }
  if (/^[A-Z]+[12]:/.test(compact)) {
    return {
      ok: false,
      error:
        '识别失败：该内容不是《苍穹截击 · Skyfang Ace》专属存档（需以 SKYFANG2: 或 SKYFANG1: 开头），已拒绝跨游戏导入。',
    };
  }
  try {
    const parsed = JSON.parse(trimmed) as { game?: string; code?: string };
    if (parsed.game !== 'skyfang-ace' || typeof parsed.code !== 'string') {
      return { ok: false, error: '该 JSON 文件不属于《苍穹截击 · Skyfang Ace》，已拒绝导入。' };
    }
    return decodeSaveCodeAsync(parsed.code);
  } catch {
    return { ok: false, error: '无法解析导入内容，请提供有效的 SKYFANG2: / SKYFANG1: 存档码或官方导出的 JSON 文件。' };
  }
}
