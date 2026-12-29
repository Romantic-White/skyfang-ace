import type { WeatherType } from '../types';

interface WeatherParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

interface SearchlightBeam {
  originX: number;
  originY: number;
  baseAngle: number;
  sweepAmp: number;
  speed: number;
  width: number;
}

/**
 * Per-theater atmospheric particles & lighting overlay.
 * Kept deliberately restrained so enemy bullets and lock brackets remain 100% readable.
 */
export class WeatherSystem {
  private weatherType: WeatherType = 'storm';
  private particles: WeatherParticle[] = [];
  private searchlights: SearchlightBeam[] = [];
  private lightningAlpha = 0;
  private lightningCooldown = 5.5;
  private width = 560;
  private height = 800;

  public configure(type: WeatherType, width: number, height: number): void {
    this.weatherType = type;
    this.width = width;
    this.height = height;
    this.particles = [];
    this.searchlights = [];
    this.lightningAlpha = 0;
    this.lightningCooldown = 4 + Math.random() * 5;

    const count =
      type === 'blizzard'
        ? 54
        : type === 'night_rain'
          ? 64
          : type === 'sandstorm'
            ? 44
            : type === 'orbital'
              ? 48
              : type === 'canyon_wind'
                ? 30
                : 26;

    for (let i = 0; i < count; i++) {
      this.particles.push(this.spawnParticle(type, true));
    }

    if (type === 'night_rain') {
      this.searchlights = [
        { originX: width * 0.16, originY: height + 30, baseAngle: -Math.PI * 0.42, sweepAmp: 0.28, speed: 0.55, width: 68 },
        { originX: width * 0.84, originY: height + 30, baseAngle: -Math.PI * 0.58, sweepAmp: 0.32, speed: 0.44, width: 74 },
      ];
    }
  }

  private spawnParticle(type: WeatherType, randomY: boolean): WeatherParticle {
    const x = Math.random() * (this.width + 120) - 60;
    const y = randomY ? Math.random() * this.height : -30 - Math.random() * 40;
    if (type === 'blizzard') {
      return {
        x,
        y,
        vx: -48 - Math.random() * 55,
        vy: 145 + Math.random() * 110,
        size: 1.3 + Math.random() * 2.1,
        alpha: 0.25 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2,
      };
    }
    if (type === 'night_rain') {
      return {
        x,
        y,
        vx: -36,
        vy: 420 + Math.random() * 180,
        size: 11 + Math.random() * 12,
        alpha: 0.16 + Math.random() * 0.2,
        phase: 0,
      };
    }
    if (type === 'sandstorm') {
      return {
        x,
        y,
        vx: 75 + Math.random() * 95,
        vy: 120 + Math.random() * 80,
        size: 14 + Math.random() * 24,
        alpha: 0.12 + Math.random() * 0.14,
        phase: Math.random() * Math.PI * 2,
      };
    }
    if (type === 'canyon_wind') {
      return {
        x,
        y,
        vx: -28 - Math.random() * 42,
        vy: 190 + Math.random() * 130,
        size: 10 + Math.random() * 18,
        alpha: 0.12 + Math.random() * 0.14,
        phase: Math.random() * Math.PI * 2,
      };
    }
    if (type === 'orbital') {
      return {
        x: Math.random() * this.width,
        y,
        vx: 0,
        vy: 18 + Math.random() * 42,
        size: 0.8 + Math.random() * 1.4,
        alpha: 0.22 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
      };
    }
    // storm (ocean mist / rain flecks)
    return {
      x,
      y,
      vx: -18 - Math.random() * 20,
      vy: 260 + Math.random() * 140,
      size: 8 + Math.random() * 9,
      alpha: 0.12 + Math.random() * 0.16,
      phase: Math.random() * Math.PI * 2,
    };
  }

  public update(dt: number, height: number): void {
    this.height = height;
    for (const p of this.particles) {
      p.phase += dt * 2.4;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (this.weatherType === 'blizzard') {
        p.x += Math.sin(p.phase) * 18 * dt;
      }
      if (p.y > this.height + 40 || p.x < -90 || p.x > this.width + 90) {
        const fresh = this.spawnParticle(this.weatherType, false);
        p.x = fresh.x;
        p.y = fresh.y;
        p.vx = fresh.vx;
        p.vy = fresh.vy;
      }
    }

    if (this.weatherType === 'storm' || this.weatherType === 'night_rain') {
      this.lightningCooldown -= dt;
      if (this.lightningCooldown <= 0) {
        this.lightningAlpha = 0.22;
        this.lightningCooldown = 6.5 + Math.random() * 8;
      }
    }
    if (this.lightningAlpha > 0) {
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 1.4);
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    timeSec: number,
    offsetX: number,
    reduceFlashing: boolean,
  ): void {
    const fullW = this.width + offsetX * 2;
    ctx.save();

    // Subtle searchlights over dark coastal city
    if (this.weatherType === 'night_rain') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of this.searchlights) {
        const ang = s.baseAngle + Math.sin(timeSec * s.speed) * s.sweepAmp;
        const len = this.height * 1.15;
        const ex = s.originX + Math.cos(ang) * len;
        const ey = s.originY + Math.sin(ang) * len;
        const perpX = -Math.sin(ang) * s.width;
        const perpY = Math.cos(ang) * s.width;
        const g = ctx.createLinearGradient(s.originX, s.originY, ex, ey);
        g.addColorStop(0, 'rgba(180, 215, 240, 0.09)');
        g.addColorStop(0.65, 'rgba(140, 190, 225, 0.035)');
        g.addColorStop(1, 'rgba(140, 190, 225, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(s.originX - 8, s.originY);
        ctx.lineTo(s.originX + 8, s.originY);
        ctx.lineTo(ex + perpX, ey + perpY);
        ctx.lineTo(ex - perpX, ey - perpY);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Subtle stratospheric polar aurora ribbons
    if (this.weatherType === 'orbital') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const yBase = this.height * 0.22 + Math.sin(timeSec * 0.35) * 18;
      const ag = ctx.createLinearGradient(-offsetX, yBase - 65, this.width + offsetX, yBase + 65);
      ag.addColorStop(0, 'rgba(42, 168, 128, 0)');
      ag.addColorStop(0.35, 'rgba(72, 212, 152, 0.055)');
      ag.addColorStop(0.68, 'rgba(84, 158, 228, 0.05)');
      ag.addColorStop(1, 'rgba(84, 158, 228, 0)');
      ctx.fillStyle = ag;
      ctx.fillRect(-offsetX, yBase - 65, fullW, 130);
      ctx.restore();
    }

    // Weather particles
    for (const p of this.particles) {
      if (this.weatherType === 'blizzard') {
        ctx.fillStyle = `rgba(226, 242, 255, ${p.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.weatherType === 'orbital') {
        const twinkle = 0.55 + Math.sin(p.phase * 1.4) * 0.45;
        ctx.fillStyle = `rgba(218, 236, 255, ${(p.alpha * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.weatherType === 'sandstorm') {
        ctx.strokeStyle = `rgba(218, 174, 114, ${p.alpha.toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.size * 0.85, p.y - p.size * 0.55);
        ctx.stroke();
      } else {
        // storm / canyon_wind / night_rain streaks
        const col =
          this.weatherType === 'canyon_wind'
            ? `rgba(242, 198, 152, ${p.alpha.toFixed(3)})`
            : `rgba(196, 220, 238, ${p.alpha.toFixed(3)})`;
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.size);
        ctx.stroke();
      }
    }

    // Distant high-altitude lightning sheet (suppressed when reduceFlashing is active)
    if (this.lightningAlpha > 0.01 && !reduceFlashing) {
      ctx.fillStyle = `rgba(210, 230, 255, ${(this.lightningAlpha * 0.35).toFixed(3)})`;
      ctx.fillRect(-offsetX, 0, fullW, this.height);
    }

    ctx.restore();
  }
}
