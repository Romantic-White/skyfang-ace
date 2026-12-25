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

  private jetShadows: Partial<Record<JetId, HTMLCanvasElement>> = {};
  private enemyShadows: Partial<Record<EnemySpriteKey, HTMLCanvasElement>> = {};
  private seamlessTheaters: Partial<Record<TheaterId, HTMLCanvasElement>> = {};
  private cloudSprites: HTMLCanvasElement[] = [];
  private cirrusSprites: HTMLCanvasElement[] = [];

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

    this.bakeCloudSprites();

    const jetIds: JetId[] = ['j20', 'su35', 'f22', 'b21'];
    for (const id of jetIds) {
      this.tryLoadImage(`./assets/jets/${id}.png`, (img) => {
        this.assets.jets[id] = img;
        this.jetShadows[id] = this.bakeSilhouetteShadow(img);
        this.notify();
      });
    }

    const enemyKeys: EnemySpriteKey[] = ['interceptor', 'bomber', 'ace_fox', 'dreadnought'];
    for (const key of enemyKeys) {
      this.tryLoadImage(`./assets/enemies/${key}.png`, (img) => {
        this.assets.enemies[key] = img;
        this.enemyShadows[key] = this.bakeSilhouetteShadow(img);
        this.notify();
      });
    }

    const theaterIds: TheaterId[] = ['ocean', 'canyon', 'arctic', 'stratosphere'];
    for (const id of theaterIds) {
      this.tryLoadImage(`./assets/theaters/${id}.jpg`, (img) => {
        this.assets.theaters[id] = img;
        this.seamlessTheaters[id] = this.bakeSeamlessTheater(img);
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
      // Fallback gracefully
    };
    img.src = src;
  }

  /**
   * Bakes a soft silhouette shadow sprite matching exact aircraft contour for realistic altitude depth.
   */
  private bakeSilhouetteShadow(img: HTMLImageElement): HTMLCanvasElement {
    const pad = 16;
    const w = Math.min(256, img.naturalWidth);
    const h = Math.round((w / img.naturalWidth) * img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = w + pad * 2;
    c.height = h + pad * 2;
    const ctx = c.getContext('2d');
    if (!ctx) return c;

    ctx.drawImage(img, pad, pad, w, h);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#030811';
    ctx.fillRect(0, 0, c.width, c.height);

    // Slight Gaussian soften via second pass
    const out = document.createElement('canvas');
    out.width = c.width;
    out.height = c.height;
    const octx = out.getContext('2d');
    if (octx) {
      octx.filter = 'blur(4px)';
      octx.drawImage(c, 0, 0);
      octx.filter = 'none';
      return out;
    }
    return c;
  }

  /**
   * 25% vertical cosine-feathered seamless tile baking.
   * Completely eliminates mirror butterfly seams while wrapping smoothly with zero horizontal break.
   */
  private bakeSeamlessTheater(img: HTMLImageElement): HTMLCanvasElement {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const overlap = Math.max(32, Math.floor(h * 0.25));
    const outH = h - overlap;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    // Draw top [0..outH] of original satellite map
    ctx.drawImage(img, 0, 0, w, outH, 0, 0, w, outH);

    // Prepare bottom overlap strip [outH..h] and apply smooth cosine vertical alpha ramp
    const strip = document.createElement('canvas');
    strip.width = w;
    strip.height = overlap;
    const sctx = strip.getContext('2d');
    if (sctx) {
      sctx.drawImage(img, 0, outH, w, overlap, 0, 0, w, overlap);
      const stripData = sctx.getImageData(0, 0, w, overlap);
      const d = stripData.data;
      for (let y = 0; y < overlap; y++) {
        // Cosine weight: 1.0 at y=0 (exact match to bottom edge of tile), 0.0 at y=overlap
        const weight = 0.5 * (1 + Math.cos((Math.PI * y) / overlap));
        const rowOff = y * w * 4;
        for (let x = 0; x < w; x++) {
          d[rowOff + x * 4 + 3] = Math.round(255 * weight);
        }
      }
      sctx.putImageData(stripData, 0, 0);
      ctx.drawImage(strip, 0, 0);
    }

    return canvas;
  }

  /**
   * Pre-bakes 6 realistic volumetric cumulus cloud sprites & 3 wispy high-altitude cirrus sheets
   * from 30-42 layered sunlit/shadowed puffs (ZERO flat geometric ellipses!).
   */
  private bakeCloudSprites(): void {
    const rng = (seed: number) => {
      let s = seed >>> 0;
      return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
      };
    };

    // 6 fluffy volumetric cumulus formations (generous padded canvas so ZERO puff ever clips!)
    this.cloudSprites = [];
    for (let idx = 0; idx < 6; idx++) {
      const rand = rng(9103 + idx * 7919);
      const w = 420;
      const h = 300;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) continue;

      const puffs: Array<{ x: number; y: number; r: number; lit: number }> = [];
      const count = 36 + Math.floor(rand() * 10);
      const lobes = 3 + Math.floor(rand() * 3);
      const lobeCenters: Array<{ x: number; y: number; spread: number }> = [];
      for (let l = 0; l < lobes; l++) {
        lobeCenters.push({
          x: w * (0.34 + rand() * 0.32),
          y: h * (0.36 + rand() * 0.28),
          spread: 24 + rand() * 28,
        });
      }

      for (let i = 0; i < count; i++) {
        const lobe = lobeCenters[i % lobes];
        const ang = rand() * Math.PI * 2;
        const dist = Math.pow(rand(), 0.72) * lobe.spread * 1.35;
        const r = 20 + rand() * 32;
        const margin = r * 1.25 + 18;
        const px = Math.max(margin, Math.min(w - margin, lobe.x + Math.cos(ang) * dist * 1.2));
        const py = Math.max(margin, Math.min(h - margin, lobe.y + Math.sin(ang) * dist * 0.82));
        const lit = Math.max(0, Math.min(1, 0.74 - (py / h) * 0.55 - (px / w) * 0.16 + rand() * 0.24));
        puffs.push({ x: px, y: py, r, lit });
      }

      // Pass 1: Cool cloud underside shadow offset down-right
      for (const p of puffs) {
        const g = ctx.createRadialGradient(p.x + 12, p.y + 14, p.r * 0.1, p.x + 12, p.y + 14, p.r * 1.15);
        g.addColorStop(0, 'rgba(26, 40, 56, 0.26)');
        g.addColorStop(0.6, 'rgba(34, 52, 70, 0.12)');
        g.addColorStop(1, 'rgba(34, 52, 70, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x + 12, p.y + 14, p.r * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pass 2: Mid-density neutral cloud vapor body
      for (const p of puffs) {
        const shade = Math.round(176 + p.lit * 42);
        const g = ctx.createRadialGradient(p.x, p.y, p.r * 0.08, p.x, p.y, p.r);
        g.addColorStop(0, `rgba(${shade}, ${shade + 8}, ${shade + 16}, 0.26)`);
        g.addColorStop(0.55, `rgba(${shade - 10}, ${shade}, ${shade + 10}, 0.12)`);
        g.addColorStop(1, `rgba(${shade}, ${shade}, ${shade}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pass 3: Sunlit warm-white cumulus upper crests (shifted slightly top-left)
      for (const p of puffs) {
        if (p.lit < 0.35) continue;
        const hx = p.x - 5;
        const hy = p.y - 6;
        const hr = p.r * 0.78;
        const g = ctx.createRadialGradient(hx, hy, hr * 0.05, hx, hy, hr);
        g.addColorStop(0, `rgba(252, 253, 255, ${(0.22 + p.lit * 0.2).toFixed(3)})`);
        g.addColorStop(0.58, `rgba(235, 243, 250, ${(0.08 + p.lit * 0.08).toFixed(3)})`);
        g.addColorStop(1, 'rgba(235, 243, 250, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(hx, hy, hr, 0, Math.PI * 2);
        ctx.fill();
      }

      this.cloudSprites.push(c);
    }

    // 3 thin wind-sheared high-altitude cirrus mist wisps (generously padded, zero edge clipping!)
    this.cirrusSprites = [];
    for (let idx = 0; idx < 3; idx++) {
      const rand = rng(4409 + idx * 3571);
      const w = 340;
      const h = 200;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) continue;

      for (let i = 0; i < 24; i++) {
        const rx = 18 + rand() * 32;
        const ry = 8 + rand() * 13;
        const mx = rx + 16;
        const my = rx * 0.7 + 16;
        const px = mx + rand() * (w - mx * 2);
        const py = my + rand() * (h - my * 2);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate((rand() - 0.5) * 0.32);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
        g.addColorStop(0, 'rgba(242, 248, 255, 0.13)');
        g.addColorStop(0.55, 'rgba(224, 236, 246, 0.045)');
        g.addColorStop(1, 'rgba(224, 236, 246, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      this.cirrusSprites.push(c);
    }
  }

  public getCloudSprite(index: number, layer: 'mid' | 'fore'): HTMLCanvasElement | null {
    const list = layer === 'mid' ? this.cloudSprites : this.cirrusSprites;
    if (list.length === 0) return null;
    return list[Math.abs(index) % list.length];
  }

  public getJetPreviewDataUrl(jetId: JetId): string {
    const img = this.assets.jets[jetId];
    if (img) return img.src;
    return `./assets/jets/${jetId}.png`;
  }

  public getJetDrawSize(jetId: JetId, baseSize: number): { w: number; h: number } {
    const img = this.assets.jets[jetId];
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const aspect = img.naturalWidth / img.naturalHeight;
      if (aspect > 1.25) {
        const drawW = baseSize * 1.28;
        return { w: drawW, h: drawW / aspect };
      }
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
    drawShadow = true,
  ): void {
    const { w: drawW, h: drawH } = this.getJetDrawSize(jetId, baseSize);
    const spinScale = rollSpin > 0 ? Math.cos(rollSpin * Math.PI * 2) : 1;
    const bankScale = 1 - Math.abs(bankAngle) * 0.2;
    const scaleX = Math.max(0.24, Math.abs(spinScale) * bankScale) * (spinScale < 0 ? -1 : 1);
    const tiltRad = bankAngle * 0.13;

    // High-altitude offset silhouette drop shadow (adds immediate 3D air-to-ground altitude depth!)
    const shadow = this.jetShadows[jetId];
    if (drawShadow && shadow) {
      ctx.save();
      ctx.translate(x + 26, y + 34);
      ctx.rotate(tiltRad);
      ctx.scale(scaleX * 0.92, 0.92);
      ctx.globalAlpha = 0.24;
      ctx.drawImage(shadow, -drawW * 0.56, -drawH * 0.56, drawW * 1.12, drawH * 1.12);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tiltRad);
    ctx.scale(scaleX, 1);

    // Realistic twin supersonic Mach-diamond afterburner plumes
    this.drawAfterburners(ctx, jetId, drawW, drawH, afterburner);

    const img = this.assets.jets[jetId];
    if (img) {
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

      // Subtle atmospheric sunlight highlight across banked wing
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
    const pulse = 0.88 + Math.sin(performance.now() * 0.048) * 0.12;
    const flameLen = drawH * (0.26 + intensity * 0.16) * pulse;
    const nozzleY = jetId === 'b21' ? drawH * 0.34 : drawH * 0.43;
    const offsets =
      jetId === 'b21'
        ? [-drawW * 0.12, drawW * 0.12]
        : jetId === 'su35'
          ? [-drawW * 0.11, drawW * 0.11]
          : [-drawW * 0.09, drawW * 0.09];
    const halfW = Math.max(2.5, drawW * 0.04);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const ox of offsets) {
      const outer = ctx.createLinearGradient(ox, nozzleY, ox, nozzleY + flameLen);
      outer.addColorStop(0, 'rgba(255, 238, 200, 0.92)');
      outer.addColorStop(0.32, 'rgba(255, 148, 52, 0.72)');
      outer.addColorStop(0.76, 'rgba(214, 82, 22, 0.25)');
      outer.addColorStop(1, 'rgba(180, 56, 12, 0)');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.moveTo(ox - halfW, nozzleY);
      ctx.lineTo(ox + halfW, nozzleY);
      ctx.lineTo(ox, nozzleY + flameLen);
      ctx.closePath();
      ctx.fill();

      const coreLen = flameLen * 0.54;
      const inner = ctx.createLinearGradient(ox, nozzleY, ox, nozzleY + coreLen);
      inner.addColorStop(0, 'rgba(242, 250, 255, 0.98)');
      inner.addColorStop(0.45, 'rgba(136, 206, 255, 0.7)');
      inner.addColorStop(1, 'rgba(92, 165, 255, 0)');
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.moveTo(ox - halfW * 0.5, nozzleY);
      ctx.lineTo(ox + halfW * 0.5, nozzleY);
      ctx.lineTo(ox, nozzleY + coreLen);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 248, 224, 0.75)';
      for (const frac of [0.22, 0.44]) {
        const my = nozzleY + flameLen * frac;
        ctx.beginPath();
        ctx.ellipse(ox, my, halfW * 0.34, halfW * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawFallbackJet(ctx: CanvasRenderingContext2D, jetId: JetId, w: number, h: number): void {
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
    const img = this.assets.enemies[spriteKey];
    let drawW = maxW;
    let drawH = maxH;
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
      drawW = img.naturalWidth * scale;
      drawH = img.naturalHeight * scale;
    }

    // Real altitude drop shadow matching enemy aircraft silhouette
    const shadow = this.enemyShadows[spriteKey];
    if (shadow) {
      const offX = spriteKey === 'dreadnought' ? 38 : 24;
      const offY = spriteKey === 'dreadnought' ? 46 : 32;
      ctx.save();
      ctx.translate(x + offX, y + offY);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.24;
      ctx.drawImage(shadow, -drawW * 0.56, -drawH * 0.56, drawW * 1.12, drawH * 1.12);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    if (img) {
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      this.drawFallbackEnemy(ctx, spriteKey, drawW, drawH);
    }

    if (flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 224, 178, ${Math.min(0.42, flash * 0.45)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, drawW * 0.34, drawH * 0.32, 0, 0, Math.PI * 2);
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
    const seamless = this.seamlessTheaters[theaterId];

    if (seamless && seamless.width > 0 && seamless.height > 0) {
      // Pure upright seamless scrolling using cosine-feathered tile (ZERO mirror butterfly seam!)
      const scale = width / seamless.width;
      const tileH = Math.max(Math.round(seamless.height * scale), 300);
      const offset = ((scrollY % tileH) + tileH) % tileH;

      for (let i = -1; i <= Math.ceil(height / tileH) + 1; i++) {
        const y = offset + i * tileH;
        if (y > height + 4 || y + tileH < -4) continue;
        ctx.drawImage(seamless, 0, y, width, tileH + 1);
      }

      // Subtle atmospheric altitude vignette
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        width * 0.24,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      vig.addColorStop(0, 'rgba(6, 13, 20, 0.14)');
      vig.addColorStop(1, 'rgba(4, 9, 15, 0.48)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, theater.palette.baseTop);
      grad.addColorStop(1, theater.palette.baseBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Ultra-subtle military map coordinate grid
    ctx.save();
    ctx.strokeStyle = 'rgba(180, 215, 235, 0.04)';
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
