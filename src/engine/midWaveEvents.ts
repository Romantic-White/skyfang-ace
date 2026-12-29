import type {
  CorridorNodeKind,
  EnemyKind,
  TheaterId,
} from '../types';
import type { WaveSpawnEvent } from '../data/waves';
import {
  PLAYFIELD_W,
  type AlliedStrike,
  type DifficultyConfig,
  type EnemyEntity,
  type HazardLane,
  type TutorialHint,
} from './combatTypes';
import { createEnemyEntity } from './enemyBehaviors';

const FIELD_MARGIN_X = 56;

function clampPlayfieldX(x: number): number {
  return Math.max(FIELD_MARGIN_X, Math.min(PLAYFIELD_W - FIELD_MARGIN_X, Math.round(x)));
}

/**
 * Creates a High-Value Target (HVT) Ace Intruder that patrols aggressively for 16s
 * before boosting off-screen if not shot down in time.
 */
export function createHvtAceEntity(
  id: number,
  globalWave: number,
  endlessMode: boolean,
  diff: DifficultyConfig,
  rng: () => number,
): EnemyEntity {
  const fromLeft = rng() < 0.5;
  const base = createEnemyEntity(
    {
      delay: 0,
      kind: 'ace_fox',
      x: fromLeft ? 96 : PLAYFIELD_W - 96,
      y: -64,
      vx: fromLeft ? 110 : -110,
      vy: 135,
      pattern: 'hover_line',
      isElite: true,
    },
    id,
    globalWave,
    endlessMode,
    diff,
    rng,
  );

  const hvtHp = Math.round(base.maxHp * 2.65);
  return {
    ...base,
    width: 76,
    height: 84,
    radius: 29,
    hp: hvtHp,
    maxHp: hvtHp,
    hoverY: 136 + rng() * 38,
    scoreValue: 2400,
    meritValue: 45,
    isElite: true,
    isHvt: true,
    hvtTimer: 16,
    hvtMaxTimer: 16,
    hvtName: '悬赏王牌 · 绯刃',
  };
}

/**
 * Adjusts a generated wave schedule according to the tactical flight corridor chosen
 * for the current sector.
 */
export function applyCorridorToWaveSchedule(
  corridor: CorridorNodeKind,
  schedule: { events: WaveSpawnEvent[]; totalCount: number; formationTitle: string },
  _theaterId: TheaterId,
  waveInTheater: number,
  rng: () => number,
): { events: WaveSpawnEvent[]; totalCount: number; formationTitle: string } {
  if (waveInTheater >= 5 || corridor === 'standard' || corridor === 'flagship') {
    return schedule;
  }

  let events = [...schedule.events];
  const lastDelay = events.length > 0 ? events[events.length - 1].delay : 3.2;

  if (corridor === 'ace_intercept') {
    events.push(
      {
        delay: Math.max(1.2, lastDelay * 0.35),
        kind: 'ace_fox',
        x: clampPlayfieldX(132),
        pattern: 'dive_right',
        formationTag: 'pincer',
        isElite: true,
      },
      {
        delay: Math.max(1.4, lastDelay * 0.38),
        kind: 'ace_fox',
        x: clampPlayfieldX(PLAYFIELD_W - 132),
        pattern: 'dive_left',
        formationTag: 'pincer',
        isElite: true,
      },
      {
        delay: Math.max(2.4, lastDelay * 0.68),
        kind: 'elite_leader',
        x: PLAYFIELD_W / 2,
        pattern: 'hover_line',
        formationTag: 'elite',
        isElite: true,
      },
    );
  } else if (corridor === 'black_market') {
    const cx = clampPlayfieldX(180 + rng() * 200);
    events.push(
      {
        delay: Math.max(1.1, lastDelay * 0.32),
        kind: 'gunship',
        x: cx,
        pattern: 'hover_line',
        formationTag: 'aegis',
        isElite: true,
      },
      {
        delay: Math.max(1.35, lastDelay * 0.36),
        kind: 'aegis_drone',
        x: clampPlayfieldX(cx - 72),
        pattern: 'escort',
        formationTag: 'aegis',
      },
      {
        delay: Math.max(2.2, lastDelay * 0.65),
        kind: 'bomber',
        x: clampPlayfieldX(PLAYFIELD_W - cx),
        pattern: 'hover_line',
        formationTag: 'aegis',
      },
      {
        delay: Math.max(2.45, lastDelay * 0.69),
        kind: 'gunship',
        x: clampPlayfieldX(PLAYFIELD_W / 2),
        pattern: 'hover_line',
        formationTag: 'aegis',
      },
    );
  } else if (corridor === 'tanker_refuel') {
    // Lighter harassing enemy screen + guaranteed supply transport crossing
    const trimmed: WaveSpawnEvent[] = [];
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.kind === 'supply_transport' || i % 3 !== 2 || trimmed.length < 5) {
        trimmed.push(ev);
      }
    }
    events = trimmed;
    const hasSupply = events.some((e) => e.kind === 'supply_transport');
    if (!hasSupply) {
      const fromLeft = rng() < 0.5;
      events.push({
        delay: Math.max(1.8, lastDelay * 0.45),
        kind: 'supply_transport',
        x: fromLeft ? 26 : PLAYFIELD_W - 26,
        y: Math.round(118 + rng() * 54),
        vx: fromLeft ? 78 : -78,
        vy: 6,
        pattern: fromLeft ? 'cross_right' : 'cross_left',
        formationTag: 'supply',
      });
    }
  } else if (corridor === 'ecm_storm') {
    const jammers: Array<{ delay: number; kind: Exclude<EnemyKind, 'boss'>; x: number }> = [
      { delay: Math.max(1.0, lastDelay * 0.25), kind: 'ew_jammer', x: clampPlayfieldX(148) },
      { delay: Math.max(2.4, lastDelay * 0.62), kind: 'ew_jammer', x: clampPlayfieldX(PLAYFIELD_W - 148) },
    ];
    for (const j of jammers) {
      events.push({
        delay: j.delay,
        kind: j.kind,
        x: j.x,
        pattern: 'hover_line',
        formationTag: 'ew_raid',
      });
    }
  }

  events.sort((a, b) => a.delay - b.delay);
  return {
    events,
    totalCount: events.length,
    formationTitle: schedule.formationTitle,
  };
}

/**
 * Spawns 6 green-white friendly artillery support rockets sweeping across upper enemy rows.
 */
export function createAlliedSupportSalvo(worldH: number, rng: () => number): AlliedStrike[] {
  const strikes: AlliedStrike[] = [];
  const count = 6;
  const span = PLAYFIELD_W - 120;
  for (let i = 0; i < count; i++) {
    const baseX = 60 + (span / (count - 1)) * i + (rng() - 0.5) * 26;
    const targetY = 112 + (i % 3) * 68 + rng() * Math.min(72, worldH * 0.14);
    strikes.push({
      x: clampPlayfieldX(baseX),
      y: -36 - i * 44 - rng() * 24,
      vy: 960 + rng() * 140,
      targetY: Math.min(worldH * 0.58, targetY),
      life: 0.28,
      detonated: false,
    });
  }
  return strikes;
}

/**
 * Creates a telegraphed vertical atmospheric lightning corridor for ECM Storm sectors.
 */
export function createHazardLane(playerX: number, rng: () => number): HazardLane {
  const nearPlayer = rng() < 0.55;
  const rawX = nearPlayer
    ? playerX + (rng() - 0.5) * 140
    : 64 + rng() * (PLAYFIELD_W - 128);
  return {
    x: clampPlayfieldX(rawX),
    width: 68,
    timer: 1.4,
    duration: 1.4,
    activeLife: 0.34,
    struck: false,
  };
}

export type TutorialStep = 'move' | 'salvo' | 'flare' | 'done';

/**
 * Lightweight 3-step diegetic first-run flight tutorial active only on Wave 1
 * when `save.tutorialDone` is false.
 */
export class FirstRunTutorialTracker {
  private active = false;
  private step: TutorialStep = 'done';
  private moveAccum = 0;
  private completedThisRun = false;

  public reset(shouldActivate: boolean): void {
    this.active = shouldActivate;
    this.step = shouldActivate ? 'move' : 'done';
    this.moveAccum = 0;
    this.completedThisRun = false;
  }

  public isActive(): boolean {
    return this.active && this.step !== 'done';
  }

  public wasCompleted(): boolean {
    return this.completedThisRun;
  }

  public recordMovement(distPx: number): boolean {
    if (!this.active || this.step !== 'move') return false;
    this.moveAccum += distPx;
    if (this.moveAccum >= 110) {
      this.step = 'salvo';
      return true;
    }
    return false;
  }

  public recordSalvo(): boolean {
    if (!this.active || this.step !== 'salvo') return false;
    this.step = 'flare';
    return true;
  }

  public recordFlare(): boolean {
    if (!this.active || this.step !== 'flare') return false;
    this.step = 'done';
    this.active = false;
    this.completedThisRun = true;
    return true;
  }

  public getHint(waveInTheater: number, globalWave: number): TutorialHint | null {
    if (!this.active || this.step === 'done' || globalWave > 1 || waveInTheater > 1) {
      return null;
    }
    if (this.step === 'move') {
      return {
        keyBadge: 'WASD / 鼠标',
        text: '机动规避弹幕 · 机载航炮自动开火',
        progress: '1/3',
      };
    }
    if (this.step === 'salvo') {
      return {
        keyBadge: '右键 / J',
        text: '雷达锁定目标后释放外挂武器齐射',
        progress: '2/3',
      };
    }
    return {
      keyBadge: '空格 / Shift',
      text: '桶滚无敌闪避并抛洒热焰弹诱偏导弹',
      progress: '3/3',
    };
  }
}
