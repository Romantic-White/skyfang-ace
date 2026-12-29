import type { EnemyKind, EnemySpriteKey, TheaterSpec } from '../types';
import type { WaveSpawnEvent } from '../data/waves';
import {
  PLAYFIELD_W,
  type BossPartState,
  type DifficultyConfig,
  type EnemyBullet,
  type EnemyEntity,
  type Particle,
} from './combatTypes';

export interface EnemyBehaviorCallbacks {
  nextId: () => number;
  getPlayerPos: () => { x: number; y: number };
  getWorldH: () => number;
  getGlobalWave: () => number;
  getDifficulty: () => DifficultyConfig;
  getDamageMult: () => number;
  countBossDrones: () => number;
  fireBullet: (bullet: Omit<EnemyBullet, 'id' | 'grazed'>) => void;
  spawnMissile: (x: number, y: number, speed: number, damage: number) => void;
  spawnTelegraphLaser: (
    ownerId: number,
    x1: number,
    y1: number,
    tx: number,
    ty: number,
    width: number,
    color: string,
    duration?: number,
    damage?: number,
  ) => void;
  spawnDroneEscort: (x: number, y: number) => void;
  triggerBossEcmPulse: (x: number, y: number) => void;
  spawnParticle: (particle: Particle) => void;
  onBossPhaseShift: (boss: EnemyEntity, newPhase: number) => void;
}

const ENEMY_SPRITE_MAP: Record<Exclude<EnemyKind, 'boss'>, EnemySpriteKey> = {
  interceptor: 'interceptor',
  bomber: 'bomber',
  ace_fox: 'ace_fox',
  drone_swarm: 'interceptor',
  ew_jammer: 'ew_jammer',
  gunship: 'gunship',
  cruise_missile: 'stealth_striker',
  aegis_drone: 'ew_jammer',
  stealth_striker: 'stealth_striker',
  supply_transport: 'supply_transport',
  elite_leader: 'ace_fox',
};

export function createEnemyEntity(
  ev: WaveSpawnEvent,
  id: number,
  globalWave: number,
  endlessMode: boolean,
  diff: DifficultyConfig,
  rng: () => number,
): EnemyEntity {
  const waveScale =
    (1 + (globalWave - 1) * 0.14 + (endlessMode ? Math.max(0, globalWave - 20) * 0.09 : 0)) *
    diff.enemyHpMult *
    (ev.isElite ? 1.32 : 1);

  const kind = ev.kind;
  const pattern = ev.pattern ?? 'straight';
  const spriteKey = ENEMY_SPRITE_MAP[kind];

  let baseHp = 44;
  let width = 58;
  let height = 66;
  let radius = 22;
  let scoreValue = 180;
  let meritValue = 2;
  let vx = ev.vx ?? (rng() - 0.5) * 60;
  let vy = ev.vy ?? 112 + rng() * 40;
  let hoverY = 140 + rng() * 75;
  let fireTimer = 0.75 + rng() * 0.7;
  let stealthAlpha = 1;
  let spawnY = ev.y ?? -54;

  switch (kind) {
    case 'interceptor':
      baseHp = 42;
      width = 58;
      height = 66;
      radius = 22;
      scoreValue = 180;
      meritValue = 2;
      vy = ev.vy ?? 116 + rng() * 42;
      break;

    case 'bomber':
      baseHp = 142;
      width = 88;
      height = 82;
      radius = 34;
      scoreValue = 440;
      meritValue = 5;
      vx = ev.vx ?? (rng() - 0.5) * 30;
      vy = ev.vy ?? 64 + rng() * 18;
      hoverY = 138 + rng() * 54;
      spawnY = ev.y ?? -68;
      fireTimer = 1.0 + rng() * 0.6;
      break;

    case 'ace_fox':
      baseHp = 104;
      width = 68;
      height = 76;
      radius = 26;
      scoreValue = 580;
      meritValue = 7;
      vx = ev.vx ?? (ev.x < PLAYFIELD_W / 2 ? 92 : -92);
      vy = ev.vy ?? 96;
      hoverY = 165 + rng() * 65;
      spawnY = ev.y ?? -62;
      fireTimer = 1.15 + rng() * 0.5;
      break;

    case 'drone_swarm':
      baseHp = 22;
      width = 34;
      height = 34;
      radius = 15;
      scoreValue = 95;
      meritValue = 1;
      vx = ev.vx ?? (rng() - 0.5) * 75;
      vy = ev.vy ?? 148 + rng() * 35;
      spawnY = ev.y ?? -32;
      fireTimer = 1.2 + rng() * 1.1;
      break;

    case 'ew_jammer':
      baseHp = 155;
      width = 84;
      height = 80;
      radius = 32;
      scoreValue = 620;
      meritValue = 8;
      vx = ev.vx ?? 44;
      vy = ev.vy ?? 72;
      hoverY = 122 + rng() * 44;
      spawnY = ev.y ?? -66;
      fireTimer = 1.7 + rng() * 0.5;
      break;

    case 'gunship':
      baseHp = 210;
      width = 92;
      height = 86;
      radius = 36;
      scoreValue = 680;
      meritValue = 8;
      vx = ev.vx ?? 36;
      vy = ev.vy ?? 58;
      hoverY = 148 + rng() * 48;
      spawnY = ev.y ?? -72;
      fireTimer = 1.25 + rng() * 0.45;
      break;

    case 'cruise_missile':
      baseHp = 38;
      width = 24;
      height = 48;
      radius = 16;
      scoreValue = 420;
      meritValue = 4;
      vx = ev.vx ?? 0;
      vy = (ev.vy ?? 310) * diff.bulletSpeedMult;
      spawnY = ev.y ?? -46;
      fireTimer = 999;
      break;

    case 'aegis_drone':
      baseHp = 92;
      width = 48;
      height = 48;
      radius = 22;
      scoreValue = 360;
      meritValue = 5;
      vx = ev.vx ?? 40;
      vy = ev.vy ?? 78;
      hoverY = 152 + rng() * 48;
      spawnY = ev.y ?? -44;
      fireTimer = 1.85 + rng() * 0.6;
      break;

    case 'stealth_striker':
      baseHp = 88;
      width = 64;
      height = 70;
      radius = 24;
      scoreValue = 610;
      meritValue = 7;
      vx = ev.vx ?? (ev.x < PLAYFIELD_W / 2 ? 78 : -78);
      vy = ev.vy ?? 108;
      hoverY = 178 + rng() * 72;
      spawnY = ev.y ?? -58;
      fireTimer = 1.15 + rng() * 0.5;
      stealthAlpha = 0.22;
      break;

    case 'supply_transport':
      baseHp = 148;
      width = 96;
      height = 84;
      radius = 36;
      scoreValue = 950;
      meritValue = 12;
      vx = ev.vx ?? (ev.x < PLAYFIELD_W / 2 ? 82 : -82);
      vy = ev.vy ?? 6;
      spawnY = ev.y ?? 128;
      fireTimer = 999;
      break;

    case 'elite_leader':
      baseHp = 480;
      width = 92;
      height = 102;
      radius = 38;
      scoreValue = 1950;
      meritValue = 22;
      vx = 0;
      vy = 76;
      hoverY = 154;
      spawnY = ev.y ?? -84;
      fireTimer = 1.35;
      break;
  }

  const maxHp = Math.max(12, Math.round(baseHp * waveScale));

  return {
    id,
    kind,
    spriteKey,
    codexKey: kind,
    x: ev.x,
    y: spawnY,
    vx,
    vy,
    width,
    height,
    radius,
    hp: maxHp,
    maxHp,
    scoreValue: Math.round(scoreValue * (ev.isElite ? 1.35 : 1)),
    meritValue: Math.round(meritValue * (ev.isElite ? 1.3 : 1)),
    fireTimer,
    altFireTimer: 2.3 + rng() * 0.8,
    age: 0,
    flash: 0,
    damageSmokeTimer: 0,
    patternSeed: rng() * Math.PI * 2,
    pattern,
    hoverY,
    isElite: ev.isElite || kind === 'elite_leader',
    bossPhase: 1,
    phase2Threshold: 0,
    stealthAlpha,
    revealTimer: 0,
    shieldedByAegis: false,
    burnTimer: 0,
    burnDps: 0,
    stunTimer: 0,
    gunshipSweepPhase: 0,
  };
}

export function createBossEntity(
  theater: TheaterSpec,
  id: number,
  globalWave: number,
  endlessMode: boolean,
  diff: DifficultyConfig,
  isBossRush: boolean,
): EnemyEntity {
  const endlessBoost = endlessMode ? 1 + Math.max(0, globalWave - 15) * 0.14 : 1;
  const rushScale = isBossRush ? 0.92 : 1;
  const totalHp = Math.round(theater.boss.baseHp * endlessBoost * diff.enemyHpMult * rushScale);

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
      fireTimer: 1.35 + idx * 0.5,
      flash: 0,
      smokeTimer: 0,
      phaseOffset: idx * Math.PI,
      sweepAngle: -0.7,
    };
  });

  return {
    id,
    kind: 'boss',
    spriteKey: theater.boss.spriteKey,
    bossId: theater.boss.id,
    codexKey: theater.boss.id,
    dualAce: theater.boss.dualAce,
    x: PLAYFIELD_W / 2,
    y: -120,
    vx: 0,
    vy: 72,
    width: theater.boss.width,
    height: theater.boss.height,
    radius: 56,
    hp: totalHp,
    maxHp: totalHp,
    scoreValue: 5500 + theater.index * 2400,
    meritValue: 48 + theater.index * 18,
    fireTimer: 2.0,
    altFireTimer: 3.5,
    age: 0,
    flash: 0,
    damageSmokeTimer: 0,
    patternSeed: 0,
    pattern: 'hover_line',
    hoverY: 204,
    bossPhase: 1,
    phase2Threshold: theater.boss.phase2Threshold,
    phase3Threshold: theater.boss.phase3Threshold,
    stealthAlpha: 1,
    revealTimer: 0,
    shieldedByAegis: false,
    burnTimer: 0,
    burnDps: 0,
    stunTimer: 0,
    gunshipSweepPhase: 0,
    parts,
  };
}

export function getBossPartPosition(boss: EnemyEntity, part: BossPartState): { x: number; y: number } {
  if (boss.dualAce) {
    const speedMul = boss.bossPhase >= 2 ? 1.92 : 1.45;
    const t = boss.age * speedMul + part.phaseOffset;
    if (boss.bossPhase >= 2) {
      // Aggressive figure-8 weave when enraged or single twin remains
      return {
        x: PLAYFIELD_W / 2 + Math.sin(t) * 188,
        y: 204 + Math.sin(t * 2) * 52,
      };
    }
    return {
      x: PLAYFIELD_W / 2 + Math.sin(t) * 168,
      y: 208 + Math.cos(t * 1.35) * 48,
    };
  }
  return {
    x: boss.x + part.offsetX,
    y: boss.y + part.offsetY,
  };
}

/**
 * Updates movement and firing for one non-boss enemy.
 * Returns true if the enemy left the playfield and should be removed.
 */
export function updateNonBossEnemy(
  en: EnemyEntity,
  dt: number,
  enemies: EnemyEntity[],
  cb: EnemyBehaviorCallbacks,
): boolean {
  const diff = cb.getDifficulty();
  const bSpd = diff.bulletSpeedMult;
  const dmgMul = diff.enemyDamageMult * cb.getDamageMult();
  const worldH = cb.getWorldH();
  const player = cb.getPlayerPos();
  const globalWave = cb.getGlobalWave();

  // Stunned enemies drift slightly and cannot fire
  const stunned = en.stunTimer > 0;
  const moveMul = stunned ? 0.35 : 1;

  // Stealth optical camo opacity transition
  if (en.kind === 'stealth_striker') {
    if (en.revealTimer > 0) {
      en.revealTimer = Math.max(0, en.revealTimer - dt);
      en.stealthAlpha = Math.min(1, en.stealthAlpha + dt * 6.5);
    } else {
      en.stealthAlpha = Math.max(0.22, en.stealthAlpha - dt * 1.8);
    }
  } else {
    en.stealthAlpha = 1;
  }

  // HVT Ace Intruder: agile upper-airspace patrol while timer > 0, then boosts off harmlessly
  if (en.isHvt) {
    en.hvtTimer = Math.max(0, (en.hvtTimer ?? 0) - dt);
    if (en.hvtTimer <= 0) {
      en.vx += (en.x < PLAYFIELD_W / 2 ? -240 : 240) * dt;
      en.vy = Math.min(-260, en.vy - 520 * dt);
      en.x += en.vx * dt;
      en.y += en.vy * dt;
      return en.y < -85 || en.x < -80 || en.x > PLAYFIELD_W + 80;
    }

    if (en.y < en.hoverY) {
      en.y += Math.max(120, en.vy) * dt * moveMul;
    } else {
      const targetX = PLAYFIELD_W / 2 + Math.sin(en.age * 1.95 + en.patternSeed) * 188;
      const targetY = en.hoverY + Math.sin(en.age * 3.1 + en.patternSeed) * 42;
      en.x += (targetX - en.x) * Math.min(1, dt * 3.6) * moveMul;
      en.y += (targetY - en.y) * Math.min(1, dt * 3.6) * moveMul;
    }
    en.x = Math.max(36, Math.min(PLAYFIELD_W - 36, en.x));

    if (!stunned && en.y >= 32 && en.y <= worldH - 140) {
      en.fireTimer -= dt;
      en.altFireTimer -= dt;
      if (en.fireTimer <= 0) {
        en.fireTimer = 2.05;
        cb.spawnTelegraphLaser(
          en.id,
          en.x,
          en.y + 22,
          player.x,
          player.y,
          15,
          '#f5c451',
          0.86,
          Math.round(17 * dmgMul),
        );
      }
      if (en.altFireTimer <= 0) {
        en.altFireTimer = 1.5;
        const base = Math.atan2(player.y - en.y, player.x - en.x);
        for (const off of [-0.16, 0, 0.16]) {
          cb.fireBullet({
            x: en.x,
            y: en.y + 18,
            vx: Math.cos(base + off) * 305 * bSpd,
            vy: Math.sin(base + off) * 305 * bSpd,
            radius: 4.2,
            damage: Math.round(12 * dmgMul),
            kind: 'tracer',
            life: 5,
          });
        }
      }
    }
    return false;
  }

  // Movement by SpawnPattern & Kind
  if (en.kind === 'supply_transport') {
    en.x += en.vx * dt * moveMul;
    en.y += (en.vy + Math.sin(en.age * 2.2) * 18) * dt * moveMul;
    if (en.x < -75 || en.x > PLAYFIELD_W + 75 || en.y > worldH + 90) {
      return true;
    }
    return false;
  }

  if (en.kind === 'cruise_missile') {
    en.x += en.vx * dt;
    en.y += en.vy * dt;
    // Supersonic exhaust trail
    if (Math.random() < 0.7) {
      cb.spawnParticle({
        x: en.x + (Math.random() - 0.5) * 3,
        y: en.y - 22,
        vx: (Math.random() - 0.5) * 14,
        vy: -38,
        size: 3.4,
        endSize: 10.5,
        life: 0.3,
        maxLife: 0.3,
        color: 'rgba(210, 218, 228, 0.42)',
        kind: 'missile_smoke',
      });
    }
    return en.y > worldH + 80;
  }

  if (en.kind === 'elite_leader') {
    if (en.y < en.hoverY) {
      en.y += en.vy * dt * moveMul;
    } else {
      en.x = PLAYFIELD_W / 2 + Math.sin(en.age * 1.25) * 155;
      en.y = en.hoverY + Math.cos(en.age * 1.9) * 24;
    }
  } else if (en.pattern === 'hover_line') {
    if (en.y < en.hoverY) {
      en.y += Math.max(75, en.vy) * dt * moveMul;
    } else {
      const patrolAmp = en.kind === 'ew_jammer' ? 125 : en.kind === 'gunship' ? 92 : 76;
      en.x += Math.cos(en.age * 1.15 + en.patternSeed) * patrolAmp * 0.9 * dt * moveMul;
      en.y += Math.sin(en.age * 1.8 + en.patternSeed) * 14 * dt * moveMul;
    }
  } else if (en.pattern === 'escort') {
    // Follow nearest heavy/elite ally if present, otherwise patrol mid-top
    const anchor = enemies.find(
      (o) =>
        o.id !== en.id &&
        (o.kind === 'elite_leader' || o.kind === 'gunship' || o.kind === 'bomber' || o.kind === 'boss'),
    );
    if (anchor) {
      const side = en.patternSeed % 2 < 1 ? -1 : 1;
      const targetX = Math.max(46, Math.min(PLAYFIELD_W - 46, anchor.x + side * 74));
      const targetY = Math.max(72, Math.min(worldH * 0.45, anchor.y + 18));
      en.x += (targetX - en.x) * Math.min(1, dt * 2.8) * moveMul;
      en.y += (targetY - en.y) * Math.min(1, dt * 2.8) * moveMul;
    } else if (en.y < en.hoverY) {
      en.y += 95 * dt * moveMul;
    } else {
      en.x += Math.sin(en.age * 2.1 + en.patternSeed) * 84 * dt * moveMul;
      en.y += 22 * dt * moveMul;
    }
  } else if (en.pattern === 'dive_left' || en.pattern === 'dive_right') {
    const dir = en.pattern === 'dive_right' ? 1 : -1;
    const curve = Math.cos(Math.min(Math.PI, en.age * 1.15));
    en.x += (en.vx * 0.7 + dir * 75 * curve) * dt * moveMul;
    en.y += (en.vy + Math.sin(en.age * 2) * 16) * dt * moveMul;
  } else if (en.pattern === 'cross_left' || en.pattern === 'cross_right') {
    en.x += en.vx * dt * moveMul;
    en.y += (en.vy + Math.sin(en.age * 2.5 + en.patternSeed) * 20) * dt * moveMul;
  } else if (en.pattern === 'sine') {
    const amp = en.kind === 'drone_swarm' ? 130 : 88;
    const freq = en.kind === 'drone_swarm' ? 3.8 : 2.6;
    en.x += (en.vx * 0.45 + Math.sin(en.age * freq + en.patternSeed) * amp) * dt * moveMul;
    en.y += en.vy * dt * moveMul;
  } else {
    // straight
    en.x += (en.vx + Math.sin(en.age * 2.4 + en.patternSeed) * 32) * dt * moveMul;
    en.y += en.vy * dt * moveMul;
  }

  // Keep non-crossing enemies inside horizontal bounds
  if (en.pattern !== 'cross_left' && en.pattern !== 'cross_right') {
    en.x = Math.max(30, Math.min(PLAYFIELD_W - 30, en.x));
  } else if (en.x < -70 || en.x > PLAYFIELD_W + 70) {
    return true;
  }

  // Hovering enemies eventually disengage gracefully after long stay (except elite_leader)
  if (en.kind !== 'elite_leader' && (en.pattern === 'hover_line' || en.pattern === 'escort') && en.age > 18) {
    en.y += 95 * dt;
  }

  if (en.y > worldH + 92) {
    return true;
  }

  // Firing logic (skipped if stunned or off-screen)
  if (stunned || en.y < 32 || en.y > worldH - 140) {
    return false;
  }

  en.fireTimer -= dt;
  en.altFireTimer -= dt;

  switch (en.kind) {
    case 'interceptor': {
      if (en.fireTimer <= 0) {
        en.fireTimer = Math.max(1.15, 1.95 - globalWave * 0.03);
        const ang = Math.atan2(player.y - en.y, player.x - en.x);
        for (const off of [-0.07, 0.07]) {
          cb.fireBullet({
            x: en.x,
            y: en.y + 18,
            vx: Math.cos(ang + off) * 265 * bSpd,
            vy: Math.sin(ang + off) * 265 * bSpd,
            radius: 4.1,
            damage: Math.round(11 * dmgMul),
            kind: 'tracer',
            life: 5.5,
          });
        }
      }
      break;
    }

    case 'drone_swarm': {
      if (en.fireTimer <= 0) {
        en.fireTimer = 1.75;
        const ang = Math.atan2(player.y - en.y, player.x - en.x);
        cb.fireBullet({
          x: en.x,
          y: en.y + 10,
          vx: Math.cos(ang) * 255 * bSpd,
          vy: Math.sin(ang) * 255 * bSpd,
          radius: 3.6,
          damage: Math.round(8 * dmgMul),
          kind: 'tracer',
          life: 4.5,
        });
      }
      break;
    }

    case 'bomber': {
      if (en.fireTimer <= 0) {
        en.fireTimer = Math.max(1.45, 2.25 - globalWave * 0.025);
        for (const angOff of [-0.28, 0, 0.28]) {
          const ang = Math.PI / 2 + angOff;
          cb.fireBullet({
            x: en.x,
            y: en.y + 24,
            vx: Math.cos(ang) * 218 * bSpd,
            vy: Math.sin(ang) * 218 * bSpd,
            radius: 4.6,
            damage: Math.round(13 * dmgMul),
            kind: 'flak',
            life: 6,
          });
        }
        if (en.altFireTimer <= 0) {
          en.altFireTimer = 3.2;
          cb.spawnMissile(en.x, en.y + 26, 218 * bSpd, Math.round(16 * dmgMul));
        }
      }
      break;
    }

    case 'ace_fox': {
      if (en.fireTimer <= 0) {
        en.fireTimer = 2.45;
        cb.spawnTelegraphLaser(
          en.id,
          en.x,
          en.y + 22,
          player.x,
          player.y,
          14,
          '#ff5238',
          0.88,
          Math.round(17 * dmgMul),
        );
      }
      if (en.altFireTimer <= 0) {
        en.altFireTimer = 1.8;
        const base = Math.atan2(player.y - en.y, player.x - en.x);
        for (const off of [-0.14, 0.14]) {
          cb.fireBullet({
            x: en.x,
            y: en.y + 18,
            vx: Math.cos(base + off) * 292 * bSpd,
            vy: Math.sin(base + off) * 292 * bSpd,
            radius: 4.1,
            damage: Math.round(12 * dmgMul),
            kind: 'tracer',
            life: 5,
          });
        }
      }
      break;
    }

    case 'ew_jammer': {
      if (en.fireTimer <= 0) {
        en.fireTimer = 2.65;
        const spokes = 6;
        for (let k = 0; k < spokes; k++) {
          const ang = (k / spokes) * Math.PI * 2 + en.age * 0.8;
          cb.fireBullet({
            x: en.x,
            y: en.y,
            vx: Math.cos(ang) * 185 * bSpd,
            vy: Math.sin(ang) * 185 * bSpd,
            radius: 4.3,
            damage: Math.round(11 * dmgMul),
            kind: 'plasma',
            life: 5.5,
          });
        }
      }
      break;
    }

    case 'gunship': {
      en.gunshipSweepPhase += dt * 1.9;
      if (en.fireTimer <= 0) {
        en.fireTimer = 1.65;
        const sweepCenter = Math.PI / 2 + Math.sin(en.gunshipSweepPhase) * 0.42;
        for (let k = -2; k <= 2; k++) {
          const ang = sweepCenter + k * 0.17;
          cb.fireBullet({
            x: en.x + k * 5,
            y: en.y + 24,
            vx: Math.cos(ang) * 232 * bSpd,
            vy: Math.sin(ang) * 232 * bSpd,
            radius: 4.6,
            damage: Math.round(13 * dmgMul),
            kind: 'flak',
            life: 5.8,
          });
        }
      }
      break;
    }

    case 'aegis_drone': {
      if (en.fireTimer <= 0) {
        en.fireTimer = 2.5;
        const ang = Math.atan2(player.y - en.y, player.x - en.x);
        cb.fireBullet({
          x: en.x,
          y: en.y + 14,
          vx: Math.cos(ang) * 205 * bSpd,
          vy: Math.sin(ang) * 205 * bSpd,
          radius: 4.2,
          damage: Math.round(10 * dmgMul),
          kind: 'plasma',
          life: 5.5,
        });
      }
      break;
    }

    case 'stealth_striker': {
      if (en.fireTimer <= 0) {
        en.fireTimer = 2.15;
        en.revealTimer = 1.7;
        en.stealthAlpha = 1;
        const base = Math.atan2(player.y - en.y, player.x - en.x);
        for (const off of [-0.18, 0, 0.18]) {
          cb.fireBullet({
            x: en.x,
            y: en.y + 18,
            vx: Math.cos(base + off) * 300 * bSpd,
            vy: Math.sin(base + off) * 300 * bSpd,
            radius: 4.1,
            damage: Math.round(13 * dmgMul),
            kind: 'plasma',
            life: 5,
          });
        }
      }
      break;
    }

    case 'elite_leader': {
      if (en.fireTimer <= 0) {
        en.fireTimer = 1.55;
        const base = Math.atan2(player.y - en.y, player.x - en.x);
        for (let k = -2; k <= 2; k++) {
          const ang = base + k * 0.15;
          cb.fireBullet({
            x: en.x,
            y: en.y + 24,
            vx: Math.cos(ang) * 265 * bSpd,
            vy: Math.sin(ang) * 265 * bSpd,
            radius: 4.5,
            damage: Math.round(14 * dmgMul),
            kind: k % 2 === 0 ? 'flak' : 'tracer',
            life: 5.8,
          });
        }
      }
      if (en.altFireTimer <= 0) {
        en.altFireTimer = 3.1;
        cb.spawnMissile(en.x - 20, en.y + 16, 226 * bSpd, Math.round(16 * dmgMul));
        cb.spawnMissile(en.x + 20, en.y + 16, 226 * bSpd, Math.round(16 * dmgMul));
        cb.spawnTelegraphLaser(
          en.id,
          en.x,
          en.y + 26,
          player.x,
          player.y,
          17,
          '#ff6838',
          0.92,
          Math.round(18 * dmgMul),
        );
      }
      break;
    }
  }

  return false;
}

export function checkBossPhaseTransition(boss: EnemyEntity, cb: EnemyBehaviorCallbacks): void {
  if (boss.kind !== 'boss' || boss.maxHp <= 0) return;
  const ratio = boss.hp / boss.maxHp;

  // Special Red Fox Duo enrage: losing one twin immediately triggers Phase 2!
  const destroyedCount = boss.parts ? boss.parts.filter((p) => p.destroyed).length : 0;
  if (boss.dualAce && destroyedCount >= 1 && boss.bossPhase < 2) {
    boss.bossPhase = 2;
    cb.onBossPhaseShift(boss, 2);
    return;
  }

  if (boss.bossPhase < 2 && ratio <= boss.phase2Threshold) {
    boss.bossPhase = 2;
    cb.onBossPhaseShift(boss, 2);
    return;
  }

  if (
    boss.phase3Threshold !== undefined &&
    boss.bossPhase < 3 &&
    ratio <= boss.phase3Threshold
  ) {
    boss.bossPhase = 3;
    cb.onBossPhaseShift(boss, 3);
  }
}

export function updateBossEntity(
  boss: EnemyEntity,
  dt: number,
  cb: EnemyBehaviorCallbacks,
): void {
  const diff = cb.getDifficulty();
  const bSpd = diff.bulletSpeedMult;
  const dmgMul = diff.enemyDamageMult * cb.getDamageMult();
  const player = cb.getPlayerPos();
  const phaseRate = boss.bossPhase === 3 ? 0.72 : boss.bossPhase === 2 ? 0.84 : 1;

  if (!boss.dualAce) {
    if (boss.y < 204) {
      boss.y += boss.vy * dt;
    } else {
      const swaySpeed = boss.bossPhase >= 2 ? 0.94 : 0.72;
      const swayAmp = boss.bossPhase >= 2 ? 118 : 100;
      boss.x = PLAYFIELD_W / 2 + Math.sin(boss.age * swaySpeed) * swayAmp;
      boss.y = 204 + Math.sin(boss.age * 1.35) * 14;
    }
  } else {
    boss.y = 204;
    boss.x = PLAYFIELD_W / 2;
  }

  checkBossPhaseTransition(boss, cb);

  if (!boss.parts) return;

  for (const part of boss.parts) {
    if (part.flash > 0) part.flash = Math.max(0, part.flash - dt * 6);
    const pos = getBossPartPosition(boss, part);

    if (part.destroyed) {
      if (!boss.dualAce) {
        part.smokeTimer -= dt;
        if (part.smokeTimer <= 0) {
          part.smokeTimer = 0.052;
          cb.spawnParticle({
            x: pos.x + (Math.random() - 0.5) * 12,
            y: pos.y + (Math.random() - 0.5) * 10,
            vx: -18 + (Math.random() - 0.5) * 20,
            vy: 56 + Math.random() * 42,
            size: 8 + Math.random() * 6,
            endSize: 28 + Math.random() * 12,
            life: 0.85,
            maxLife: 0.85,
            color: 'rgba(24, 26, 32, 0.82)',
            kind: 'smoke',
          });
          if (Math.random() < 0.3) {
            cb.spawnParticle({
              x: pos.x + (Math.random() - 0.5) * 8,
              y: pos.y,
              vx: (Math.random() - 0.5) * 55,
              vy: 35 + Math.random() * 40,
              size: 1.8,
              endSize: 0.5,
              life: 0.25,
              maxLife: 0.25,
              color: '#ff9438',
              kind: 'shrapnel',
            });
          }
        }
      }
      continue;
    }

    part.fireTimer -= dt;
    if (part.fireTimer > 0 || boss.y < 120) continue;

    switch (part.weaponType) {
      case 'spread': {
        part.fireTimer = 1.65 * phaseRate;
        const base = Math.atan2(player.y - pos.y, player.x - pos.x);
        const half = boss.bossPhase >= 2 ? 3 : 2;
        for (let k = -half; k <= half; k++) {
          const ang = base + k * 0.17;
          cb.fireBullet({
            x: pos.x,
            y: pos.y + 14,
            vx: Math.cos(ang) * 238 * bSpd,
            vy: Math.sin(ang) * 238 * bSpd,
            radius: 4.5,
            damage: Math.round(14 * dmgMul),
            kind: 'flak',
            life: 6,
          });
        }
        break;
      }

      case 'missile': {
        part.fireTimer = 2.35 * phaseRate;
        const offsets = boss.bossPhase >= 2 ? [-18, 0, 18] : [-14, 14];
        for (const ox of offsets) {
          cb.spawnMissile(pos.x + ox, pos.y + 16, 228 * bSpd, Math.round(17 * dmgMul));
        }
        break;
      }

      case 'laser': {
        part.fireTimer = 3.05 * phaseRate;
        cb.spawnTelegraphLaser(
          boss.id,
          pos.x,
          pos.y + 16,
          player.x,
          player.y,
          boss.bossPhase >= 2 ? 25 : 21,
          '#ff4838',
          0.92,
          Math.round(19 * dmgMul),
        );
        if (boss.bossPhase >= 2) {
          // Flanking tracer volley alongside laser telegraph
          const base = Math.atan2(player.y - pos.y, player.x - pos.x);
          for (const off of [-0.34, 0.34]) {
            cb.fireBullet({
              x: pos.x,
              y: pos.y + 14,
              vx: Math.cos(base + off) * 255 * bSpd,
              vy: Math.sin(base + off) * 255 * bSpd,
              radius: 4.2,
              damage: Math.round(13 * dmgMul),
              kind: 'tracer',
              life: 5.5,
            });
          }
        }
        break;
      }

      case 'burst': {
        part.fireTimer = 1.9 * phaseRate;
        const bullets = boss.bossPhase >= 2 ? 14 : 10;
        for (let k = 0; k < bullets; k++) {
          const ang = (k / bullets) * Math.PI * 2 + boss.age;
          cb.fireBullet({
            x: pos.x,
            y: pos.y,
            vx: Math.cos(ang) * 212 * bSpd,
            vy: Math.sin(ang) * 212 * bSpd,
            radius: 4.4,
            damage: Math.round(14 * dmgMul),
            kind: 'tracer',
            life: 6,
          });
        }
        break;
      }

      case 'ace': {
        part.fireTimer = (boss.bossPhase >= 2 ? 1.55 : 2.1) * phaseRate;
        cb.spawnTelegraphLaser(
          boss.id,
          pos.x,
          pos.y + 18,
          player.x,
          player.y,
          16,
          '#ff5c38',
          0.85,
          Math.round(18 * dmgMul),
        );
        const base = Math.atan2(player.y - pos.y, player.x - pos.x);
        for (const off of [-0.22, 0.22]) {
          cb.fireBullet({
            x: pos.x,
            y: pos.y + 14,
            vx: Math.cos(base + off) * 288 * bSpd,
            vy: Math.sin(base + off) * 288 * bSpd,
            radius: 4.2,
            damage: Math.round(13 * dmgMul),
            kind: 'tracer',
            life: 5,
          });
        }
        if (boss.bossPhase >= 2) {
          cb.spawnMissile(pos.x, pos.y + 16, 238 * bSpd, Math.round(16 * dmgMul));
        }
        break;
      }

      case 'flak_sweep': {
        part.fireTimer = 1.35 * phaseRate;
        part.sweepAngle = Math.sin(boss.age * 1.45 + part.phaseOffset) * 0.58;
        const center = Math.PI / 2 + part.sweepAngle;
        const spreadCount = boss.bossPhase >= 2 ? 7 : 5;
        const half = Math.floor(spreadCount / 2);
        for (let k = -half; k <= half; k++) {
          const ang = center + k * 0.14;
          cb.fireBullet({
            x: pos.x + k * 4,
            y: pos.y + 18,
            vx: Math.cos(ang) * 232 * bSpd,
            vy: Math.sin(ang) * 232 * bSpd,
            radius: 4.8,
            damage: Math.round(14 * dmgMul),
            kind: 'flak',
            life: 5.8,
          });
        }
        break;
      }

      case 'ecm': {
        part.fireTimer = 4.2 * phaseRate;
        cb.triggerBossEcmPulse(pos.x, pos.y);
        for (const ox of [-16, 16]) {
          cb.spawnMissile(pos.x + ox, pos.y + 16, 224 * bSpd, Math.round(16 * dmgMul));
        }
        break;
      }

      case 'drone_bay': {
        part.fireTimer = 4.6 * phaseRate;
        const activeDrones = cb.countBossDrones();
        if (activeDrones < 6) {
          const spawnCount = Math.min(3, 6 - activeDrones);
          for (let d = 0; d < spawnCount; d++) {
            const ox = (d - (spawnCount - 1) / 2) * 32;
            cb.spawnDroneEscort(pos.x + ox, pos.y + 22);
          }
        } else {
          // Fallback burst when drone bay cap is reached
          const base = Math.atan2(player.y - pos.y, player.x - pos.x);
          for (const off of [-0.2, 0, 0.2]) {
            cb.fireBullet({
              x: pos.x,
              y: pos.y + 16,
              vx: Math.cos(base + off) * 240 * bSpd,
              vy: Math.sin(base + off) * 240 * bSpd,
              radius: 4.3,
              damage: Math.round(13 * dmgMul),
              kind: 'plasma',
              life: 5.5,
            });
          }
        }
        break;
      }

      case 'orbital_beam': {
        part.fireTimer = (boss.bossPhase === 3 ? 2.85 : 3.6) * phaseRate;
        if (boss.bossPhase === 3) {
          // Colossal twin flanking + center orbital corridor barrage
          const lanes = [player.x, Math.max(70, player.x - 145), Math.min(PLAYFIELD_W - 70, player.x + 145)];
          for (const lx of lanes) {
            cb.spawnTelegraphLaser(
              boss.id,
              pos.x,
              pos.y + 18,
              lx,
              cb.getWorldH() + 40,
              46,
              '#ff4d5a',
              1.18,
              Math.round(23 * dmgMul),
            );
          }
        } else if (boss.bossPhase === 2) {
          for (const ox of [-52, 52]) {
            cb.spawnTelegraphLaser(
              boss.id,
              pos.x + ox,
              pos.y + 18,
              pos.x + ox + (player.x - pos.x) * 0.45,
              cb.getWorldH() + 40,
              44,
              '#66b4ff',
              1.1,
              Math.round(21 * dmgMul),
            );
          }
        } else {
          cb.spawnTelegraphLaser(
            boss.id,
            pos.x,
            pos.y + 18,
            player.x,
            cb.getWorldH() + 40,
            56,
            '#72c4ff',
            1.12,
            Math.round(20 * dmgMul),
          );
        }
        break;
      }
    }
  }
}
