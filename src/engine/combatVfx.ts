import { audio } from './audio';
import {
  PLAYFIELD_W,
  type CiwsBurst,
  type CloudInstance,
  type DebrisPiece,
  type ElectricArc,
  type EwPulseRing,
  type LingeringSmokeRibbon,
  type MuzzleFlash,
  type Particle,
  type ShockwaveRing,
  type SmokeTrailPoint,
  type VaporCone,
} from './combatTypes';

const MAX_PARTICLES = 280;

/**
 * Self-contained military combat VFX, clouds, explosions, debris, sparks,
 * shockwaves, electric arcs, muzzle flashes, CIWS tracers, and lingering smoke ribbons.
 */
export class CombatVfxSystem {
  public clouds: CloudInstance[] = [];
  public particles: Particle[] = [];
  public debris: DebrisPiece[] = [];
  public shockwaves: ShockwaveRing[] = [];
  public electricArcs: ElectricArc[] = [];
  public lingeringTrails: LingeringSmokeRibbon[] = [];
  public muzzleFlashes: MuzzleFlash[] = [];
  public ciwsBursts: CiwsBurst[] = [];
  public vaporCones: VaporCone[] = [];
  public ewPulseRings: EwPulseRing[] = [];

  public initClouds(worldH: number): void {
    this.clouds = [];
    for (let i = 0; i < 7; i++) {
      this.clouds.push({
        x: Math.random() * PLAYFIELD_W,
        y: (i / 7) * (worldH + 260) - 120,
        scale: 0.65 + Math.random() * 0.55,
        speed: 62 + Math.random() * 34,
        alpha: 0.34 + Math.random() * 0.2,
        spriteIndex: i % 6,
        layer: 'mid',
        flipX: i % 2 === 1,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.clouds.push({
        x: Math.random() * PLAYFIELD_W,
        y: (i / 4) * (worldH + 220) - 100,
        scale: 0.8 + Math.random() * 0.5,
        speed: 195 + Math.random() * 95,
        alpha: 0.26 + Math.random() * 0.14,
        spriteIndex: i % 3,
        layer: 'fore',
        flipX: i % 2 === 0,
      });
    }
  }

  public clearCombat(): void {
    this.particles = [];
    this.debris = [];
    this.shockwaves = [];
    this.electricArcs = [];
    this.lingeringTrails = [];
    this.muzzleFlashes = [];
    this.ciwsBursts = [];
    this.vaporCones = [];
    this.ewPulseRings = [];
  }

  public reset(): void {
    this.clearCombat();
  }

  public updateClouds(dt: number, scrollBoost: number, worldH: number): void {
    for (const c of this.clouds) {
      c.y += c.speed * scrollBoost * dt;
      if (c.y > worldH + 170) {
        c.y = -170 - Math.random() * 80;
        c.x = Math.random() * PLAYFIELD_W;
      }
    }
  }

  public addParticle(p: Particle): void {
    this.particles.push(p);
  }

  public addMuzzleFlash(x: number, y: number, length: number, color?: string): void {
    this.muzzleFlashes.push({
      x,
      y,
      life: 0.036,
      maxLife: 0.036,
      length,
      color,
    });
  }

  public addCiwsBurst(x1: number, y1: number, x2: number, y2: number): void {
    this.ciwsBursts.push({ x1, y1, x2, y2, life: 0.085 });
  }

  public addLingeringTrail(
    pts: SmokeTrailPoint[],
    maxAge: number,
    baseWidth: number,
    tint: 'player' | 'enemy',
  ): void {
    if (pts.length > 1) {
      this.lingeringTrails.push({ pts, maxAge, baseWidth, tint });
    }
  }

  public addElectricArc(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color = '#88f0ff',
    duration = 0.16,
  ): void {
    this.electricArcs.push({
      x1,
      y1,
      x2,
      y2,
      life: duration,
      maxLife: duration,
      color,
    });
  }

  public spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    duration = 0.35,
    lineWidth = 2.2,
  ): void {
    this.shockwaves.push({
      x,
      y,
      radius: 12,
      maxRadius,
      life: duration,
      maxLife: duration,
      color,
      lineWidth,
    });
  }

  public spawnVaporCone(
    x: number,
    y: number,
    maxRadius = 64,
    color = 'rgba(235, 246, 255, 0.85)',
  ): void {
    const duration = 0.32;
    this.vaporCones.push({
      x,
      y,
      radius: maxRadius * 0.24,
      maxRadius,
      life: duration,
      maxLife: duration,
      color,
    });
  }

  public spawnEwPulseRing(
    x: number,
    y: number,
    maxRadius: number,
    color = '#5ee8d4',
  ): void {
    const duration = 0.44;
    this.ewPulseRings.push({
      x,
      y,
      radius: 16,
      maxRadius,
      life: duration,
      maxLife: duration,
      color,
    });
  }

  public spawnPlayerDamageSmoke(x: number, y: number): void {
    const shade = 28 + Math.floor(Math.random() * 18);
    this.particles.push({
      x: x + (Math.random() - 0.5) * 3,
      y: y + (Math.random() - 0.5) * 2,
      vx: (Math.random() - 0.5) * 16 + 6,
      vy: 78 + Math.random() * 38,
      size: 2.6 + Math.random() * 1.1,
      endSize: 8.8 + Math.random() * 3.2,
      life: 0.36 + Math.random() * 0.16,
      maxLife: 0.52,
      color: `rgba(${shade}, ${shade + 2}, ${shade + 6}, 0.56)`,
      kind: 'smoke',
    });

    if (Math.random() < 0.32) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 2.5,
        y,
        vx: (Math.random() - 0.5) * 58 + 12,
        vy: 96 + Math.random() * 68,
        size: 1.2,
        endSize: 0.35,
        life: 0.14 + Math.random() * 0.08,
        maxLife: 0.22,
        color: Math.random() < 0.45 ? '#fff2cc' : '#ff9a38',
        kind: 'shrapnel',
      });
    }
  }

  public spawnShardCollectSpark(
    x: number,
    y: number,
    kind: 'merit' | 'overdrive',
  ): void {
    const primary = kind === 'merit' ? '#f5c451' : '#5ee09b';
    const bright = kind === 'merit' ? '#fff4c8' : '#d6ffea';
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 58 + Math.random() * 68;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.35,
        endSize: 0.35,
        life: 0.12 + Math.random() * 0.06,
        maxLife: 0.18,
        color: i === 0 ? bright : primary,
        kind: 'graze_arc',
      });
    }
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 2.8,
      endSize: 8.5,
      life: 0.065,
      maxLife: 0.065,
      color: bright,
      kind: 'flash',
    });
  }

  public spawnGrazeSparks(gx: number, gy: number): void {
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 85 + Math.random() * 110;
      this.particles.push({
        x: gx,
        y: gy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.4,
        endSize: 0.4,
        life: 0.14,
        maxLife: 0.14,
        color: '#d8f4ff',
        kind: 'graze_arc',
      });
    }
  }

  public spawnArmorHitFx(x: number, y: number, bvx: number, bvy: number, crit: boolean): void {
    const inAng = Math.atan2(-bvy, -bvx);
    const sparkCount = crit ? 6 : 4;
    for (let i = 0; i < sparkCount; i++) {
      const a = inAng + (Math.random() - 0.5) * 1.45;
      const sp = 110 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: crit ? 1.7 : 1.3,
        endSize: 0.4,
        life: 0.14 + Math.random() * 0.12,
        maxLife: 0.26,
        color: i % 2 === 0 ? '#fff6d4' : '#ffaa44',
        kind: 'shrapnel',
      });
    }
    if (Math.random() < 0.55) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 22,
        vy: 28 + Math.random() * 20,
        size: 3.2,
        endSize: 10,
        life: 0.28,
        maxLife: 0.28,
        color: 'rgba(42, 46, 54, 0.55)',
        kind: 'smoke',
      });
    }
  }

  public spawnRicochetSparks(x: number, y: number, nx: number, ny: number, count: number): void {
    const base = Math.atan2(ny, nx);
    for (let i = 0; i < count; i++) {
      const a = base + (Math.random() - 0.5) * 2.4;
      const sp = 95 + Math.random() * 185;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.5,
        endSize: 0.4,
        life: 0.18 + Math.random() * 0.14,
        maxLife: 0.32,
        color: i % 2 === 0 ? '#fff4d2' : '#ff9838',
        kind: 'shrapnel',
      });
    }
  }

  /**
   * Asymmetric multi-cluster volumetric air-combat explosion:
   * ignition flash + slipstream-swept charcoal smoke + offset fireballs + tumbling wreckage + shrapnel.
   */
  public spawnExplosion(x: number, y: number, scale: 'small' | 'medium' | 'boss'): void {
    audio.playExplosion(scale);
    const mult = scale === 'boss' ? 2.0 : scale === 'medium' ? 1.25 : 0.85;

    this.particles.push({
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 6,
      vx: 0,
      vy: 20,
      size: 12 * mult,
      endSize: 32 * mult,
      life: 0.09,
      maxLife: 0.09,
      color: '#fff6de',
      kind: 'flash',
    });

    const smokeCount = scale === 'boss' ? 16 : scale === 'medium' ? 12 : 8;
    for (let i = 0; i < smokeCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = (4 + Math.random() * 18) * mult;
      const sp = (16 + Math.random() * 62) * mult;
      const shade = 22 + Math.floor(Math.random() * 30);
      this.particles.push({
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        vx: Math.cos(a) * sp - 12,
        vy: Math.sin(a) * sp + 62 + Math.random() * 48,
        size: (8 + Math.random() * 8) * mult,
        endSize: (26 + Math.random() * 16) * mult,
        life: 0.65 + Math.random() * 0.48,
        maxLife: 1.13,
        color: `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.78)`,
        kind: 'smoke',
      });
    }

    const fireCount = scale === 'boss' ? 10 : scale === 'medium' ? 7 : 5;
    for (let i = 0; i < fireCount; i++) {
      const a = (i / fireCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.8;
      const dist = (5 + Math.random() * 15) * mult;
      const sp = (18 + Math.random() * 54) * mult;
      this.particles.push({
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        vx: Math.cos(a) * sp * 0.9,
        vy: Math.sin(a) * sp * 0.9 + 28,
        size: (6 + Math.random() * 7.5) * mult,
        endSize: (14 + Math.random() * 10) * mult,
        life: 0.24 + Math.random() * 0.22,
        maxLife: 0.46,
        color: i % 2 === 0 ? '#ff8b2b' : '#d63b14',
        kind: 'fireball',
        hotBiasX: (Math.random() - 0.5) * 0.45,
        hotBiasY: (Math.random() - 0.5) * 0.45,
      });
    }

    const debrisCount = scale === 'boss' ? 7 : scale === 'medium' ? 5 : 4;
    for (let i = 0; i < debrisCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (75 + Math.random() * 165) * Math.sqrt(mult);
      this.debris.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp + 48,
        angle: Math.random() * Math.PI * 2,
        vAngle: (Math.random() - 0.5) * 14,
        size: (3.8 + Math.random() * 4.2) * Math.min(1.4, mult),
        life: 0.65 + Math.random() * 0.45,
        maxLife: 1.1,
        smokeAccum: 0,
        burning: i < Math.ceil(debrisCount * 0.65),
      });
    }

    const sparkCount = scale === 'boss' ? 24 : scale === 'medium' ? 14 : 9;
    for (let i = 0; i < sparkCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (115 + Math.random() * 235) * Math.sqrt(mult);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.5 + Math.random() * 1.1,
        endSize: 0.4,
        life: 0.24 + Math.random() * 0.24,
        maxLife: 0.48,
        color: i % 3 === 0 ? '#fff4cc' : '#ff9438',
        kind: 'shrapnel',
      });
    }
  }

  public update(dt: number): void {
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= dt;
      if (this.muzzleFlashes[i].life <= 0) this.muzzleFlashes.splice(i, 1);
    }

    for (let i = this.ciwsBursts.length - 1; i >= 0; i--) {
      this.ciwsBursts[i].life -= dt;
      if (this.ciwsBursts[i].life <= 0) this.ciwsBursts.splice(i, 1);
    }

    for (let i = this.lingeringTrails.length - 1; i >= 0; i--) {
      const r = this.lingeringTrails[i];
      for (const pt of r.pts) {
        pt.age += dt;
        pt.y += 32 * dt;
      }
      while (r.pts.length > 0 && r.pts[0].age > r.maxAge) {
        r.pts.shift();
      }
      if (r.pts.length < 2) {
        this.lingeringTrails.splice(i, 1);
      }
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx *= 0.97;
      d.vy += 40 * dt;
      d.angle += d.vAngle * dt;

      d.smokeAccum += dt;
      while (d.smokeAccum >= 0.032) {
        d.smokeAccum -= 0.032;
        this.particles.push({
          x: d.x,
          y: d.y,
          vx: (Math.random() - 0.5) * 10,
          vy: 18,
          size: 2.5,
          endSize: 8,
          life: 0.36,
          maxLife: 0.36,
          color: 'rgba(30, 34, 40, 0.65)',
          kind: 'smoke',
        });
      }

      if (d.life <= 0) this.debris.splice(i, 1);
    }

    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'shrapnel') {
        p.vx *= 0.93;
        p.vy *= 0.93;
      } else if (p.kind === 'fireball' || p.kind === 'smoke') {
        p.vx *= 0.95;
        p.vy *= 0.97;
      }
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      const t = 1 - Math.max(0, sw.life / sw.maxLife);
      sw.radius = 12 + (sw.maxRadius - 12) * (1 - (1 - t) * (1 - t));
      if (sw.life <= 0) this.shockwaves.splice(i, 1);
    }

    for (let i = this.electricArcs.length - 1; i >= 0; i--) {
      this.electricArcs[i].life -= dt;
      if (this.electricArcs[i].life <= 0) this.electricArcs.splice(i, 1);
    }

    for (let i = this.vaporCones.length - 1; i >= 0; i--) {
      const vc = this.vaporCones[i];
      vc.life -= dt;
      const t = 1 - Math.max(0, vc.life / vc.maxLife);
      const ease = 1 - (1 - t) * (1 - t);
      vc.radius = vc.maxRadius * (0.24 + 0.76 * ease);
      vc.y += 42 * dt;
      if (vc.life <= 0) this.vaporCones.splice(i, 1);
    }

    for (let i = this.ewPulseRings.length - 1; i >= 0; i--) {
      const ew = this.ewPulseRings[i];
      ew.life -= dt;
      const t = 1 - Math.max(0, ew.life / ew.maxLife);
      const inv = 1 - t;
      const ease = 1 - inv * inv * inv;
      ew.radius = 16 + (ew.maxRadius - 16) * ease;
      if (ew.life <= 0) this.ewPulseRings.splice(i, 1);
    }
  }
}
