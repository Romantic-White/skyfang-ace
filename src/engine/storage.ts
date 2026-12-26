import type { FlightLogEntry, HangarUpgradeKey, JetId, SaveDataV1 } from '../types';
import { HANGAR_UPGRADES } from '../data/hangar';
import { JET_ORDER } from '../data/jets';

const STORAGE_KEY = 'skyfang_ace_save_v1';
const SAVE_PREFIX = 'SKYFANG1:';
const SAVE_SALT = 'SKYFANG_ACE_V010_RW_CHECKSUM';
const MAX_LOGS = 50;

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

export function encodeSaveCode(save: SaveDataV1): string {
  const payload = toBase64Utf8(JSON.stringify(save));
  const checksum = fnv1a32(`${SAVE_SALT}:${payload}`);
  return `${SAVE_PREFIX}${checksum}.${payload}`;
}

export function decodeSaveCode(code: string): { ok: true; data: SaveDataV1 } | { ok: false; error: string } {
  const trimmed = code.trim();
  if (!trimmed) {
    return { ok: false, error: '存档码为空，请粘贴完整的 SKYFANG1: 存档码。' };
  }
  if (!trimmed.startsWith(SAVE_PREFIX)) {
    return { ok: false, error: '识别失败：该内容不是《苍穹截击 · Skyfang Ace》专属存档（需以 SKYFANG1: 开头），已拒绝跨游戏导入。' };
  }
  const body = trimmed.slice(SAVE_PREFIX.length);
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
    return { ok: true, data: sanitizeSave(json) };
  } catch {
    return { ok: false, error: '存档载荷解析失败，文件可能已损坏。' };
  }
}

export function exportSaveJson(save: SaveDataV1): string {
  const code = encodeSaveCode(save);
  return JSON.stringify(
    {
      game: 'skyfang-ace',
      version: 'v0.1.0',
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
    return { ok: false, error: '无法解析导入内容，请提供有效的 SKYFANG1: 存档码或官方导出的 JSON 文件。' };
  }
}
