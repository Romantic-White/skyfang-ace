import type { UserSettings } from '../types';

export type FeedbackTier = 'small' | 'medium' | 'large';

export interface FloatingCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface StageBanner {
  kicker: string;
  title: string;
  subtitle: string;
  tone: 'hud' | 'amber' | 'alert' | 'synergy' | 'medal';
  life: number;
  maxLife: number;
}

/**
 * Unified camera trauma, hit-stop, callout, and stage banner controller.
 * Shake decay and hit-stop deadlines advance on real unscaled dt so overlapping
 * freezes never lock the simulation or freeze the camera off-center.
 */
export class GameFeelController {
  private trauma = 0;
  private shakePhase = 0;
  private hitstopRemaining = 0;
  private hitstopScale = 1;
  private screenFlash = 0;
  private screenFlashColor = '#ffffff';

  public shakeStrength = 0.85;
  public reduceFlashing = false;
  public showDamageNumbers = true;

  public callouts: FloatingCallout[] = [];
  public banners: StageBanner[] = [];

  public applySettings(settings: UserSettings): void {
    this.shakeStrength = Math.max(0, Math.min(1, settings.shakeStrength));
    this.reduceFlashing = Boolean(settings.reduceFlashing);
    this.showDamageNumbers = Boolean(settings.showDamageNumbers);
  }

  public reset(): void {
    this.trauma = 0;
    this.shakePhase = 0;
    this.hitstopRemaining = 0;
    this.hitstopScale = 1;
    this.screenFlash = 0;
    this.callouts = [];
    this.banners = [];
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  public triggerHitStop(durationSec: number, timeScale = 0.06): void {
    if (durationSec <= 0) return;
    // Skip re-extending if a longer stop is already active
    if (this.hitstopRemaining > 0 && durationSec <= this.hitstopRemaining) {
      return;
    }
    this.hitstopRemaining = Math.min(0.14, Math.max(this.hitstopRemaining, durationSec));
    this.hitstopScale = Math.min(this.hitstopScale, Math.max(0, timeScale));
  }

  public triggerFlash(intensity: number, color = '#ffffff'): void {
    const cap = this.reduceFlashing ? 0.16 : 0.42;
    this.screenFlash = Math.min(cap, Math.max(this.screenFlash, intensity * (this.reduceFlashing ? 0.4 : 1)));
    this.screenFlashColor = color;
  }

  public feedback(tier: FeedbackTier): void {
    if (tier === 'small') {
      this.addTrauma(0.14);
    } else if (tier === 'medium') {
      this.addTrauma(0.36);
      this.triggerHitStop(0.036, 0.08);
    } else {
      this.addTrauma(0.76);
      this.triggerHitStop(0.085, 0.05);
      this.triggerFlash(0.28, '#ffe2b8');
    }
  }

  public spawnCallout(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1,
    life = 0.65,
    isDamage = false,
  ): void {
    if (isDamage && !this.showDamageNumbers) return;
    if (this.callouts.length > 36) this.callouts.shift();
    this.callouts.push({
      x: x + (Math.random() - 0.5) * 14,
      y,
      vy: -36 - Math.random() * 14,
      text,
      color,
      scale,
      life,
      maxLife: life,
    });
  }

  public pushBanner(
    kicker: string,
    title: string,
    subtitle: string,
    tone: StageBanner['tone'] = 'hud',
    duration = 2.8,
  ): void {
    // Prevent duplicate stacking of identical titles
    if (this.banners.some((b) => b.title === title && b.life > b.maxLife * 0.5)) return;
    if (this.banners.length >= 1) this.banners.shift();
    this.banners.push({
      kicker,
      title,
      subtitle,
      tone,
      life: duration,
      maxLife: duration,
    });
  }

  /**
   * Advances real-time visual effects and returns the effective simulation delta.
   */
  public step(realDt: number, externalTimeScale = 1): number {
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - 1.55 * realDt);
      this.shakePhase += realDt * 34;
    }

    if (this.screenFlash > 0) {
      this.screenFlash = Math.max(0, this.screenFlash - realDt * 2.8);
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= realDt;
      c.y += c.vy * realDt;
      c.vy *= 0.94;
      if (c.life <= 0) this.callouts.splice(i, 1);
    }

    for (let i = this.banners.length - 1; i >= 0; i--) {
      this.banners[i].life -= realDt;
      if (this.banners[i].life <= 0) this.banners.splice(i, 1);
    }

    let simScale = externalTimeScale;
    if (this.hitstopRemaining > 0) {
      this.hitstopRemaining = Math.max(0, this.hitstopRemaining - realDt);
      simScale = Math.min(simScale, this.hitstopScale);
      if (this.hitstopRemaining <= 0) {
        this.hitstopScale = 1;
      }
    }

    return realDt * simScale;
  }

  public getCameraOffset(): { x: number; y: number } {
    if (this.trauma <= 0.001 || this.shakeStrength <= 0) {
      return { x: 0, y: 0 };
    }
    const power = this.trauma * this.trauma * this.shakeStrength;
    return {
      x: Math.sin(this.shakePhase * 1.7) * 14 * power + Math.cos(this.shakePhase * 3.1) * 4 * power,
      y: Math.sin(this.shakePhase * 2.3) * 11 * power + Math.cos(this.shakePhase * 2.9) * 3 * power,
    };
  }

  public getFlashState(): { alpha: number; color: string } {
    return { alpha: this.screenFlash, color: this.screenFlashColor };
  }
}
