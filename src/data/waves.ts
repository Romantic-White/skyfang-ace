import type { DifficultyId, EnemyKind, TheaterId } from '../types';

export type SpawnPattern =
  | 'straight'
  | 'sine'
  | 'dive_left'
  | 'dive_right'
  | 'hover_line'
  | 'cross_left'
  | 'cross_right'
  | 'escort';

export interface WaveSpawnEvent {
  delay: number;
  kind: Exclude<EnemyKind, 'boss'>;
  x: number;
  y?: number;
  vx?: number;
  vy?: number;
  pattern?: SpawnPattern;
  formationTag?: string;
  isElite?: boolean;
}

const FIELD_W = 560;
const MARGIN_X = 52;

function clampX(x: number): number {
  return Math.max(MARGIN_X, Math.min(FIELD_W - MARGIN_X, Math.round(x)));
}

function addVChevron(
  events: WaveSpawnEvent[],
  startDelay: number,
  centerX: number,
  kind: Exclude<EnemyKind, 'boss'>,
  wings: number,
  stepDelay: number,
): number {
  const cx = clampX(centerX);
  events.push({
    delay: startDelay,
    kind,
    x: cx,
    pattern: 'straight',
    formationTag: 'chevron',
  });
  for (let i = 1; i <= wings; i++) {
    const d = startDelay + i * stepDelay;
    events.push({
      delay: d,
      kind,
      x: clampX(cx - i * 54),
      vx: 14,
      pattern: 'straight',
      formationTag: 'chevron',
    });
    events.push({
      delay: d,
      kind,
      x: clampX(cx + i * 54),
      vx: -14,
      pattern: 'straight',
      formationTag: 'chevron',
    });
  }
  return startDelay + wings * stepDelay + 1.1;
}

function addPincerAmbush(
  events: WaveSpawnEvent[],
  startDelay: number,
  kind: Exclude<EnemyKind, 'boss'>,
  pairs: number,
  interval: number,
): number {
  for (let i = 0; i < pairs; i++) {
    const d = startDelay + i * interval;
    events.push({
      delay: d,
      kind,
      x: clampX(72 + i * 24),
      vx: 46,
      pattern: 'dive_right',
      formationTag: 'pincer',
    });
    events.push({
      delay: d + 0.14,
      kind,
      x: clampX(FIELD_W - 72 - i * 24),
      vx: -46,
      pattern: 'dive_left',
      formationTag: 'pincer',
    });
  }
  return startDelay + pairs * interval + 1.15;
}

function addBomberAegisEscort(
  events: WaveSpawnEvent[],
  startDelay: number,
  centerX: number,
  heavyKind: 'bomber' | 'gunship',
  withAegis: boolean,
): number {
  const cx = clampX(centerX);
  events.push({
    delay: startDelay,
    kind: heavyKind,
    x: cx,
    pattern: 'hover_line',
    formationTag: 'aegis',
  });
  const escortKind: Exclude<EnemyKind, 'boss'> = withAegis ? 'aegis_drone' : 'interceptor';
  events.push({
    delay: startDelay + 0.25,
    kind: escortKind,
    x: clampX(cx - 68),
    pattern: 'escort',
    formationTag: 'aegis',
  });
  events.push({
    delay: startDelay + 0.25,
    kind: escortKind,
    x: clampX(cx + 68),
    pattern: 'escort',
    formationTag: 'aegis',
  });
  return startDelay + 1.65;
}

function addDroneSwarmWave(
  events: WaveSpawnEvent[],
  startDelay: number,
  count: number,
  fromLeft: boolean,
): number {
  const startX = fromLeft ? 90 : FIELD_W - 90;
  const dir = fromLeft ? 1 : -1;
  for (let i = 0; i < count; i++) {
    events.push({
      delay: startDelay + i * 0.2,
      kind: 'drone_swarm',
      x: clampX(startX + dir * (i * 44) * (i % 2 === 0 ? 1 : 0.72)),
      vx: dir * 32,
      pattern: 'sine',
      formationTag: 'swarm',
    });
  }
  return startDelay + count * 0.2 + 1.05;
}

function addEwStealthRaid(
  events: WaveSpawnEvent[],
  startDelay: number,
  jammerX: number,
  strikerCount: number,
): number {
  const jx = clampX(jammerX);
  events.push({
    delay: startDelay,
    kind: 'ew_jammer',
    x: jx,
    pattern: 'hover_line',
    formationTag: 'ew_raid',
  });
  for (let i = 0; i < strikerCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    events.push({
      delay: startDelay + 0.55 + i * 0.45,
      kind: 'stealth_striker',
      x: clampX(FIELD_W / 2 + side * (120 + (i % 2) * 55)),
      vx: -side * 34,
      pattern: side < 0 ? 'dive_right' : 'dive_left',
      formationTag: 'ew_raid',
    });
  }
  return startDelay + 0.8 + strikerCount * 0.45 + 1.1;
}

function addCruiseMissileCorridor(
  events: WaveSpawnEvent[],
  startDelay: number,
  count: number,
  rng: () => number,
): number {
  const laneStep = (FIELD_W - 140) / Math.max(2, count);
  const offset = rng() * 36 - 18;
  for (let i = 0; i < count; i++) {
    const x = clampX(84 + i * laneStep + offset);
    events.push({
      delay: startDelay + i * 0.34,
      kind: 'cruise_missile',
      x,
      vx: 0,
      vy: 310,
      pattern: 'straight',
      formationTag: 'cruise',
    });
  }
  return startDelay + count * 0.34 + 1.1;
}

function addSupplyTransport(
  events: WaveSpawnEvent[],
  delay: number,
  rng: () => number,
): void {
  const fromLeft = rng() < 0.5;
  events.push({
    delay,
    kind: 'supply_transport',
    x: fromLeft ? 26 : FIELD_W - 26,
    y: Math.round(112 + rng() * 62),
    vx: fromLeft ? 78 : -78,
    vy: 6,
    pattern: fromLeft ? 'cross_right' : 'cross_left',
    formationTag: 'supply',
  });
}

function addEliteMidBoss(
  events: WaveSpawnEvent[],
  startDelay: number,
  theaterId: TheaterId,
  extraEscort: boolean,
): number {
  events.push({
    delay: startDelay,
    kind: 'elite_leader',
    x: FIELD_W / 2,
    pattern: 'hover_line',
    formationTag: 'elite',
    isElite: true,
  });

  if (theaterId === 'ocean') {
    events.push(
      { delay: startDelay + 0.3, kind: 'interceptor', x: 148, pattern: 'escort', formationTag: 'elite' },
      { delay: startDelay + 0.3, kind: 'interceptor', x: 412, pattern: 'escort', formationTag: 'elite' },
    );
  } else if (theaterId === 'canyon') {
    events.push(
      { delay: startDelay + 0.35, kind: 'ace_fox', x: 140, pattern: 'dive_right', formationTag: 'elite' },
      { delay: startDelay + 0.35, kind: 'ace_fox', x: 420, pattern: 'dive_left', formationTag: 'elite' },
    );
  } else if (theaterId === 'arctic') {
    events.push(
      { delay: startDelay + 0.3, kind: 'aegis_drone', x: 186, pattern: 'escort', formationTag: 'elite' },
      { delay: startDelay + 0.3, kind: 'aegis_drone', x: 374, pattern: 'escort', formationTag: 'elite' },
    );
  } else if (theaterId === 'desert') {
    events.push(
      { delay: startDelay + 0.3, kind: 'gunship', x: 150, pattern: 'hover_line', formationTag: 'elite' },
      { delay: startDelay + 0.3, kind: 'aegis_drone', x: 410, pattern: 'escort', formationTag: 'elite' },
    );
  } else if (theaterId === 'nightcity') {
    events.push(
      { delay: startDelay + 0.25, kind: 'ew_jammer', x: 155, pattern: 'hover_line', formationTag: 'elite' },
      { delay: startDelay + 0.55, kind: 'stealth_striker', x: 405, pattern: 'dive_left', formationTag: 'elite' },
    );
  } else {
    events.push(
      { delay: startDelay + 0.25, kind: 'aegis_drone', x: 184, pattern: 'escort', formationTag: 'elite' },
      { delay: startDelay + 0.25, kind: 'ew_jammer', x: 376, pattern: 'hover_line', formationTag: 'elite' },
      { delay: startDelay + 0.65, kind: 'stealth_striker', x: 120, pattern: 'dive_right', formationTag: 'elite' },
    );
  }

  if (extraEscort) {
    events.push({
      delay: startDelay + 0.85,
      kind: 'ace_fox',
      x: FIELD_W / 2 + 125,
      pattern: 'dive_left',
      formationTag: 'elite',
      isElite: true,
    });
  }

  return startDelay + 2.4;
}

export function buildWaveSchedule(
  theaterId: TheaterId,
  waveInTheater: number,
  globalWave: number,
  difficulty: DifficultyId,
  rng: () => number,
  dailyModifierIds: string[] = [],
): { events: WaveSpawnEvent[]; totalCount: number; formationTitle: string } {
  if (waveInTheater >= 5) {
    return {
      events: [],
      totalCount: 0,
      formationTitle: '战区旗舰接敌空域',
    };
  }

  const mods = new Set(dailyModifierIds);
  const diffPace = difficulty === 'realistic' ? 0.84 : difficulty === 'ace' ? 0.91 : 1.0;
  const wavePace = Math.max(0.68, diffPace - Math.min(0.18, (globalWave - 1) * 0.006));
  const extraScale = (difficulty === 'realistic' ? 1 : 0) + (globalWave >= 18 ? 1 : 0);

  const events: WaveSpawnEvent[] = [];
  let cursor = 0.45;
  let formationTitle = '楔形截击编队';

  if (theaterId === 'ocean') {
    if (waveInTheater === 1) {
      formationTitle = '楔形截击编队';
      cursor = addVChevron(events, cursor, 280, 'interceptor', 2, 0.34 * wavePace);
      cursor = addPincerAmbush(events, cursor, 'interceptor', 2, 0.55 * wavePace);
      cursor = addBomberAegisEscort(events, cursor, 280, 'bomber', false);
    } else if (waveInTheater === 2) {
      formationTitle = '双翼钳形与蜂群突袭';
      cursor = addPincerAmbush(events, cursor, 'interceptor', 2 + extraScale, 0.5 * wavePace);
      cursor = addDroneSwarmWave(events, cursor, 6 + extraScale, rng() < 0.5);
      cursor = addBomberAegisEscort(events, cursor, 180 + rng() * 200, 'bomber', false);
    } else if (waveInTheater === 3) {
      formationTitle = '中队旗舰强攻阵';
      cursor = addVChevron(events, cursor, 280, 'interceptor', 2, 0.3 * wavePace);
      cursor = addEliteMidBoss(events, cursor, theaterId, difficulty === 'realistic');
      cursor = addPincerAmbush(events, cursor, 'ace_fox', 1, 0.6 * wavePace);
    } else {
      formationTitle = '远洋重轰饱和压境';
      cursor = addBomberAegisEscort(events, cursor, 175, 'bomber', false);
      cursor = addBomberAegisEscort(events, cursor - 0.5, 385, 'bomber', false);
      cursor = addDroneSwarmWave(events, cursor, 7 + extraScale, true);
      cursor = addPincerAmbush(events, cursor, 'ace_fox', 1 + extraScale, 0.55 * wavePace);
    }
  } else if (theaterId === 'canyon') {
    if (waveInTheater === 1) {
      formationTitle = '峡谷钳形猎杀阵';
      cursor = addPincerAmbush(events, cursor, 'interceptor', 3, 0.46 * wavePace);
      cursor = addCruiseMissileCorridor(events, cursor, 3 + extraScale, rng);
      cursor = addVChevron(events, cursor, 210 + rng() * 140, 'interceptor', 2, 0.3 * wavePace);
    } else if (waveInTheater === 2) {
      formationTitle = '超音速巡航导弹走廊';
      cursor = addCruiseMissileCorridor(events, cursor, 4 + extraScale, rng);
      cursor = addPincerAmbush(events, cursor, 'ace_fox', 2, 0.58 * wavePace);
      cursor = addDroneSwarmWave(events, cursor, 6, rng() < 0.5);
    } else if (waveInTheater === 3) {
      formationTitle = '赤岩中队旗舰强攻阵';
      cursor = addDroneSwarmWave(events, cursor, 6, true);
      cursor = addEliteMidBoss(events, cursor, theaterId, difficulty !== 'standard');
      cursor = addCruiseMissileCorridor(events, cursor, 3 + extraScale, rng);
    } else {
      formationTitle = '王牌双翼夹击走廊';
      cursor = addPincerAmbush(events, cursor, 'ace_fox', 2 + extraScale, 0.52 * wavePace);
      cursor = addBomberAegisEscort(events, cursor, 280, 'bomber', false);
      cursor = addCruiseMissileCorridor(events, cursor, 4 + extraScale, rng);
      cursor = addVChevron(events, cursor, 280, 'interceptor', 2, 0.28 * wavePace);
    }
  } else if (theaterId === 'arctic') {
    if (waveInTheater === 1) {
      formationTitle = '重轰护盾楔阵';
      cursor = addBomberAegisEscort(events, cursor, 280, 'bomber', true);
      cursor = addVChevron(events, cursor, 200 + rng() * 160, 'interceptor', 2, 0.32 * wavePace);
      cursor = addBomberAegisEscort(events, cursor, 190, 'gunship', true);
    } else if (waveInTheater === 2) {
      formationTitle = '极地装甲炮艇纵队';
      cursor = addBomberAegisEscort(events, cursor, 180, 'gunship', true);
      cursor = addBomberAegisEscort(events, cursor - 0.3, 380, 'bomber', true);
      cursor = addDroneSwarmWave(events, cursor, 7 + extraScale, rng() < 0.5);
    } else if (waveInTheater === 3) {
      formationTitle = '极昼中队旗舰护盾阵';
      cursor = addPincerAmbush(events, cursor, 'interceptor', 2, 0.45 * wavePace);
      cursor = addEliteMidBoss(events, cursor, theaterId, difficulty !== 'standard');
      cursor = addBomberAegisEscort(events, cursor, 280, 'gunship', true);
    } else {
      formationTitle = '冰原炮艇蜂群合围';
      cursor = addDroneSwarmWave(events, cursor, 8, false);
      cursor = addBomberAegisEscort(events, cursor, 165, 'gunship', true);
      cursor = addBomberAegisEscort(events, cursor - 0.4, 395, 'gunship', true);
      cursor = addPincerAmbush(events, cursor, 'ace_fox', 1 + extraScale, 0.5 * wavePace);
    }
  } else if (theaterId === 'desert') {
    if (waveInTheater === 1) {
      formationTitle = '沙暴炮艇与导弹走廊';
      cursor = addCruiseMissileCorridor(events, cursor, 4, rng);
      cursor = addBomberAegisEscort(events, cursor, 280, 'gunship', true);
      cursor = addPincerAmbush(events, cursor, 'interceptor', 2 + extraScale, 0.44 * wavePace);
    } else if (waveInTheater === 2) {
      formationTitle = '炼油走廊重炮火网';
      cursor = addBomberAegisEscort(events, cursor, 170, 'gunship', false);
      cursor = addBomberAegisEscort(events, cursor - 0.5, 390, 'gunship', true);
      cursor = addCruiseMissileCorridor(events, cursor, 5 + extraScale, rng);
    } else if (waveInTheater === 3) {
      formationTitle = '沙暴中队旗舰重装阵';
      cursor = addVChevron(events, cursor, 280, 'interceptor', 2, 0.28 * wavePace);
      cursor = addEliteMidBoss(events, cursor, theaterId, difficulty !== 'standard');
      cursor = addCruiseMissileCorridor(events, cursor, 4 + extraScale, rng);
    } else {
      formationTitle = '双走廊巡航弹饱和打击';
      cursor = addCruiseMissileCorridor(events, cursor, 4, rng);
      cursor = addPincerAmbush(events, cursor, 'ace_fox', 2, 0.48 * wavePace);
      cursor = addBomberAegisEscort(events, cursor, 280, 'gunship', true);
      cursor = addCruiseMissileCorridor(events, cursor, 5 + extraScale, rng);
    }
  } else if (theaterId === 'nightcity') {
    if (waveInTheater === 1) {
      formationTitle = '电子压制隐身突袭';
      cursor = addEwStealthRaid(events, cursor, 280, 3 + extraScale);
      cursor = addDroneSwarmWave(events, cursor, 6, true);
      cursor = addPincerAmbush(events, cursor, 'ace_fox', 1, 0.52 * wavePace);
    } else if (waveInTheater === 2) {
      formationTitle = '全频干扰双翼伏击';
      cursor = addEwStealthRaid(events, cursor, 165, 2 + extraScale);
      cursor = addEwStealthRaid(events, cursor - 0.6, 395, 2 + extraScale);
      cursor = addBomberAegisEscort(events, cursor, 280, 'bomber', true);
    } else if (waveInTheater === 3) {
      formationTitle = '暗夜中队旗舰电子阵';
      cursor = addDroneSwarmWave(events, cursor, 7, false);
      cursor = addEliteMidBoss(events, cursor, theaterId, difficulty !== 'standard');
      cursor = addEwStealthRaid(events, cursor, 280, 2 + extraScale);
    } else {
      formationTitle = '夜影猎杀与蜂群阻击';
      cursor = addEwStealthRaid(events, cursor, 220, 3);
      cursor = addCruiseMissileCorridor(events, cursor, 4, rng);
      cursor = addDroneSwarmWave(events, cursor, 8 + extraScale, true);
      cursor = addPincerAmbush(events, cursor, 'stealth_striker', 2, 0.46 * wavePace);
    }
  } else {
    // stratosphere — combined arms apex
    if (waveInTheater === 1) {
      formationTitle = '平流层全谱系拦截网';
      cursor = addEwStealthRaid(events, cursor, 280, 3);
      cursor = addBomberAegisEscort(events, cursor, 180, 'gunship', true);
      cursor = addCruiseMissileCorridor(events, cursor, 4 + extraScale, rng);
    } else if (waveInTheater === 2) {
      formationTitle = '轨道蜂群与重炮合击';
      cursor = addDroneSwarmWave(events, cursor, 8 + extraScale, rng() < 0.5);
      cursor = addBomberAegisEscort(events, cursor, 170, 'gunship', true);
      cursor = addBomberAegisEscort(events, cursor - 0.4, 390, 'gunship', true);
      cursor = addEwStealthRaid(events, cursor, 280, 2 + extraScale);
    } else if (waveInTheater === 3) {
      formationTitle = '天穹近卫旗舰混编阵';
      cursor = addCruiseMissileCorridor(events, cursor, 4, rng);
      cursor = addEliteMidBoss(events, cursor, theaterId, true);
      cursor = addPincerAmbush(events, cursor, 'stealth_striker', 2, 0.46 * wavePace);
    } else {
      formationTitle = '苍穹决战前哨全压制';
      cursor = addEwStealthRaid(events, cursor, 170, 2);
      cursor = addBomberAegisEscort(events, cursor - 0.3, 390, 'gunship', true);
      cursor = addDroneSwarmWave(events, cursor, 8 + extraScale, true);
      cursor = addPincerAmbush(events, cursor, 'ace_fox', 2 + extraScale, 0.44 * wavePace);
      cursor = addCruiseMissileCorridor(events, cursor, 5 + extraScale, rng);
    }
  }

  // Endless high-wave reinforcement burst
  if (globalWave >= 25) {
    const bonusPairs = Math.min(3, Math.floor((globalWave - 21) / 5));
    cursor = addPincerAmbush(events, cursor, 'ace_fox', bonusPairs, 0.42 * wavePace);
  }

  // Daily tactical modifiers hooks
  if (mods.has('swarm_alert')) {
    cursor = addDroneSwarmWave(events, cursor * 0.75, 7, rng() < 0.5);
  }
  if (mods.has('jammed_skies')) {
    events.push({
      delay: Math.max(1.2, cursor * 0.45),
      kind: 'ew_jammer',
      x: clampX(140 + rng() * 280),
      pattern: 'hover_line',
      formationTag: 'ew_raid',
    });
  }
  if (mods.has('ace_duel') || mods.has('elite_surge')) {
    events.push({
      delay: Math.max(1.8, cursor * 0.65),
      kind: 'ace_fox',
      x: clampX(130 + rng() * 300),
      pattern: rng() < 0.5 ? 'dive_left' : 'dive_right',
      formationTag: 'pincer',
      isElite: true,
    });
  }

  // Occasional supply transport crossing (guaranteed on wave 2/4 with double_supply)
  const shouldSpawnSupply =
    mods.has('double_supply')
      ? waveInTheater === 2 || waveInTheater === 4
      : (waveInTheater === 2 || waveInTheater === 4) && rng() < 0.55;
  if (shouldSpawnSupply) {
    addSupplyTransport(events, Math.max(2.2, cursor * 0.52), rng);
  }

  events.sort((a, b) => a.delay - b.delay);

  return {
    events,
    totalCount: events.length,
    formationTitle,
  };
}
