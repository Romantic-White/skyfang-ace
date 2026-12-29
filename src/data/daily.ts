import type { DailyBriefing, DailyModifierDef, TheaterId } from '../types';

export const DAILY_MODIFIERS: DailyModifierDef[] = [
  {
    id: 'fast_lock',
    code: 'MOD-01',
    name: '极速相控阵超频',
    kind: 'buff',
    description: '我方雷达扫频速率 +45%，初始多目标锁定上限 +2。',
  },
  {
    id: 'missile_frenzy',
    code: 'MOD-02',
    name: '弹仓无限装填',
    kind: 'buff',
    description: '追踪导弹伤害 +30%，每次齐射冷却缩短 35%。',
  },
  {
    id: 'elite_surge',
    code: 'MOD-03',
    name: '精锐联队集结',
    kind: 'hazard',
    description: '每波额外增派敌方精英王牌战机，但击毁功勋收益 +25%。',
  },
  {
    id: 'graze_overcharge',
    code: 'MOD-04',
    name: '高压擦弹回充',
    kind: 'buff',
    description: '擦弹感应半径 +12px，擦弹带来的战术超载充能效率翻倍。',
  },
  {
    id: 'jammed_skies',
    code: 'MOD-05',
    name: '全频电磁阻塞',
    kind: 'hazard',
    description: '各波次追加黑噪电子战干扰机进场，雷达抗干扰压力显著增加。',
  },
  {
    id: 'glass_skies',
    code: 'MOD-06',
    name: '脆甲决死交战',
    kind: 'mixed',
    description: '敌我双方全部武器毁伤 +45%，容错压缩但击杀节奏极快。',
  },
  {
    id: 'double_supply',
    code: 'MOD-07',
    name: '战地补给走廊',
    kind: 'buff',
    description: '第 2、4 波稳定刷出敌方补给运输机，战地补给掉落率 +50%。',
  },
  {
    id: 'swarm_alert',
    code: 'MOD-08',
    name: '蜂群饱和警戒',
    kind: 'hazard',
    description: '每波额外涌入一组微型无人机蜂群，考验清场与连击维持能力。',
  },
  {
    id: 'overclock_rain',
    code: 'MOD-09',
    name: '军工超频空投',
    kind: 'mixed',
    description: '空投池中无限超频与黑市模块出现权重翻倍，战力曲线急剧拉升。',
  },
  {
    id: 'ace_duel',
    code: 'MOD-10',
    name: '王牌猎杀协议',
    kind: 'mixed',
    description: '赤狐精锐频频切入缠斗，暴击伤害倍率 +35% 且击杀连击分加成提升。',
  },
];

const ALL_THEATER_IDS: TheaterId[] = [
  'ocean',
  'canyon',
  'arctic',
  'desert',
  'nightcity',
  'stratosphere',
];

const OP_PREFIXES = [
  'NORTHERN',
  'IRON',
  'CRIMSON',
  'SILENT',
  'POLAR',
  'GHOST',
  'ORBITAL',
  'VANGUARD',
  'THUNDER',
  'AEGIS',
];

const OP_SUFFIXES = [
  'LANCE',
  'TALON',
  'SPEAR',
  'SHIELD',
  'FALCON',
  'SABER',
  'HORIZON',
  'TEMPEST',
  'BULWARK',
  'ECLIPSE',
];

/**
 * Deterministic Mulberry32 PRNG returning floats in [0, 1).
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getShanghaiDateKey(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to local calendar date below
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hashDateKey(dateKey: string): number {
  let h = 2166136261 >>> 0;
  const input = `SKYFANG_DAILY:${dateKey}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function getTodayDailyBriefing(): DailyBriefing {
  const dateKey = getShanghaiDateKey();
  const seed = hashDateKey(dateKey);
  const rng = createSeededRng(seed);

  const prefix = OP_PREFIXES[Math.floor(rng() * OP_PREFIXES.length)];
  const suffix = OP_SUFFIXES[Math.floor(rng() * OP_SUFFIXES.length)];
  const mmdd = dateKey.slice(5).replace('-', '');
  const operationCode = `OP-${prefix}-${suffix}-${mmdd}`;

  const theaterOrder = shuffleWithRng(ALL_THEATER_IDS, rng).slice(0, 3);

  const favorable = DAILY_MODIFIERS.filter((m) => m.kind === 'buff' || m.kind === 'mixed');
  const challenging = DAILY_MODIFIERS.filter((m) => m.kind === 'hazard' || m.kind === 'mixed');

  const firstMod = favorable[Math.floor(rng() * favorable.length)];
  const secondPool = challenging.filter((m) => m.id !== firstMod.id);
  const secondMod = secondPool[Math.floor(rng() * secondPool.length)];

  return {
    dateKey,
    seed,
    operationCode,
    theaterOrder,
    modifiers: [firstMod, secondMod],
    bonusMerit: 180,
  };
}
