import type { JetMasteryBonus, PilotRankDef, StyleRank } from '../types';

export const PILOT_RANKS: PilotRankDef[] = [
  { level: 1, code: 'O-1', title: '少尉', minXp: 0, stars: 1, bars: 1 },
  { level: 2, code: 'O-2', title: '中尉', minXp: 220, stars: 1, bars: 2 },
  { level: 3, code: 'O-3', title: '上尉', minXp: 580, stars: 1, bars: 3 },
  { level: 4, code: 'O-4', title: '少校', minXp: 1150, stars: 2, bars: 1 },
  { level: 5, code: 'O-5', title: '中校', minXp: 2000, stars: 2, bars: 2 },
  { level: 6, code: 'O-6', title: '上校', minXp: 3200, stars: 2, bars: 3 },
  { level: 7, code: 'ACE-1', title: '联队王牌', minXp: 4800, stars: 3, bars: 3 },
  { level: 8, code: 'ACE-0', title: '苍穹传奇', minXp: 7000, stars: 4, bars: 3 },
];

export function getPilotRank(xp: number): {
  current: PilotRankDef;
  next: PilotRankDef | null;
  progress: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  let idx = 0;
  for (let i = PILOT_RANKS.length - 1; i >= 0; i--) {
    if (safeXp >= PILOT_RANKS[i].minXp) {
      idx = i;
      break;
    }
  }
  const current = PILOT_RANKS[idx];
  const next = idx + 1 < PILOT_RANKS.length ? PILOT_RANKS[idx + 1] : null;
  if (!next) {
    return { current, next: null, progress: 1 };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const progress = Math.max(0, Math.min(1, (safeXp - current.minXp) / span));
  return { current, next, progress };
}

export const JET_MASTERY_THRESHOLDS = [0, 180, 460, 920, 1600];

interface JetMasteryTier {
  level: number;
  speedBonus: number;
  damageBonus: number;
  extraLocks: number;
  overdriveBonus: number;
  unlockedTitle: string;
}

const JET_MASTERY_TIERS: JetMasteryTier[] = [
  {
    level: 1,
    speedBonus: 0,
    damageBonus: 0,
    extraLocks: 0,
    overdriveBonus: 0,
    unlockedTitle: '列装适应',
  },
  {
    level: 2,
    speedBonus: 0.04,
    damageBonus: 0,
    extraLocks: 0,
    overdriveBonus: 0,
    unlockedTitle: '机动熟练',
  },
  {
    level: 3,
    speedBonus: 0.04,
    damageBonus: 0.06,
    extraLocks: 0,
    overdriveBonus: 0,
    unlockedTitle: '极地涂装认证',
  },
  {
    level: 4,
    speedBonus: 0.06,
    damageBonus: 0.08,
    extraLocks: 1,
    overdriveBonus: 0,
    unlockedTitle: '多锁火控精通',
  },
  {
    level: 5,
    speedBonus: 0.08,
    damageBonus: 0.1,
    extraLocks: 1,
    overdriveBonus: 0.12,
    unlockedTitle: '王牌座机大师',
  },
];

export function getJetMastery(xp: number): JetMasteryBonus {
  const safeXp = Math.max(0, Math.floor(xp));
  let idx = 0;
  for (let i = JET_MASTERY_THRESHOLDS.length - 1; i >= 0; i--) {
    if (safeXp >= JET_MASTERY_THRESHOLDS[i]) {
      idx = i;
      break;
    }
  }
  const tier = JET_MASTERY_TIERS[idx];
  const nextLevelXp =
    idx + 1 < JET_MASTERY_THRESHOLDS.length
      ? JET_MASTERY_THRESHOLDS[idx + 1]
      : JET_MASTERY_THRESHOLDS[JET_MASTERY_THRESHOLDS.length - 1];

  return {
    level: tier.level,
    xp: safeXp,
    nextLevelXp,
    speedBonus: tier.speedBonus,
    damageBonus: tier.damageBonus,
    extraLocks: tier.extraLocks,
    overdriveBonus: tier.overdriveBonus,
    unlockedTitle: tier.unlockedTitle,
  };
}

export function computeSortieXp(
  score: number,
  wave: number,
  kills: number,
  cleared: boolean,
): { pilotXp: number; masteryXp: number } {
  const safeScore = Math.max(0, score);
  const safeWave = Math.max(0, wave);
  const safeKills = Math.max(0, kills);

  if (safeScore === 0 && safeWave === 0 && safeKills === 0 && !cleared) {
    return { pilotXp: 0, masteryXp: 0 };
  }

  const pilotXp = Math.round(
    25 + safeWave * 15 + safeKills * 0.6 + Math.sqrt(safeScore) * 0.45 + (cleared ? 240 : 0),
  );
  const masteryXp = Math.round(
    20 + safeWave * 12 + safeKills * 0.5 + Math.sqrt(safeScore) * 0.35 + (cleared ? 160 : 0),
  );

  return { pilotXp, masteryXp };
}

export const STYLE_RANK_ORDER: StyleRank[] = ['D', 'C', 'B', 'A', 'S', 'SS', 'ACE'];

export interface StyleRankSpec {
  threshold: number;
  scoreMult: number;
  meritBonus: number;
  odBonus: number;
  decayPerSec: number;
  label: string;
  color: string;
}

export const STYLE_RANK_CONFIG: Record<StyleRank, StyleRankSpec> = {
  D: {
    threshold: 0,
    scoreMult: 1.0,
    meritBonus: 0,
    odBonus: 0,
    decayPerSec: 18,
    label: '巡航接敌',
    color: '#7c93ad',
  },
  C: {
    threshold: 100,
    scoreMult: 1.15,
    meritBonus: 0.05,
    odBonus: 0.06,
    decayPerSec: 26,
    label: '战术压制',
    color: '#4fc3f7',
  },
  B: {
    threshold: 240,
    scoreMult: 1.35,
    meritBonus: 0.12,
    odBonus: 0.12,
    decayPerSec: 36,
    label: '制空优势',
    color: '#2ce6b5',
  },
  A: {
    threshold: 430,
    scoreMult: 1.65,
    meritBonus: 0.22,
    odBonus: 0.2,
    decayPerSec: 48,
    label: '空优主导',
    color: '#ffd166',
  },
  S: {
    threshold: 680,
    scoreMult: 2.05,
    meritBonus: 0.35,
    odBonus: 0.3,
    decayPerSec: 64,
    label: '特级截击',
    color: '#ff9d3b',
  },
  SS: {
    threshold: 980,
    scoreMult: 2.6,
    meritBonus: 0.52,
    odBonus: 0.42,
    decayPerSec: 84,
    label: '双星王牌',
    color: '#ff5e6c',
  },
  ACE: {
    threshold: 1320,
    scoreMult: 3.5,
    meritBonus: 0.75,
    odBonus: 0.6,
    decayPerSec: 108,
    label: '苍穹王牌',
    color: '#ffe15a',
  },
};

export function resolveStyleRank(points: number): {
  rank: StyleRank;
  progress: number;
  mult: number;
} {
  const safePoints = Math.max(0, points);
  let idx = 0;
  for (let i = STYLE_RANK_ORDER.length - 1; i >= 0; i--) {
    if (safePoints >= STYLE_RANK_CONFIG[STYLE_RANK_ORDER[i]].threshold) {
      idx = i;
      break;
    }
  }
  const rank = STYLE_RANK_ORDER[idx];
  const cfg = STYLE_RANK_CONFIG[rank];
  if (idx + 1 >= STYLE_RANK_ORDER.length) {
    return { rank, progress: 1, mult: cfg.scoreMult };
  }
  const nextThreshold = STYLE_RANK_CONFIG[STYLE_RANK_ORDER[idx + 1]].threshold;
  const span = Math.max(1, nextThreshold - cfg.threshold);
  const progress = Math.max(0, Math.min(1, (safePoints - cfg.threshold) / span));
  return { rank, progress, mult: cfg.scoreMult };
}
