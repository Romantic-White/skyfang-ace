import type { JetSpec, PlayerBuildState } from '../types';
import {
  PLAYFIELD_W,
  type BossPartState,
  type EnemyBullet,
  type EnemyEntity,
  type Flare,
} from './combatTypes';
import type { CombatVfxSystem } from './combatVfx';
import { getBossPartPosition } from './enemyBehaviors';

export interface OverdriveHost {
  px: number;
  py: number;
  worldH: number;
  build: PlayerBuildState;
  enemies: EnemyEntity[];
  enemyBullets: EnemyBullet[];
  flares: Flare[];
  vfx: CombatVfxSystem;
  nextId: () => number;
  setStealthAlpha: (a: number) => void;
  restoreShield: (amount: number) => void;
  addScore: (base: number) => void;
  collectValidTargets: () => Array<{ enemyId: number; partId?: string; x: number; y: number }>;
  launchMissilesAt: (targets: Array<{ enemyId: number; partId?: string }>, skipCooldown?: boolean) => void;
  spawnHomingMissile: (
    x: number,
    y: number,
    fanAngle: number,
    targetEnemyId: number,
    targetPartId: string | undefined,
    damage: number,
    speed: number,
    isMini?: boolean,
  ) => void;
  triggerEmpShockwave: (radius: number, withBurnAndStun: boolean) => void;
  damageEnemy: (en: EnemyEntity, damage: number, part: BossPartState | undefined, isCrit?: boolean) => void;
  damageEnemiesInRadius: (x: number, y: number, radius: number, damage: number) => void;
}

export interface OverdriveState {
  pulseTimer: number;
  wavesRemaining: number;
  durationActive: number;
}

export function triggerSignatureOverdriveStart(
  jet: JetSpec,
  duration: number,
  host: OverdriveHost,
): OverdriveState {
  const state: OverdriveState = {
    pulseTimer: 0.08,
    wavesRemaining: 0,
    durationActive: duration,
  };

  switch (jet.overdriveId) {
    case 'phantom_salvo': {
      host.setStealthAlpha(0.55);
      const targets = host.collectValidTargets().slice(0, host.build.maxLocks);
      if (targets.length > 0) {
        host.launchMissilesAt(targets, true);
      }
      state.pulseTimer = 0.85;
      break;
    }

    case 'cobra_frenzy': {
      host.triggerEmpShockwave(235, false);
      state.pulseTimer = 1.4;
      break;
    }

    case 'ew_domain': {
      host.vfx.spawnShockwave(host.px, host.py, 360, '#5ee0c4', 0.45, 2.5);
      break;
    }

    case 'missile_storm': {
      fireMissileStormWave(host);
      state.wavesRemaining = 2;
      state.pulseTimer = duration / 3;
      break;
    }

    case 'carpet_barrage': {
      state.pulseTimer = 0.2;
      break;
    }

    case 'rail_sweep':
    case 'tls_judgment': {
      state.pulseTimer = 0.08;
      break;
    }

    case 'ghost_bullet_time':
      break;
  }

  return state;
}

export function stepSignatureOverdrive(
  jet: JetSpec,
  dt: number,
  state: OverdriveState,
  host: OverdriveHost,
): void {
  state.pulseTimer -= dt;

  switch (jet.overdriveId) {
    case 'phantom_salvo': {
      host.setStealthAlpha(0.55);
      if (state.pulseTimer <= 0) {
        state.pulseTimer = 0.85;
        const targets = host.collectValidTargets();
        if (targets.length > 0) {
          for (let i = 0; i < 2; i++) {
            const t = targets[i % targets.length];
            host.spawnHomingMissile(
              host.px + (i === 0 ? -18 : 18),
              host.py,
              -Math.PI / 2 + (i === 0 ? -0.45 : 0.45),
              t.enemyId,
              t.partId,
              host.build.missileDamage * 0.85,
              690,
              true,
            );
          }
        }
      }
      break;
    }

    case 'cobra_frenzy': {
      if (state.pulseTimer <= 0) {
        state.pulseTimer = 1.5;
        for (let i = 0; i < 4; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          host.flares.push({
            id: host.nextId(),
            x: host.px + side * 14,
            y: host.py + 16,
            vx: side * (95 + i * 16),
            vy: 96,
            life: 0.9,
            maxLife: 0.9,
            smokeAccum: 0,
            blastPending: true,
          });
        }
      }
      break;
    }

    case 'rail_sweep': {
      if (state.pulseTimer <= 0) {
        state.pulseTimer = 0.1;
        const beamDmg = host.build.cannonDamage * 1.15 * host.build.critMultiplier;
        for (const ox of [-18, 18]) {
          applyColumnBeamDamage(host, host.px + ox, host.py - 20, 14, beamDmg, false);
        }
      }
      break;
    }

    case 'carpet_barrage': {
      if (state.pulseTimer <= 0) {
        state.pulseTimer = 0.45;
        for (let k = 0; k < 2; k++) {
          let tx = 70 + Math.random() * (PLAYFIELD_W - 140);
          let ty = 70 + Math.random() * (host.worldH * 0.48);
          if (host.enemies.length > 0 && k === 0) {
            const target = host.enemies[Math.floor(Math.random() * host.enemies.length)];
            tx = target.x + (Math.random() - 0.5) * 60;
            ty = target.y + (Math.random() - 0.5) * 40;
          }
          host.vfx.spawnExplosion(tx, ty, 'medium');
          host.damageEnemiesInRadius(tx, ty, 88, host.build.missileDamage * 0.9);
        }
      }
      break;
    }

    case 'ew_domain': {
      for (let i = host.enemyBullets.length - 1; i >= 0; i--) {
        const eb = host.enemyBullets[i];
        if (Math.hypot(eb.x - host.px, eb.y - host.py) <= 110) {
          host.enemyBullets.splice(i, 1);
          host.restoreShield(4);
          host.addScore(45);
          host.vfx.addParticle({
            x: eb.x,
            y: eb.y,
            vx: (host.px - eb.x) * 2.5,
            vy: (host.py - eb.y) * 2.5,
            size: 2.2,
            endSize: 0.5,
            life: 0.18,
            maxLife: 0.18,
            color: '#82f5dd',
            kind: 'graze_arc',
          });
        }
      }
      break;
    }

    case 'missile_storm': {
      if (state.wavesRemaining > 0 && state.pulseTimer <= 0) {
        state.wavesRemaining -= 1;
        state.pulseTimer = state.durationActive / 3;
        fireMissileStormWave(host);
      }
      break;
    }

    case 'tls_judgment': {
      if (state.pulseTimer <= 0) {
        state.pulseTimer = 0.08;
        const beamDmg = host.build.cannonDamage * 1.55 * host.build.critMultiplier;
        applyColumnBeamDamage(host, host.px, host.py - 24, 24, beamDmg, true);
      }
      break;
    }

    case 'ghost_bullet_time':
      break;
  }
}

function fireMissileStormWave(host: OverdriveHost): void {
  const valid = host.collectValidTargets();
  if (valid.length === 0) return;
  const count = Math.min(14, host.build.maxLocks + 3);
  const waveTargets: Array<{ enemyId: number; partId?: string }> = [];
  for (let i = 0; i < count; i++) {
    const t = valid[i % valid.length];
    waveTargets.push({ enemyId: t.enemyId, partId: t.partId });
  }
  host.launchMissilesAt(waveTargets, true);
}

function applyColumnBeamDamage(
  host: OverdriveHost,
  beamX: number,
  beamBottomY: number,
  halfWidth: number,
  damage: number,
  vaporizeBullets: boolean,
): void {
  if (vaporizeBullets) {
    for (let i = host.enemyBullets.length - 1; i >= 0; i--) {
      const eb = host.enemyBullets[i];
      if (eb.y < beamBottomY && Math.abs(eb.x - beamX) <= halfWidth + eb.radius) {
        host.vfx.spawnRicochetSparks(eb.x, eb.y, 0, -1, 2);
        host.enemyBullets.splice(i, 1);
      }
    }
  }

  const snapshot = [...host.enemies];
  for (const en of snapshot) {
    if (!host.enemies.includes(en)) continue;
    if (en.parts && en.parts.length > 0) {
      for (const p of en.parts) {
        if (p.destroyed) continue;
        const pos = getBossPartPosition(en, p);
        if (pos.y < beamBottomY && Math.abs(pos.x - beamX) <= halfWidth + p.radius) {
          host.damageEnemy(en, damage, p, true);
          host.vfx.spawnRicochetSparks(pos.x, pos.y + p.radius * 0.3, 0, 1, 3);
          if (!host.enemies.includes(en)) break;
        }
      }
    } else if (en.y < beamBottomY && Math.abs(en.x - beamX) <= halfWidth + en.radius) {
      host.damageEnemy(en, damage, undefined, true);
      host.vfx.spawnRicochetSparks(en.x, en.y + en.radius * 0.3, 0, 1, 3);
    }
  }
}
