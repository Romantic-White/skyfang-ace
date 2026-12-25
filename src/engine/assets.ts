import type { EnemySpriteKey, JetId, TheaterId } from '../types';
import { THEATERS } from '../data/theaters';

export interface LoadedAssets {
  jets: Partial<Record<JetId, HTMLImageElement>>;
  enemies: Partial<Record<EnemySpriteKey, HTMLImageElement>>;
  theaters: Partial<Record<TheaterId, HTMLImageElement>>;
}

class AssetManager {
  public readonly assets: LoadedAssets = {
    jets: {},
    enemies: {},
    theaters: {},
  };

  private loaded = false;
  private listeners = new Set<() => void>();

  public onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  public preloadAll(): void {
    if (this.loaded) return;
    this.loaded = true;

    const jetIds: JetId[] = ['j20', 'su35', 'f22', 'b21'];
    for (const id of jetIds) {
      this.tryLoadImage(`./assets/jets/${id}.png`, (img) => {
        this.assets.jets[id] = img;
        this.notify();
      });
    }

    const enemyKeys: EnemySpriteKey[] = ['interceptor', 'bomber', 'ace_fox', 'dreadnought'];
    for (const key of enemyKeys) {
      this.tryLoadImage(`./assets/enemies/${key}.png`, (img) => {
        this.assets.enemies[key] = img;
        this.notify();
      });
    }

    const theaterIds: TheaterId[] = ['ocean', 'canyon', 'arctic', 'stratosphere'];
    for (const id of theaterIds) {
      this.tryLoadImage(`./assets/theaters/${id}.jpg`, (img) => {
        this.assets.theaters[id] = img;
        this.notify();
      });
    }
  }

  private tryLoadImage(src: string, onLoad: (img: HTMLImageElement) => void): void {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth > 8 && img.naturalHeight > 8) {
        onLoad(img);
      }
    };
    img.onerror = () => {
      // Fallback silhouettes handle offline/missing textures gracefully
    };
    img.src = src;
  }

  public getJetPreviewDataUrl(jetId: JetId): string {
    const img = this.assets.jets[jetId];
    if (img) return img.src;
    return `./assets/jets/${jetId}.png`;
  }

  /**
   * Computes exact aspect-preserving draw dimensions for a player jet given a base visual size.
   * Guarantees zero stretching for both swept-wing fighters (~0.77 aspect) and B-21 flying wing (~1.97 aspect).
   */
  public getJetDrawSize(jetId: JetId, baseSize: number): { w: number; h: number } {
    const img = this.assets.jets[jetId];
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const aspect = img.naturalWidth / img.naturalHeight;
      if (aspect > 1.25) {
        // Wide flying wing (B-21X): size by wingspan so it feels appropriately imposing
        const drawW = baseSize * 1.28;
        return { w: drawW, h: drawW / aspect };
      }
      // Fighters (J-20B / Su-35S / F-22A): preserve natural length-to-wingspan ratio
      const drawH = baseSize * 1.12;
      return { w: drawH * aspect, h: drawH };
    }
    return jetId === 'b21'
      ? { w: baseSize * 1.24, h: baseSize * 0.64 }
      : { w: baseSize * 0.84, h: baseSize * 1.08 };
  }

  public drawJet(
    ctx: CanvasRenderingContext2D,
    jetId: JetId,
    x: number,
    y: number,
    baseSize: number,
    bankAngle: number,
    rollSpin: number,
    afterburner: number,
  ): void {
    const { w: drawW, h: drawH } = this.getJetDrawSize(jetId, baseSize);

    ctx.save();
    ctx.translate(x, y);

    // Barrel roll spin + realistic banking roll perspective foreshortening
    const spinScale = rollSpin > 0 ? Math.cos(rollSpin * Math.PI * 2) : 1;
    const bankScale = 1 - Math.abs(bankAngle) * 0.2;
    ctx.rotate(bankAngle * 0.13);
    ctx.scale(Math.max(0.24, Math.abs(spinScale) * bankScale) * (spinScale < 0 ? -1 : 1), 1);

    // Realistic twin supersonic Mach-diamond afterburner plumes
    this.drawAfterburners(ctx, jetId, drawW, drawH, afterburner);

    const img = this.assets.jets[jetId];
    if (img) {
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

      // Subtle atmospheric sunlight glint across banked wing (no neon tint)
      if (Math.abs(bankAngle) > 0.12) {
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        const grad = ctx.createLinearGradient(-drawW * 0.48, 0, drawW * 0.48, 0);
        if (bankAngle > 0) {
          grad.addColorStop(0, 'rgba(255, 248, 232, 0.34)');
          grad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
        } else {
          grad.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
          grad.addColorStop(1, 'rgba(255, 248, 232, 0.34)');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(-drawW * 0.46, -drawH * 0.44, drawW * 0.92, drawH * 0.88);
        ctx.restore();
      }
    } else {
      this.drawFallbackJet(ctx, jetId, drawW, drawH);
    }

    ctx.restore();
  }

  private drawAfterburners(
    ctx: CanvasRenderingContext2D,
    jetId: JetId,
    drawW: number,
    drawH: number,
    intensity: number,
  ): void {
    const pulse = 0.88 + Math.sin(performance.now() * 0.045) * 0.12;
    const flameLen = drawH * (0.28 + intensity * 0.16) * pulse;
    const nozzleY = jetId === 'b21' ? drawH * 0.34 : drawH * 0.43;
    const offsets =
      jetId === 'b21'
        ? [-drawW * 0.12, drawW * 0.12]
        : jetId === 'su35'
          ? [-drawW * 0.11, drawW * 0.11]
          : [-drawW * 0.09, drawW * 0.09];
    const halfW = Math.max(2.6, drawW * 0.042);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const ox of offsets) {
      // Warm orange-amber outer supersonic plume
      const outer = ctx.createLinearGradient(ox, nozzleY, ox, nozzleY + flameLen);
      outer.addColorStop(0, 'rgba(255, 236, 196, 0.92)');
      outer.addColorStop(0.32, 'rgba(255, 148, 52, 0.72)');
      outer.addColorStop(0.76, 'rgba(214, 82, 22, 0.28)');
      outer.addColorStop(1, 'rgba(180, 56, 12, 0)');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.moveTo(ox - halfW, nozzleY);
      ctx.lineTo(ox + halfW, nozzleY);
      ctx.lineTo(ox, nozzleY + flameLen);
      ctx.closePath();
      ctx.fill();

      // Supersonic blue-white inner core + Mach shock diamonds
      const coreLen = flameLen * 0.56;
      const inner = ctx.createLinearGradient(ox, nozzleY, ox, nozzleY + coreLen);
      inner.addColorStop(0, 'rgba(240, 250, 255, 0.98)');
      inner.addColorStop(0.45, 'rgba(136, 206, 255, 0.72)');
      inner.addColorStop(1, 'rgba(92, 165, 255, 0)');
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.moveTo(ox - halfW * 0.52, nozzleY);
      ctx.lineTo(ox + halfW * 0.52, nozzleY);
      ctx.lineTo(ox, nozzleY + coreLen);
      ctx.closePath();
      ctx.fill();

      // Two subtle bright Mach shock nodes inside the exhaust plume
      ctx.fillStyle = 'rgba(255, 248, 224, 0.75)';
      for (const frac of [0.22, 0.44]) {
        const my = nozzleY + flameLen * frac;
        ctx.beginPath();
        ctx.ellipse(ox, my, halfW * 0.34, halfW * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawFallbackJet(
    ctx: CanvasRenderingContext2D,
    jetId: JetId,
    w: number,
    h: number,
  ): void {
    const hw = w * 0.5;
    const hh = h * 0.5;
    ctx.fillStyle = '#475666';
    ctx.strokeStyle = 'rgba(210, 226, 238, 0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (jetId === 'b21') {
      ctx.moveTo(0, -hh * 0.92);
      ctx.lineTo(hw * 0.96, hh * 0.3);
      ctx.lineTo(hw * 0.45, hh * 0.16);
      ctx.lineTo(0, hh * 0.56);
      ctx.lineTo(-hw * 0.45, hh * 0.16);
      ctx.lineTo(-hw * 0.96, hh * 0.3);
    } else {
      ctx.moveTo(0, -hh * 0.95);
      ctx.lineTo(hw * 0.22, -hh * 0.2);
      ctx.lineTo(hw * 0.94, hh * 0.24);
      ctx.lineTo(hw * 0.82, hh * 0.48);
      ctx.lineTo(hw * 0.28, hh * 0.42);
      ctx.lineTo(hw * 0.38, hh * 0.84);
      ctx.lineTo(-hw * 0.38, hh * 0.84);
      ctx.lineTo(-hw * 0.28, hh * 0.42);
      ctx.lineTo(-hw * 0.82, hh * 0.48);
      ctx.lineTo(-hw * 0.94, hh * 0.24);
      ctx.lineTo(-hw * 0.22, -hh * 0.2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  public drawEnemy(
    ctx: CanvasRenderingContext2D,
    spriteKey: EnemySpriteKey,
    x: number,
    y: number,
    maxW: number,
    maxH: number,
    angle: number,
    flash: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    const img = this.assets.enemies[spriteKey];
    let drawW = maxW;
    let drawH = maxH;
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      // Strictly preserve original natural aspect ratio (fit inside maxW × maxH)
      const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
      drawW = img.naturalWidth * scale;
      drawH = img.naturalHeight * scale;
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      this.drawFallbackEnemy(ctx, spriteKey, drawW, drawH);
    }

    if (flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 224, 178, ${Math.min(0.45, flash * 0.48)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, drawW * 0.38, drawH * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawFallbackEnemy(
    ctx: CanvasRenderingContext2D,
    key: EnemySpriteKey,
    w: number,
    h: number,
  ): void {
    const hw = w * 0.5;
    const hh = h * 0.5;
    ctx.fillStyle = key === 'ace_fox' ? '#6a2626' : '#465260';
    ctx.strokeStyle = 'rgba(220, 170, 130, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, hh * 0.9);
    ctx.lineTo(hw * 0.9, -hh * 0.15);
    ctx.lineTo(hw * 0.4, -hh * 0.8);
    ctx.lineTo(-hw * 0.4, -hh * 0.8);
    ctx.lineTo(-hw * 0.9, -hh * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  public drawTheaterBackground(
    ctx: CanvasRenderingContext2D,
    theaterId: TheaterId,
    width: number,
    height: number,
    scrollY: number,
  ): void {
    const theater = THEATERS.find((t) => t.id === theaterId) ?? THEATERS[0];
    const img = this.assets.theaters[theaterId];

    if (img && img.naturalWidth > 0) {
      // Seamless vertical scrolling with alternating upright and vertically mirrored tiles
      const scale = width / img.naturalWidth;
      const tileH = Math.max(Math.round(img.naturalHeight * scale), 360);
      const cycle = tileH * 2;
      const offset = ((scrollY % cycle) + cycle) % cycle;

      for (let i = -2; i <= Math.ceil(height / tileH) + 2; i++) {
        const y = offset + i * tileH;
        if (y > height + 4 || y + tileH < -4) continue;
        const flip = Math.abs(i) % 2 === 1;
        ctx.save();
        if (flip) {
          ctx.translate(0, y + tileH);
          ctx.scale(1, -1);
          ctx.drawImage(img, 0, 0, width, tileH + 1);
        } else {
          ctx.drawImage(img, 0, y, width, tileH + 1);
        }
        ctx.restore();
      }

      // Subtle cinematic altitude vignette so metallic jets, smoke, and amber tracers stand out sharply
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        width * 0.22,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      vig.addColorStop(0, 'rgba(6, 13, 20, 0.18)');
      vig.addColorStop(1, 'rgba(4, 9, 15, 0.52)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, theater.palette.baseTop);
      grad.addColorStop(1, theater.palette.baseBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Ultra-subtle military satellite map coordinate grid (restrained 1px lines)
    ctx.save();
    ctx.strokeStyle = 'rgba(180, 215, 235, 0.045)';
    ctx.lineWidth = 1;
    const gridStep = 72;
    const gOff = scrollY % gridStep;
    for (let gx = gridStep; gx < width; gx += gridStep) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, height);
      ctx.stroke();
    }
    for (let gy = gOff; gy < height; gy += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(width, gy);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export const assetManager = new AssetManager();
