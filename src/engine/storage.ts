import type {
  EquippedUpgradeEntry,
  FlightLogEntry,
  HangarUpgradeKey,
  JetId,
  SaveDataV1,
  UpgradeDef,
} from '../types';
import { HANGAR_UPGRADES } from '../data/hangar';
import { JET_ORDER, JET_SPECS } from '../data/jets';
import { THEATERS } from '../data/theaters';
import { AIRDROP_UPGRADES } from '../data/upgrades';

const STORAGE_KEY = 'skyfang_ace_save_v1';
export const SAVE_PREFIX = 'SKYFANG1:';
export const SAVE_V2_PREFIX = 'SKYFANG2:';
const SAVE_SALT = 'SKYFANG_ACE_V010_RW_CHECKSUM';
const SAVE_V2_SALT = 'skyfang-ace:v2:';
const MAX_LOGS = 50;

const UPGRADE_CATALOG = new Map<string, UpgradeDef>(
  AIRDROP_UPGRADES.map((u) => [u.id, u]),
);

export function createDefaultSave(): SaveDataV1 {
  return {
    version: 1,
    merit: 0,
    unlockedJets: ['j20'],
    selectedJet: 'j20',
    autoSalvo: false,
    muted: false,
    hangar: {
      armor: 0,
      shield: 0,
      firepower: 0,
      radar: 0,
      airdropSlots: 0,
      flareCooldown: 0,
    },
    bestScore: 0,
    bestWave: 0,
    campaignCleared: false,
    totalSorties: 0,
    totalKills: 0,
    flightLogs: [],
  };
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
  | [string, number, string, UpgradeDef['rarity'], string];

interface SlimFlightLog {
  id: string;
  d: number | string;
  j: JetId;
  jn?: string;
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
  me: number;
  u?: SlimUpgrade[];
}

interface SlimSkyfangV2 {
  v: 2;
  m?: number;
  uj?: JetId[];
  sj?: JetId;
  as?: 1;
  mu?: 1;
  h?: Record<string, number>;
  bs?: number;
  bw?: number;
  cc?: 1;
  ts?: number;
  tk?: number;
  fl?: SlimFlightLog[];
}

function slimSaveForV2(save: SaveDataV1): SlimSkyfangV2 {
  const slim: SlimSkyfangV2 = { v: 2 };
  if (save.merit > 0) slim.m = save.merit;
  if (!(save.unlockedJets.length === 1 && save.unlockedJets[0] === 'j20')) {
    slim.uj = save.unlockedJets;
  }
  if (save.selectedJet !== 'j20') slim.sj = save.selectedJet;
  if (save.autoSalvo) slim.as = 1;
  if (save.muted) slim.mu = 1;

  const h: Record<string, number> = {};
  for (const [k, lv] of Object.entries(save.hangar)) {
    if (typeof lv === 'number' && lv > 0) h[k] = lv;
  }
  if (Object.keys(h).length > 0) slim.h = h;

  if (save.bestScore > 0) slim.bs = save.bestScore;
  if (save.bestWave > 0) slim.bw = save.bestWave;
  if (save.campaignCleared) slim.cc = 1;
  if (save.totalSorties > 0) slim.ts = save.totalSorties;
  if (save.totalKills > 0) slim.tk = save.totalKills;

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

      const sl: SlimFlightLog = {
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
      if (log.jetName !== defaultJetName) sl.jn = log.jetName;
      if (log.theaterName !== defaultTheaterName) sl.tn = log.theaterName;
      if (log.clearedCampaign) sl.cc = 1;
      if (log.endlessMode) sl.em = 1;
      if (log.upgrades.length > 0) {
        sl.u = log.upgrades.map((u): SlimUpgrade => {
          const def = UPGRADE_CATALOG.get(u.id);
          if (def && def.name === u.name && def.rarity === u.rarity && def.icon === u.icon) {
            return [u.id, u.count];
          }
          return [u.id, u.count, u.name, u.rarity, u.icon];
        });
      }
      return sl;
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
          upgrades.push({
            id: su[0],
            count: Math.max(1, Math.floor(su[1])),
            name: typeof su[2] === 'string' ? su[2] : (def?.name ?? su[0]),
            rarity: (su[3] ?? def?.rarity ?? 'standard') as UpgradeDef['rarity'],
            icon: typeof su[4] === 'string' ? su[4] : (def?.icon ?? '◆'),
          });
        }
      }

      flightLogs.push({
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
        grade: item.g ?? 'C',
        meritEarned: Math.max(0, Math.floor(Number(item.me) || 0)),
        upgrades,
      });
    }
  }

  return sanitizeSave({
    version: 1,
    merit: s.m ?? 0,
    unlockedJets: s.uj ?? ['j20'],
    selectedJet: s.sj ?? 'j20',
    autoSalvo: s.as === 1,
    muted: s.mu === 1,
    hangar: s.h ?? {},
    bestScore: s.bs ?? 0,
    bestWave: s.bw ?? 0,
    campaignCleared: s.cc === 1,
    totalSorties: s.ts ?? 0,
    totalKills: s.tk ?? 0,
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

  const selectedJet =
    typeof obj.selectedJet === 'string' && unlocked.includes(obj.selectedJet as JetId)
      ? (obj.selectedJet as JetId)
      : 'j20';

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

  const flightLogs: FlightLogEntry[] = Array.isArray(obj.flightLogs)
    ? obj.flightLogs
        .filter((e): e is FlightLogEntry => !!e && typeof e === 'object' && typeof (e as FlightLogEntry).score === 'number')
        .slice(0, MAX_LOGS)
    : [];

  return {
    version: 1,
    merit: Math.max(0, Math.floor(Number(obj.merit) || 0)),
    unlockedJets: Array.from(new Set(unlocked)),
    selectedJet,
    autoSalvo: Boolean(obj.autoSalvo),
    muted: Boolean(obj.muted),
    hangar,
    bestScore: Math.max(0, Math.floor(Number(obj.bestScore) || 0)),
    bestWave: Math.max(0, Math.floor(Number(obj.bestWave) || 0)),
    campaignCleared: Boolean(obj.campaignCleared),
    totalSorties: Math.max(0, Math.floor(Number(obj.totalSorties) || 0)),
    totalKills: Math.max(0, Math.floor(Number(obj.totalKills) || 0)),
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

export function recordFlightLog(save: SaveDataV1, entry: FlightLogEntry): SaveDataV1 {
  const next: SaveDataV1 = {
    ...save,
    merit: save.merit + entry.meritEarned,
    bestScore: Math.max(save.bestScore, entry.score),
    bestWave: Math.max(save.bestWave, entry.wave),
    campaignCleared: save.campaignCleared || entry.clearedCampaign,
    totalSorties: save.totalSorties + 1,
    totalKills: save.totalKills + entry.kills,
    flightLogs: [entry, ...save.flightLogs]
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_LOGS),
  };
  persistSave(next);
  return next;
}

export function commitAbortedSortie(
  save: SaveDataV1,
  summary: { meritEarned: number; score: number; wave: number; kills: number },
): SaveDataV1 {
  const next: SaveDataV1 = {
    ...save,
    merit: save.merit + Math.max(0, Math.floor(summary.meritEarned)),
    bestScore: Math.max(save.bestScore, Math.floor(summary.score)),
    bestWave: Math.max(save.bestWave, Math.floor(summary.wave)),
    totalKills: save.totalKills + Math.max(0, Math.floor(summary.kills)),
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
      version: 'v0.1.1',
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
      version: 'v0.1.1',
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
