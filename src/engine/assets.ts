import type { EnemySpriteKey, JetId, LiveryId, TheaterId } from '../types';
import { getTheaterById } from '../data/theaters';

export interface LoadedAssets {
  jets: Partial<Record<JetId, HTMLImageElement>>;
  enemies: Partial<Record<EnemySpriteKey, HTMLImageElement>>;
  theaters: Partial<Record<TheaterId, HTMLImageElement>>;
}

const ALL_JET_IDS: readonly JetId[] = [
  'j20',
  'su35',
  'f22',
  'b21',
  'j35',
  'f15ex',
  'yf23',
  'adfx01',
];

const ALL_ENEMY_KEYS: readonly EnemySpriteKey[] = [
  'interceptor',
  'bomber',
  'ace_fox',
  'dreadnought',
  'beluga_fortress',
  'manticore_gunship',
  'night_owl',
  'sovereign_orbital',
  'ew_jammer',
  'gunship',
  'stealth_striker',
  'supply_transport',
];

const ALL_THEATER_IDS: readonly TheaterId[] = [
  'ocean',
  'canyon',
  'arctic',
  'desert',
  'nightcity',
  'stratosphere',
];

const LARGE_ENEMY_KEYS: ReadonlySet<EnemySpriteKey> = new Set([
  'dreadnought',
  'beluga_fortress',
  'manticore_gunship',
  'night_owl',
  'sovereign_orbital',
]);

interface AfterburnerProfile {
  nozzleY: number;
  offsets: readonly number[];
  widthFactor: number;
  lengthScale: number;
  lowIr?: boolean;
  experimental?: boolean;
}

const AFTERBURNER_PROFILES: Record<JetId, AfterburnerProfile> = {
  j20: { nozzleY: 0.43, offsets: [-0.085, 0.085], widthFactor: 0.038, lengthScale: 1.0 },
  su35: { nozzleY: 0.44, offsets: [-0.118, 0.118], widthFactor: 0.043, lengthScale: 1.08 },
  f22: { nozzleY: 0.43, offsets: [-0.09, 0.09], widthFactor: 0.04, lengthScale: 1.02 },
  b21: { nozzleY: 0.34, offsets: [-0.128, 0.128], widthFactor: 0.034, lengthScale: 0.78, lowIr: true },
  j35: { nozzleY: 0.43, offsets: [-0.095, 0.095], widthFactor: 0.039, lengthScale: 1.0 },
  f15ex: { nozzleY: 0.44, offsets: [-0.126, 0.126], widthFactor: 0.046, lengthScale: 1.14 },
  yf23: { nozzleY: 0.39, offsets: [-0.114, 0.114], widthFactor: 0.037, lengthScale: 0.92, lowIr: true },
  adfx01: { nozzleY: 0.44, offsets: [-0.104, 0.104], widthFactor: 0.044, lengthScale: 1.18, experimental: true },
};

interface LiveryFallbackPalette {
  hull: string;
  hullShade: string;
  trim: string;
  canopy: string;
  stripe: string;
  stripeSecondary: string;
}

function getFallbackLiveryPalette(livery: LiveryId): LiveryFallbackPalette {
  if (livery === 'arctic') {
    return {
      hull: '#cfdbe6',
      hullShade: '#9aaec0',
      trim: '#e8f1f8',
      canopy: '#2c3d4f',
      stripe: '#7c93a8',
      stripeSecondary: '#f2f7fc',
    };
  }
  if (livery === 'ace') {
    return {
      hull: '#252c36',
      hullShade: '#171c24',
      trim: '#69788a',
      canopy: '#a85a26',
      stripe: '#d43a2f',
      stripeSecondary: '#f0a43c',
    };
  }
  return {
    hull: '#4b5a6b',
    hullShade: '#35414f',
    trim: '#9bb0c4',
    canopy: '#25394d',
    stripe: '#6a7d91',
    stripeSecondary: '#cfdbe6',
  };
}

class AssetManager {
  public readonly assets: LoadedAssets = {
    jets: {},
    enemies: {},
    theaters: {},
  };

  private jetShadows: Partial<Record<JetId, HTMLCanvasElement>> = {};
  private jetLiveries: Partial<Record<JetId, Partial<Record<Exclude<LiveryId, 'standard'>, HTMLCanvasElement>>>> = {};
  private jetPreviewUrls: Partial<Record<string, string>> = {};
  private failedJets = new Set<JetId>();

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

    for (const id of ALL_JET_IDS) {
      this.tryLoadImage(
        `./assets/jets/${id}.png`,
        (img) => {
          this.failedJets.delete(id);
          this.assets.jets[id] = img;
          this.jetShadows[id] = this.bakeSilhouetteShadow(img);
          this.jetLiveries[id] = {
            arctic: this.bakeJetLivery(img, 'arctic'),
            ace: this.bakeJetLivery(img, 'ace'),
          };
          delete this.jetPreviewUrls[`${id}:standard`];
          delete this.jetPreviewUrls[`${id}:arctic`];
          delete this.jetPreviewUrls[`${id}:ace`];
          this.notify();
        },
        () => {
          this.failedJets.add(id);
          this.notify();
        },
      );
    }

    for (const key of ALL_ENEMY_KEYS) {
      this.tryLoadImage(`./assets/enemies/${key}.png`, (img) => {
        this.assets.enemies[key] = img;
        this.enemyShadows[key] = this.bakeSilhouetteShadow(img);
        this.notify();
      });
    }

    for (const id of ALL_THEATER_IDS) {
      this.tryLoadImage(`./assets/theaters/${id}.jpg`, (img) => {
        this.assets.theaters[id] = img;
        this.seamlessTheaters[id] = this.bakeSeamlessTheater(img);
        this.notify();
      });
    }
  }

  private tryLoadImage(
    src: string,
    onLoad: (img: HTMLImageElement) => void,
    onError?: () => void,
  ): void {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth > 8 && img.naturalHeight > 8) {
        onLoad(img);
      } else {
        onError?.();
      }
    };
    img.onerror = () => {
      onError?.();
    };
    img.src = src;
  }

  /**
   * Bakes crisp livery-tinted offscreen canvases ('arctic' and 'ace') clipped strictly to silhouette.
   */
  private bakeJetLivery(
    img: HTMLImageElement,
    livery: Exclude<LiveryId, 'standard'>,
  ): HTMLCanvasElement {
    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(16, Math.round(img.naturalWidth * scale));
    const h = Math.max(16, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return c;

    if (livery === 'arctic') {
      ctx.filter = 'saturate(0.35) brightness(1.24) contrast(1.06)';
      ctx.drawImage(img, 0, 0, w, h);
      ctx.filter = 'none';

      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';

      // High-altitude winter-white / ice-grey airframe wash
      ctx.fillStyle = 'rgba(218, 232, 244, 0.15)';
      ctx.fillRect(0, 0, w, h);

      // Angular snow-camo splinter bands clipped cleanly inside silhouette
      ctx.fillStyle = 'rgba(136, 156, 174, 0.27)';
      ctx.beginPath();
      ctx.moveTo(w * 0.04, h * 0.44);
      ctx.lineTo(w * 0.36, h * 0.28);
      ctx.lineTo(w * 0.46, h * 0.38);
      ctx.lineTo(w * 0.14, h * 0.58);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(w * 0.56, h * 0.48);
      ctx.lineTo(w * 0.94, h * 0.36);
      ctx.lineTo(w * 0.98, h * 0.5);
      ctx.lineTo(w * 0.62, h * 0.64);
      ctx.closePath();
      ctx.fill();

      // Crisp glacier-white tactical snow-camo accent stripe
      ctx.fillStyle = 'rgba(244, 249, 255, 0.28)';
      ctx.beginPath();
      ctx.moveTo(w * 0.24, h * 0.62);
      ctx.lineTo(w * 0.76, h * 0.54);
      ctx.lineTo(w * 0.79, h * 0.6);
      ctx.lineTo(w * 0.21, h * 0.68);
      ctx.closePath();
      ctx.fill();

      // Subtle low-vis arctic ice-slate wingtip marker bars
      ctx.fillStyle = 'rgba(232, 242, 250, 0.44)';
      ctx.fillRect(0, h * 0.55, w * 0.17, h * 0.042);
      ctx.fillRect(w * 0.83, h * 0.55, w * 0.17, h * 0.042);
      ctx.restore();
    } else {
      // 'ace': obsidian stealth contrast + crimson-amber wingtip identification stripes
      ctx.filter = 'contrast(1.18) brightness(0.82) saturate(0.85)';
      ctx.drawImage(img, 0, 0, w, h);
      ctx.filter = 'none';

      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';

      // Deep matte obsidian coating depth
      ctx.fillStyle = 'rgba(10, 14, 20, 0.17)';
      ctx.fillRect(0, 0, w, h);

      // Left & right crimson ace wingtip identification stripes
      ctx.fillStyle = 'rgba(218, 52, 42, 0.88)';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.48);
      ctx.lineTo(w * 0.23, h * 0.36);
      ctx.lineTo(w * 0.23, h * 0.44);
      ctx.lineTo(0, h * 0.56);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(w, h * 0.48);
      ctx.lineTo(w * 0.77, h * 0.36);
      ctx.lineTo(w * 0.77, h * 0.44);
      ctx.lineTo(w, h * 0.56);
      ctx.closePath();
      ctx.fill();

      // Crisp tactical amber pinstripe accompanying crimson wingtip markings
      ctx.fillStyle = 'rgba(240, 164, 60, 0.9)';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.575);
      ctx.lineTo(w * 0.23, h * 0.455);
      ctx.lineTo(w * 0.23, h * 0.48);
      ctx.lineTo(0, h * 0.6);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(w, h * 0.575);
      ctx.lineTo(w * 0.77, h * 0.455);
      ctx.lineTo(w * 0.77, h * 0.48);
      ctx.lineTo(w, h * 0.6);
      ctx.closePath();
      ctx.fill();

      // Rear fuselage ace squadron identification band
      ctx.fillStyle = 'rgba(218, 52, 42, 0.62)';
      ctx.fillRect(w * 0.35, h * 0.73, w * 0.3, h * 0.028);
      ctx.fillStyle = 'rgba(240, 164, 60, 0.78)';
      ctx.fillRect(w * 0.37, h * 0.764, w * 0.26, h * 0.014);
      ctx.restore();
    }

    return c;
  }

  /**
   * Generates a crisp procedural preview image when a jet PNG is not yet present on disk.
   */
  private bakeFallbackPreviewUrl(jetId: JetId, livery: LiveryId): string {
    const c = document.createElement('canvas');
    c.width = 240;
    c.height = 240;
    const ctx = c.getContext('2d');
    if (!ctx) return `./assets/jets/${jetId}.png`;
    const { w, h } = this.getJetDrawSize(jetId, 165);
    ctx.save();
    ctx.translate(120, 120);
    this.drawFallbackJet(ctx, jetId, w, h, livery);
    ctx.restore();
    try {
      return c.toDataURL('image/png');
    } catch {
      return `./assets/jets/${jetId}.png`;
    }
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
   * Eliminates mirror butterfly seams while wrapping smoothly with zero horizontal break.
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

    ctx.drawImage(img, 0, 0, w, outH, 0, 0, w, outH);

    const strip = document.createElement('canvas');
    strip.width = w;
    strip.height = overlap;
    const sctx = strip.getContext('2d');
    if (sctx) {
      sctx.drawImage(img, 0, outH, w, overlap, 0, 0, w, overlap);
      try {
        const stripData = sctx.getImageData(0, 0, w, overlap);
        const d = stripData.data;
        for (let y = 0; y < overlap; y++) {
          const weight = 0.5 * (1 + Math.cos((Math.PI * y) / overlap));
          const rowOff = y * w * 4;
          for (let x = 0; x < w; x++) {
            d[rowOff + x * 4 + 3] = Math.round(255 * weight);
          }
        }
        sctx.putImageData(stripData, 0, 0);
        ctx.drawImage(strip, 0, 0);
      } catch {
        // Fallback linear destination alpha blend if pixel read is restricted
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.drawImage(strip, 0, 0);
        ctx.restore();
      }
    }

    return canvas;
  }

  /**
   * Pre-bakes 6 volumetric cumulus cloud sprites & 3 wind-sheared high-altitude cirrus sheets
   * from 36-46 layered sunlit/shadowed puffs with generous canvas padding (zero edge clipping).
   */
  private bakeCloudSprites(): void {
    const rng = (seed: number) => {
      let s = seed >>> 0;
      return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
      };
    };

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
        g.addColorStop(0, 'rgba(24, 36, 50, 0.25)');
        g.addColorStop(0.6, 'rgba(32, 48, 66, 0.11)');
        g.addColorStop(1, 'rgba(32, 48, 66, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x + 12, p.y + 14, p.r * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pass 2: Mid-density vapor body
      for (const p of puffs) {
        const shade = Math.round(176 + p.lit * 42);
        const g = ctx.createRadialGradient(p.x, p.y, p.r * 0.08, p.x, p.y, p.r);
        g.addColorStop(0, `rgba(${shade}, ${shade + 7}, ${shade + 14}, 0.25)`);
        g.addColorStop(0.55, `rgba(${shade - 10}, ${shade}, ${shade + 9}, 0.11)`);
        g.addColorStop(1, `rgba(${shade}, ${shade}, ${shade}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pass 3: Sunlit upper crests shifted slightly top-left
      for (const p of puffs) {
        if (p.lit < 0.35) continue;
        const hx = p.x - 5;
        const hy = p.y - 6;
        const hr = p.r * 0.78;
        const g = ctx.createRadialGradient(hx, hy, hr * 0.05, hx, hy, hr);
        g.addColorStop(0, `rgba(250, 252, 255, ${(0.22 + p.lit * 0.2).toFixed(3)})`);
        g.addColorStop(0.58, `rgba(232, 240, 248, ${(0.08 + p.lit * 0.08).toFixed(3)})`);
        g.addColorStop(1, 'rgba(232, 240, 248, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(hx, hy, hr, 0, Math.PI * 2);
        ctx.fill();
      }

      this.cloudSprites.push(c);
    }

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
        g.addColorStop(0, 'rgba(240, 246, 252, 0.13)');
        g.addColorStop(0.55, 'rgba(220, 232, 242, 0.045)');
        g.addColorStop(1, 'rgba(220, 232, 242, 0)');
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

  public getJetPreviewDataUrl(jetId: JetId, livery: LiveryId = 'standard'): string {
    const cacheKey = `${jetId}:${livery}`;
    const cached = this.jetPreviewUrls[cacheKey];
    if (cached) return cached;

    if (livery !== 'standard') {
      const liveryCanvas = this.jetLiveries[jetId]?.[livery];
      if (liveryCanvas) {
        try {
          const url = liveryCanvas.toDataURL('image/png');
          this.jetPreviewUrls[cacheKey] = url;
          return url;
        } catch {
          // Fall back to base sprite if tainted
        }
      }
    }

    const img = this.assets.jets[jetId];
    if (img) {
      this.jetPreviewUrls[cacheKey] = img.src;
      return img.src;
    }

    if (this.failedJets.has(jetId)) {
      const fallbackUrl = this.bakeFallbackPreviewUrl(jetId, livery);
      this.jetPreviewUrls[cacheKey] = fallbackUrl;
      return fallbackUrl;
    }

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
    switch (jetId) {
      case 'b21':
        return { w: baseSize * 1.26, h: baseSize * 0.64 };
      case 'yf23':
        return { w: baseSize * 0.86, h: baseSize * 1.14 };
      case 'adfx01':
        return { w: baseSize * 0.94, h: baseSize * 1.12 };
      case 'f15ex':
        return { w: baseSize * 0.9, h: baseSize * 1.08 };
      case 'j35':
        return { w: baseSize * 0.84, h: baseSize * 1.06 };
      default:
        return { w: baseSize * 0.84, h: baseSize * 1.08 };
    }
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
    livery: LiveryId = 'standard',
    stealthAlpha = 1,
  ): void {
    const { w: drawW, h: drawH } = this.getJetDrawSize(jetId, baseSize);
    const spinScale = rollSpin > 0 ? Math.cos(rollSpin * Math.PI * 2) : 1;
    const bankScale = 1 - Math.abs(bankAngle) * 0.2;
    const scaleX = Math.max(0.24, Math.abs(spinScale) * bankScale) * (spinScale < 0 ? -1 : 1);
    const tiltRad = bankAngle * 0.13;
    const alpha = Math.max(0.15, Math.min(1, stealthAlpha));

    const shadow = this.jetShadows[jetId];
    if (drawShadow) {
      ctx.save();
      ctx.translate(x + 26, y + 34);
      ctx.rotate(tiltRad);
      ctx.scale(scaleX * 0.92, 0.92);
      if (shadow) {
        ctx.globalAlpha = 0.24 * alpha;
        ctx.drawImage(shadow, -drawW * 0.56, -drawH * 0.56, drawW * 1.12, drawH * 1.12);
      } else {
        ctx.globalAlpha = 0.2 * alpha;
        ctx.fillStyle = '#030811';
        ctx.beginPath();
        ctx.moveTo(0, -drawH * 0.44);
        ctx.lineTo(drawW * 0.46, drawH * 0.16);
        ctx.lineTo(0, drawH * 0.4);
        ctx.lineTo(-drawW * 0.46, drawH * 0.16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tiltRad);
    ctx.scale(scaleX, 1);
    ctx.globalAlpha = alpha;

    // Distinct supersonic Mach-diamond afterburner plumes per airframe
    this.drawAfterburners(ctx, jetId, drawW, drawH, afterburner, alpha);

    const sprite: CanvasImageSource | undefined =
      livery === 'standard'
        ? this.assets.jets[jetId]
        : (this.jetLiveries[jetId]?.[livery] ?? this.assets.jets[jetId]);

    if (sprite) {
      ctx.drawImage(sprite, -drawW / 2, -drawH / 2, drawW, drawH);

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
      this.drawFallbackJet(ctx, jetId, drawW, drawH, livery);
    }

    // Subtle low-observable radar-cloaking contour pulse when stealth opacity is active
    if (alpha < 0.95) {
      const shimmer = 0.25 + 0.2 * Math.sin(performance.now() * 0.014);
      ctx.save();
      ctx.globalAlpha = shimmer;
      ctx.strokeStyle = '#5ee09b';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.ellipse(0, 0, drawW * 0.48, drawH * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawAfterburners(
    ctx: CanvasRenderingContext2D,
    jetId: JetId,
    drawW: number,
    drawH: number,
    intensity: number,
    stealthAlpha: number,
  ): void {
    const profile = AFTERBURNER_PROFILES[jetId];
    const pulse = 0.88 + Math.sin(performance.now() * 0.048) * 0.12;
    const flameLen = drawH * (0.25 + intensity * 0.16) * profile.lengthScale * pulse;
    const nozzleY = drawH * profile.nozzleY;
    const halfW = Math.max(2.4, drawW * profile.widthFactor);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = stealthAlpha * (profile.lowIr ? 0.72 : 0.96);

    for (const relOx of profile.offsets) {
      const ox = drawW * relOx;
      const outer = ctx.createLinearGradient(ox, nozzleY, ox, nozzleY + flameLen);
      if (profile.experimental) {
        outer.addColorStop(0, 'rgba(255, 246, 224, 0.96)');
        outer.addColorStop(0.28, 'rgba(240, 164, 60, 0.82)');
        outer.addColorStop(0.68, 'rgba(214, 72, 42, 0.34)');
        outer.addColorStop(1, 'rgba(180, 48, 20, 0)');
      } else if (profile.lowIr) {
        outer.addColorStop(0, 'rgba(232, 242, 250, 0.82)');
        outer.addColorStop(0.35, 'rgba(196, 174, 138, 0.5)');
        outer.addColorStop(0.8, 'rgba(140, 118, 96, 0.16)');
        outer.addColorStop(1, 'rgba(110, 96, 82, 0)');
      } else {
        outer.addColorStop(0, 'rgba(255, 238, 200, 0.92)');
        outer.addColorStop(0.32, 'rgba(255, 148, 52, 0.72)');
        outer.addColorStop(0.76, 'rgba(214, 82, 22, 0.25)');
        outer.addColorStop(1, 'rgba(180, 56, 12, 0)');
      }

      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.moveTo(ox - halfW, nozzleY);
      ctx.lineTo(ox + halfW, nozzleY);
      ctx.lineTo(ox, nozzleY + flameLen);
      ctx.closePath();
      ctx.fill();

      const coreLen = flameLen * 0.54;
      const inner = ctx.createLinearGradient(ox, nozzleY, ox, nozzleY + coreLen);
      inner.addColorStop(0, 'rgba(244, 250, 255, 0.98)');
      inner.addColorStop(
        0.45,
        profile.experimental ? 'rgba(255, 206, 132, 0.78)' : 'rgba(156, 208, 246, 0.68)',
      );
      inner.addColorStop(1, 'rgba(110, 166, 228, 0)');
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.moveTo(ox - halfW * 0.5, nozzleY);
      ctx.lineTo(ox + halfW * 0.5, nozzleY);
      ctx.lineTo(ox, nozzleY + coreLen);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 248, 224, 0.76)';
      for (const frac of [0.22, 0.44]) {
        const my = nozzleY + flameLen * frac;
        ctx.beginPath();
        ctx.ellipse(ox, my, halfW * 0.34, halfW * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Detailed distinct top-down military silhouettes for all 8 player jets (pointing -Y upward).
   */
  private drawFallbackJet(
    ctx: CanvasRenderingContext2D,
    jetId: JetId,
    w: number,
    h: number,
    livery: LiveryId = 'standard',
  ): void {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const pal = getFallbackLiveryPalette(livery);

    ctx.save();
    ctx.fillStyle = pal.hull;
    ctx.strokeStyle = pal.trim;
    ctx.lineWidth = Math.max(1.1, w * 0.018);
    ctx.lineJoin = 'round';

    ctx.beginPath();
    switch (jetId) {
      case 'b21': {
        // Stealth flying wing with W-shaped sawtooth trailing edge
        ctx.moveTo(0, -hh * 0.88);
        ctx.lineTo(hw * 0.98, hh * 0.28);
        ctx.lineTo(hw * 0.72, hh * 0.44);
        ctx.lineTo(hw * 0.44, hh * 0.16);
        ctx.lineTo(0, hh * 0.54);
        ctx.lineTo(-hw * 0.44, hh * 0.16);
        ctx.lineTo(-hw * 0.72, hh * 0.44);
        ctx.lineTo(-hw * 0.98, hh * 0.28);
        break;
      }
      case 'j20': {
        // Long sleek stealth fuselage + forward canards + cropped delta wings + twin canted tails
        ctx.moveTo(0, -hh * 0.98);
        ctx.lineTo(hw * 0.15, -hh * 0.48);
        ctx.lineTo(hw * 0.48, -hh * 0.32);
        ctx.lineTo(hw * 0.42, -hh * 0.18);
        ctx.lineTo(hw * 0.18, -hh * 0.18);
        ctx.lineTo(hw * 0.94, hh * 0.32);
        ctx.lineTo(hw * 0.86, hh * 0.52);
        ctx.lineTo(hw * 0.32, hh * 0.52);
        ctx.lineTo(hw * 0.4, hh * 0.86);
        ctx.lineTo(hw * 0.14, hh * 0.88);
        ctx.lineTo(0, hh * 0.76);
        ctx.lineTo(-hw * 0.14, hh * 0.88);
        ctx.lineTo(-hw * 0.4, hh * 0.86);
        ctx.lineTo(-hw * 0.32, hh * 0.52);
        ctx.lineTo(-hw * 0.86, hh * 0.52);
        ctx.lineTo(-hw * 0.94, hh * 0.32);
        ctx.lineTo(-hw * 0.18, -hh * 0.18);
        ctx.lineTo(-hw * 0.42, -hh * 0.18);
        ctx.lineTo(-hw * 0.48, -hh * 0.32);
        ctx.lineTo(-hw * 0.15, -hh * 0.48);
        break;
      }
      case 'su35': {
        // Needle radome, wide sweeping flanker wings with LERX, twin booms + central tail sting
        ctx.moveTo(0, -hh * 0.98);
        ctx.lineTo(hw * 0.16, -hh * 0.4);
        ctx.lineTo(hw * 0.32, -hh * 0.14);
        ctx.lineTo(hw * 0.96, hh * 0.24);
        ctx.lineTo(hw * 0.9, hh * 0.42);
        ctx.lineTo(hw * 0.32, hh * 0.36);
        ctx.lineTo(hw * 0.58, hh * 0.76);
        ctx.lineTo(hw * 0.28, hh * 0.86);
        ctx.lineTo(hw * 0.12, hh * 0.76);
        ctx.lineTo(0, hh * 0.94);
        ctx.lineTo(-hw * 0.12, hh * 0.76);
        ctx.lineTo(-hw * 0.28, hh * 0.86);
        ctx.lineTo(-hw * 0.58, hh * 0.76);
        ctx.lineTo(-hw * 0.32, hh * 0.36);
        ctx.lineTo(-hw * 0.9, hh * 0.42);
        ctx.lineTo(-hw * 0.96, hh * 0.24);
        ctx.lineTo(-hw * 0.32, -hh * 0.14);
        ctx.lineTo(-hw * 0.16, -hh * 0.4);
        break;
      }
      case 'f22': {
        // Chined diamond nose + trapezoidal clipped wings + canted twin tails
        ctx.moveTo(0, -hh * 0.96);
        ctx.lineTo(hw * 0.24, -hh * 0.34);
        ctx.lineTo(hw * 0.95, hh * 0.18);
        ctx.lineTo(hw * 0.88, hh * 0.42);
        ctx.lineTo(hw * 0.3, hh * 0.36);
        ctx.lineTo(hw * 0.56, hh * 0.74);
        ctx.lineTo(hw * 0.24, hh * 0.86);
        ctx.lineTo(0, hh * 0.76);
        ctx.lineTo(-hw * 0.24, hh * 0.86);
        ctx.lineTo(-hw * 0.56, hh * 0.74);
        ctx.lineTo(-hw * 0.3, hh * 0.36);
        ctx.lineTo(-hw * 0.88, hh * 0.42);
        ctx.lineTo(-hw * 0.95, hh * 0.18);
        ctx.lineTo(-hw * 0.24, -hh * 0.34);
        break;
      }
      case 'j35': {
        // Compact carrier stealth fighter with broad trapezoidal wings & compact twin tail
        ctx.moveTo(0, -hh * 0.94);
        ctx.lineTo(hw * 0.22, -hh * 0.34);
        ctx.lineTo(hw * 0.92, hh * 0.14);
        ctx.lineTo(hw * 0.9, hh * 0.38);
        ctx.lineTo(hw * 0.28, hh * 0.42);
        ctx.lineTo(hw * 0.48, hh * 0.78);
        ctx.lineTo(hw * 0.18, hh * 0.86);
        ctx.lineTo(0, hh * 0.78);
        ctx.lineTo(-hw * 0.18, hh * 0.86);
        ctx.lineTo(-hw * 0.48, hh * 0.78);
        ctx.lineTo(-hw * 0.28, hh * 0.42);
        ctx.lineTo(-hw * 0.9, hh * 0.38);
        ctx.lineTo(-hw * 0.92, hh * 0.14);
        ctx.lineTo(-hw * 0.22, -hh * 0.34);
        break;
      }
      case 'f15ex': {
        // Dual rectangular intake shoulders, broad cropped delta wing, wide twin rear booms
        ctx.moveTo(0, -hh * 0.96);
        ctx.lineTo(hw * 0.14, -hh * 0.42);
        ctx.lineTo(hw * 0.32, -hh * 0.36);
        ctx.lineTo(hw * 0.34, -hh * 0.16);
        ctx.lineTo(hw * 0.96, hh * 0.2);
        ctx.lineTo(hw * 0.92, hh * 0.44);
        ctx.lineTo(hw * 0.36, hh * 0.42);
        ctx.lineTo(hw * 0.56, hh * 0.78);
        ctx.lineTo(hw * 0.28, hh * 0.88);
        ctx.lineTo(hw * 0.08, hh * 0.78);
        ctx.lineTo(-hw * 0.08, hh * 0.78);
        ctx.lineTo(-hw * 0.28, hh * 0.88);
        ctx.lineTo(-hw * 0.56, hh * 0.78);
        ctx.lineTo(-hw * 0.36, hh * 0.42);
        ctx.lineTo(-hw * 0.92, hh * 0.44);
        ctx.lineTo(-hw * 0.96, hh * 0.2);
        ctx.lineTo(-hw * 0.34, -hh * 0.16);
        ctx.lineTo(-hw * 0.32, -hh * 0.36);
        ctx.lineTo(-hw * 0.14, -hh * 0.42);
        break;
      }
      case 'yf23': {
        // Black Widow II: long chined nose, pure diamond mid-wings, wide splayed V-tail
        ctx.moveTo(0, -hh * 0.98);
        ctx.lineTo(hw * 0.2, -hh * 0.34);
        ctx.lineTo(hw * 0.96, hh * 0.06);
        ctx.lineTo(hw * 0.24, hh * 0.44);
        ctx.lineTo(hw * 0.68, hh * 0.76);
        ctx.lineTo(hw * 0.3, hh * 0.86);
        ctx.lineTo(0, hh * 0.68);
        ctx.lineTo(-hw * 0.3, hh * 0.86);
        ctx.lineTo(-hw * 0.68, hh * 0.76);
        ctx.lineTo(-hw * 0.24, hh * 0.44);
        ctx.lineTo(-hw * 0.96, hh * 0.06);
        ctx.lineTo(-hw * 0.2, -hh * 0.34);
        break;
      }
      case 'adfx01': {
        // Experimental forward-swept wings, forward canards, aggressive COFFIN nose
        ctx.moveTo(0, -hh * 0.98);
        ctx.lineTo(hw * 0.16, -hh * 0.48);
        ctx.lineTo(hw * 0.54, -hh * 0.34);
        ctx.lineTo(hw * 0.46, -hh * 0.2);
        ctx.lineTo(hw * 0.24, -hh * 0.16);
        ctx.lineTo(hw * 0.96, -hh * 0.02);
        ctx.lineTo(hw * 0.9, hh * 0.18);
        ctx.lineTo(hw * 0.34, hh * 0.42);
        ctx.lineTo(hw * 0.5, hh * 0.8);
        ctx.lineTo(hw * 0.18, hh * 0.88);
        ctx.lineTo(0, hh * 0.74);
        ctx.lineTo(-hw * 0.18, hh * 0.88);
        ctx.lineTo(-hw * 0.5, hh * 0.8);
        ctx.lineTo(-hw * 0.34, hh * 0.42);
        ctx.lineTo(-hw * 0.9, hh * 0.18);
        ctx.lineTo(-hw * 0.96, -hh * 0.02);
        ctx.lineTo(-hw * 0.24, -hh * 0.16);
        ctx.lineTo(-hw * 0.46, -hh * 0.2);
        ctx.lineTo(-hw * 0.54, -hh * 0.34);
        ctx.lineTo(-hw * 0.16, -hh * 0.48);
        break;
      }
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Wingtip identification stripes for 'ace' or 'arctic' fallback silhouettes
    if (livery === 'ace' || livery === 'arctic') {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = pal.stripe;
      ctx.fillRect(-hw, -hh * 0.06, hw * 0.4, hh * 0.32);
      ctx.fillRect(hw * 0.6, -hh * 0.06, hw * 0.4, hh * 0.32);
      ctx.fillStyle = pal.stripeSecondary;
      ctx.fillRect(-hw, hh * 0.26, hw * 0.4, hh * 0.07);
      ctx.fillRect(hw * 0.6, hh * 0.26, hw * 0.4, hh * 0.07);
      ctx.restore();
    }

    // Center spine shading
    ctx.fillStyle = pal.hullShade;
    ctx.beginPath();
    ctx.moveTo(0, -hh * 0.74);
    ctx.lineTo(hw * 0.14, hh * 0.58);
    ctx.lineTo(-hw * 0.14, hh * 0.58);
    ctx.closePath();
    ctx.fill();

    // Canopy / COFFIN optical cockpit slit
    ctx.fillStyle = jetId === 'adfx01' ? '#d64538' : pal.canopy;
    ctx.beginPath();
    if (jetId === 'b21') {
      ctx.moveTo(0, -hh * 0.56);
      ctx.lineTo(hw * 0.13, -hh * 0.34);
      ctx.lineTo(0, -hh * 0.24);
      ctx.lineTo(-hw * 0.13, -hh * 0.34);
    } else {
      ctx.ellipse(0, -hh * 0.36, hw * 0.09, hh * 0.22, 0, 0, Math.PI * 2);
    }
    ctx.closePath();
    ctx.fill();

    ctx.restore();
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

    const shadow = this.enemyShadows[spriteKey];
    if (shadow) {
      const isLarge = LARGE_ENEMY_KEYS.has(spriteKey) || Math.max(drawW, drawH) > 130;
      const offX = isLarge ? 38 : 24;
      const offY = isLarge ? 46 : 32;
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

  /**
   * Procedural compact unmanned delta swarm micro-drone (angle = 0 faces +Y downward).
   */
  public drawDroneSwarmUnit(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    flash: number,
  ): void {
    // Soft altitude drop shadow
    ctx.save();
    ctx.translate(x + 14, y + 18);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(3, 8, 15, 0.24)';
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(13, -7);
    ctx.lineTo(0, -4);
    ctx.lineTo(-13, -7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Micro exhaust glow at rear (-Y)
    ctx.fillStyle = 'rgba(240, 140, 56, 0.72)';
    ctx.beginPath();
    ctx.moveTo(-2.5, -5);
    ctx.lineTo(2.5, -5);
    ctx.lineTo(0, -13);
    ctx.closePath();
    ctx.fill();

    // Faceted swept delta drone body (nose at +Y)
    ctx.fillStyle = flash > 0 ? '#a85a48' : '#323c48';
    ctx.strokeStyle = flash > 0 ? '#ffd8b0' : '#8ea0b2';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 13);
    ctx.lineTo(14, -6);
    ctx.lineTo(8, -9);
    ctx.lineTo(0, -4);
    ctx.lineTo(-8, -9);
    ctx.lineTo(-14, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner fuselage spine
    ctx.fillStyle = '#1d242d';
    ctx.beginPath();
    ctx.moveTo(0, 9);
    ctx.lineTo(4.2, -4);
    ctx.lineTo(-4.2, -4);
    ctx.closePath();
    ctx.fill();

    // Forward target-acquisition optic dot
    ctx.fillStyle = '#e05242';
    ctx.beginPath();
    ctx.arc(0, 4.5, 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Procedural hexagonal Aegis shield-emitter drone (angle = 0 faces +Y downward).
   */
  public drawAegisDrone(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    flash: number,
    phase: number,
  ): void {
    const pulse = 0.65 + 0.35 * Math.sin(phase * 4.5);

    // Altitude shadow
    ctx.save();
    ctx.translate(x + 18, y + 22);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(3, 8, 15, 0.24)';
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Forward-facing directional Aegis barrier arc (+Y)
    ctx.save();
    ctx.strokeStyle = `rgba(94, 224, 155, ${(0.42 + pulse * 0.34).toFixed(3)})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 2, 23, Math.PI * 0.14, Math.PI * 0.86);
    ctx.stroke();

    ctx.strokeStyle = `rgba(240, 164, 60, ${(0.22 + pulse * 0.2).toFixed(3)})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 2, 27, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
    ctx.restore();

    // 3 rotating emitter vanes driven by phase
    ctx.save();
    ctx.rotate(phase * 1.4);
    ctx.fillStyle = '#475566';
    ctx.strokeStyle = '#9db0c2';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(11, -3);
      ctx.lineTo(20, -1.8);
      ctx.lineTo(20, 1.8);
      ctx.lineTo(11, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Hexagonal armored core
    ctx.fillStyle = flash > 0 ? '#9c5a44' : '#2a3440';
    ctx.strokeStyle = flash > 0 ? '#ffe0b8' : '#7b8fa3';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      const px = Math.cos(a) * 14;
      const py = Math.sin(a) * 14;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner emitter core & status LED
    ctx.fillStyle = '#182028';
    ctx.beginPath();
    ctx.arc(0, 0, 7.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(94, 224, 155, ${(0.65 + pulse * 0.35).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Procedural long-range tactical stealth cruise missile (angle = 0 faces +Y downward).
   */
  public drawCruiseMissile(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    phase: number,
  ): void {
    const flicker = 0.84 + 0.22 * Math.sin(phase * 38);

    // Subtle ground shadow
    ctx.save();
    ctx.translate(x + 14, y + 18);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(3, 8, 15, 0.22)';
    ctx.fillRect(-3.5, -18, 7, 36);
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Ramjet exhaust plume at rear (-Y)
    const plumeLen = 19 * flicker;
    const plumeGrad = ctx.createLinearGradient(0, -18, 0, -18 - plumeLen);
    plumeGrad.addColorStop(0, 'rgba(255, 236, 194, 0.96)');
    plumeGrad.addColorStop(0.35, 'rgba(240, 148, 46, 0.82)');
    plumeGrad.addColorStop(1, 'rgba(196, 58, 24, 0)');
    ctx.fillStyle = plumeGrad;
    ctx.beginPath();
    ctx.moveTo(-3.4, -18);
    ctx.lineTo(3.4, -18);
    ctx.lineTo(0, -18 - plumeLen);
    ctx.closePath();
    ctx.fill();

    // Swept mid-body cruise wings
    ctx.fillStyle = '#3c4652';
    ctx.strokeStyle = '#8b9cad';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-4, 3);
    ctx.lineTo(-16, -6);
    ctx.lineTo(-15, -10);
    ctx.lineTo(-4, -5);
    ctx.lineTo(4, -5);
    ctx.lineTo(15, -10);
    ctx.lineTo(16, -6);
    ctx.lineTo(4, 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rear cruciform stabilizer fins
    ctx.fillStyle = '#2d3540';
    ctx.beginPath();
    ctx.moveTo(-3.2, -12);
    ctx.lineTo(-9, -18);
    ctx.lineTo(-3.2, -18);
    ctx.moveTo(3.2, -12);
    ctx.lineTo(9, -18);
    ctx.lineTo(3.2, -18);
    ctx.closePath();
    ctx.fill();

    // Sleek faceted stealth missile fuselage (pointing +Y downward)
    ctx.fillStyle = '#53606e';
    ctx.strokeStyle = '#b4c2cf';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.lineTo(4.2, 12);
    ctx.lineTo(4.2, -18);
    ctx.lineTo(-4.2, -18);
    ctx.lineTo(-4.2, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // High-explosive warhead warning band & seeker tip
    ctx.fillStyle = '#d64538';
    ctx.fillRect(-3.8, 7, 7.6, 3.6);
    ctx.fillStyle = '#f0a43c';
    ctx.fillRect(-3.8, 11, 7.6, 1.8);

    // Pulsing infrared terminal seeker glint
    const glint = 0.55 + 0.45 * Math.sin(phase * 14);
    ctx.fillStyle = `rgba(255, 112, 76, ${glint.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 19.5, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Detailed distinct procedural fallback silhouettes for all 12 EnemySpriteKey types
   * (pointing +Y downward, matching enemy PNG sprite orientation).
   */
  private drawFallbackEnemy(
    ctx: CanvasRenderingContext2D,
    key: EnemySpriteKey,
    w: number,
    h: number,
  ): void {
    const hw = w * 0.5;
    const hh = h * 0.5;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1.2, Math.min(2.4, w * 0.015));

    switch (key) {
      case 'interceptor': {
        ctx.fillStyle = '#434f5e';
        ctx.strokeStyle = '#9fb0c0';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.94);
        ctx.lineTo(hw * 0.22, hh * 0.22);
        ctx.lineTo(hw * 0.92, -hh * 0.16);
        ctx.lineTo(hw * 0.84, -hh * 0.38);
        ctx.lineTo(hw * 0.26, -hh * 0.32);
        ctx.lineTo(hw * 0.44, -hh * 0.8);
        ctx.lineTo(hw * 0.14, -hh * 0.88);
        ctx.lineTo(0, -hh * 0.72);
        ctx.lineTo(-hw * 0.14, -hh * 0.88);
        ctx.lineTo(-hw * 0.44, -hh * 0.8);
        ctx.lineTo(-hw * 0.26, -hh * 0.32);
        ctx.lineTo(-hw * 0.84, -hh * 0.38);
        ctx.lineTo(-hw * 0.92, -hh * 0.16);
        ctx.lineTo(-hw * 0.22, hh * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#c84236';
        ctx.fillRect(-hw * 0.62, -hh * 0.24, hw * 0.22, hh * 0.1);
        ctx.fillRect(hw * 0.4, -hh * 0.24, hw * 0.22, hh * 0.1);
        break;
      }

      case 'bomber': {
        ctx.fillStyle = '#3f4b46';
        ctx.strokeStyle = '#8fa098';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.92);
        ctx.lineTo(hw * 0.2, hh * 0.44);
        ctx.lineTo(hw * 0.96, hh * 0.04);
        ctx.lineTo(hw * 0.92, -hh * 0.22);
        ctx.lineTo(hw * 0.22, -hh * 0.2);
        ctx.lineTo(hw * 0.48, -hh * 0.74);
        ctx.lineTo(hw * 0.16, -hh * 0.86);
        ctx.lineTo(-hw * 0.16, -hh * 0.86);
        ctx.lineTo(-hw * 0.48, -hh * 0.74);
        ctx.lineTo(-hw * 0.22, -hh * 0.2);
        ctx.lineTo(-hw * 0.92, -hh * 0.22);
        ctx.lineTo(-hw * 0.96, hh * 0.04);
        ctx.lineTo(-hw * 0.2, hh * 0.44);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Twin heavy engine nacelles
        ctx.fillStyle = '#252d2b';
        ctx.fillRect(-hw * 0.52, -hh * 0.14, hw * 0.18, hh * 0.44);
        ctx.fillRect(hw * 0.34, -hh * 0.14, hw * 0.18, hh * 0.44);
        break;
      }

      case 'ace_fox': {
        ctx.fillStyle = '#6c2624';
        ctx.strokeStyle = '#e8a264';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.98);
        ctx.lineTo(hw * 0.18, hh * 0.34);
        ctx.lineTo(hw * 0.96, -hh * 0.22);
        ctx.lineTo(hw * 0.86, -hh * 0.44);
        ctx.lineTo(hw * 0.32, -hh * 0.34);
        ctx.lineTo(hw * 0.56, -hh * 0.78);
        ctx.lineTo(hw * 0.22, -hh * 0.9);
        ctx.lineTo(0, -hh * 0.76);
        ctx.lineTo(-hw * 0.22, -hh * 0.9);
        ctx.lineTo(-hw * 0.56, -hh * 0.78);
        ctx.lineTo(-hw * 0.32, -hh * 0.34);
        ctx.lineTo(-hw * 0.86, -hh * 0.44);
        ctx.lineTo(-hw * 0.96, -hh * 0.22);
        ctx.lineTo(-hw * 0.18, hh * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f0a43c';
        ctx.fillRect(-hw * 0.74, -hh * 0.32, hw * 0.24, hh * 0.09);
        ctx.fillRect(hw * 0.5, -hh * 0.32, hw * 0.24, hh * 0.09);
        break;
      }

      case 'dreadnought': {
        ctx.fillStyle = '#33404e';
        ctx.strokeStyle = '#8fa4b8';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.92);
        ctx.lineTo(hw * 0.34, hh * 0.7);
        ctx.lineTo(hw * 0.96, hh * 0.2);
        ctx.lineTo(hw * 0.94, -hh * 0.46);
        ctx.lineTo(hw * 0.56, -hh * 0.84);
        ctx.lineTo(-hw * 0.56, -hh * 0.84);
        ctx.lineTo(-hw * 0.94, -hh * 0.46);
        ctx.lineTo(-hw * 0.96, hh * 0.2);
        ctx.lineTo(-hw * 0.34, hh * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Twin flight decks & core bay
        ctx.fillStyle = '#202933';
        ctx.fillRect(-hw * 0.74, -hh * 0.58, hw * 0.28, hh * 1.0);
        ctx.fillRect(hw * 0.46, -hh * 0.58, hw * 0.28, hh * 1.0);
        ctx.fillStyle = '#d9534f';
        ctx.beginPath();
        ctx.arc(0, -hh * 0.06, Math.min(hw, hh) * 0.22, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'beluga_fortress': {
        ctx.fillStyle = '#7e8f9e';
        ctx.strokeStyle = '#d4e2ee';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.94);
        ctx.lineTo(hw * 0.46, hh * 0.76);
        ctx.lineTo(hw * 0.98, hh * 0.14);
        ctx.lineTo(hw * 0.88, -hh * 0.58);
        ctx.lineTo(hw * 0.4, -hh * 0.88);
        ctx.lineTo(-hw * 0.4, -hh * 0.88);
        ctx.lineTo(-hw * 0.88, -hh * 0.58);
        ctx.lineTo(-hw * 0.98, hh * 0.14);
        ctx.lineTo(-hw * 0.46, hh * 0.76);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Armored polar bulkhead ribs & reactor core
        ctx.fillStyle = '#4b5b6b';
        ctx.fillRect(-hw * 0.82, -hh * 0.22, hw * 1.64, hh * 0.36);
        ctx.fillStyle = '#f0a43c';
        ctx.beginPath();
        ctx.arc(0, -hh * 0.04, Math.min(hw, hh) * 0.2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'manticore_gunship': {
        ctx.fillStyle = '#5e4c3b';
        ctx.strokeStyle = '#c8a882';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.95);
        ctx.lineTo(hw * 0.26, hh * 0.56);
        ctx.lineTo(hw * 0.96, hh * 0.12);
        ctx.lineTo(hw * 0.96, -hh * 0.24);
        ctx.lineTo(hw * 0.48, -hh * 0.3);
        ctx.lineTo(hw * 0.52, -hh * 0.88);
        ctx.lineTo(hw * 0.22, -hh * 0.88);
        ctx.lineTo(hw * 0.18, -hh * 0.42);
        ctx.lineTo(-hw * 0.18, -hh * 0.42);
        ctx.lineTo(-hw * 0.22, -hh * 0.88);
        ctx.lineTo(-hw * 0.52, -hh * 0.88);
        ctx.lineTo(-hw * 0.48, -hh * 0.3);
        ctx.lineTo(-hw * 0.96, -hh * 0.24);
        ctx.lineTo(-hw * 0.96, hh * 0.12);
        ctx.lineTo(-hw * 0.26, hh * 0.56);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Ducted heavy fan nacelles
        ctx.fillStyle = '#2d241c';
        ctx.beginPath();
        ctx.arc(-hw * 0.72, -hh * 0.04, Math.min(hw, hh) * 0.2, 0, Math.PI * 2);
        ctx.arc(hw * 0.72, -hh * 0.04, Math.min(hw, hh) * 0.2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'night_owl': {
        ctx.fillStyle = '#222832';
        ctx.strokeStyle = '#7c8ea0';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.92);
        ctx.lineTo(hw * 0.98, -hh * 0.18);
        ctx.lineTo(hw * 0.66, -hh * 0.54);
        ctx.lineTo(hw * 0.34, -hh * 0.28);
        ctx.lineTo(0, -hh * 0.76);
        ctx.lineTo(-hw * 0.34, -hh * 0.28);
        ctx.lineTo(-hw * 0.66, -hh * 0.54);
        ctx.lineTo(-hw * 0.98, -hh * 0.18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Amber stealth optical slit
        ctx.fillStyle = '#f0a43c';
        ctx.fillRect(-hw * 0.18, hh * 0.32, hw * 0.36, hh * 0.08);
        break;
      }

      case 'sovereign_orbital': {
        ctx.fillStyle = '#263244';
        ctx.strokeStyle = '#9bb2ca';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.96);
        ctx.lineTo(hw * 0.3, hh * 0.66);
        ctx.lineTo(hw * 0.98, hh * 0.24);
        ctx.lineTo(hw * 0.92, -hh * 0.36);
        ctx.lineTo(hw * 0.62, -hh * 0.86);
        ctx.lineTo(hw * 0.24, -hh * 0.68);
        ctx.lineTo(0, -hh * 0.92);
        ctx.lineTo(-hw * 0.24, -hh * 0.68);
        ctx.lineTo(-hw * 0.62, -hh * 0.86);
        ctx.lineTo(-hw * 0.92, -hh * 0.36);
        ctx.lineTo(-hw * 0.98, hh * 0.24);
        ctx.lineTo(-hw * 0.3, hh * 0.66);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Split particle wing channels & central core ring
        ctx.strokeStyle = '#f0a43c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -hh * 0.04, Math.min(hw, hh) * 0.26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#5ee09b';
        ctx.beginPath();
        ctx.arc(0, -hh * 0.04, Math.min(hw, hh) * 0.12, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'ew_jammer': {
        ctx.fillStyle = '#3b4856';
        ctx.strokeStyle = '#9cb0c4';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.88);
        ctx.lineTo(hw * 0.2, hh * 0.34);
        ctx.lineTo(hw * 0.94, hh * 0.02);
        ctx.lineTo(hw * 0.94, -hh * 0.2);
        ctx.lineTo(hw * 0.22, -hh * 0.2);
        ctx.lineTo(hw * 0.36, -hh * 0.8);
        ctx.lineTo(-hw * 0.36, -hh * 0.8);
        ctx.lineTo(-hw * 0.22, -hh * 0.2);
        ctx.lineTo(-hw * 0.94, -hh * 0.2);
        ctx.lineTo(-hw * 0.94, hh * 0.02);
        ctx.lineTo(-hw * 0.2, hh * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Prominent dorsal AWACS/EW rotodome
        ctx.fillStyle = '#242e38';
        ctx.strokeStyle = '#f0a43c';
        ctx.beginPath();
        ctx.arc(0, -hh * 0.08, Math.min(hw, hh) * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f0a43c';
        ctx.fillRect(-hw * 0.26, -hh * 0.11, hw * 0.52, hh * 0.06);
        break;
      }

      case 'gunship': {
        ctx.fillStyle = '#484d44';
        ctx.strokeStyle = '#9fa898';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.92);
        ctx.lineTo(hw * 0.28, hh * 0.54);
        ctx.lineTo(hw * 0.94, hh * 0.1);
        ctx.lineTo(hw * 0.9, -hh * 0.24);
        ctx.lineTo(hw * 0.32, -hh * 0.28);
        ctx.lineTo(hw * 0.42, -hh * 0.82);
        ctx.lineTo(-hw * 0.42, -hh * 0.82);
        ctx.lineTo(-hw * 0.32, -hh * 0.28);
        ctx.lineTo(-hw * 0.9, -hh * 0.24);
        ctx.lineTo(-hw * 0.94, hh * 0.1);
        ctx.lineTo(-hw * 0.28, hh * 0.54);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Chin cannons & armored pods
        ctx.fillStyle = '#262924';
        ctx.fillRect(-hw * 0.54, -hh * 0.18, hw * 0.2, hh * 0.46);
        ctx.fillRect(hw * 0.34, -hh * 0.18, hw * 0.2, hh * 0.46);
        break;
      }

      case 'stealth_striker': {
        ctx.fillStyle = '#2b323d';
        ctx.strokeStyle = '#7d8fa2';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.96);
        ctx.lineTo(hw * 0.96, -hh * 0.08);
        ctx.lineTo(hw * 0.72, -hh * 0.46);
        ctx.lineTo(hw * 0.34, -hh * 0.3);
        ctx.lineTo(hw * 0.22, -hh * 0.84);
        ctx.lineTo(0, -hh * 0.62);
        ctx.lineTo(-hw * 0.22, -hh * 0.84);
        ctx.lineTo(-hw * 0.34, -hh * 0.3);
        ctx.lineTo(-hw * 0.72, -hh * 0.46);
        ctx.lineTo(-hw * 0.96, -hh * 0.08);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#d9534f';
        ctx.fillRect(-hw * 0.12, hh * 0.32, hw * 0.24, hh * 0.08);
        break;
      }

      case 'supply_transport': {
        ctx.fillStyle = '#4f5d48';
        ctx.strokeStyle = '#d9b566';
        ctx.beginPath();
        ctx.moveTo(0, hh * 0.92);
        ctx.lineTo(hw * 0.24, hh * 0.64);
        ctx.lineTo(hw * 0.24, hh * 0.16);
        ctx.lineTo(hw * 0.96, hh * 0.08);
        ctx.lineTo(hw * 0.96, -hh * 0.16);
        ctx.lineTo(hw * 0.24, -hh * 0.18);
        ctx.lineTo(hw * 0.22, -hh * 0.62);
        ctx.lineTo(hw * 0.56, -hh * 0.82);
        ctx.lineTo(-hw * 0.56, -hh * 0.82);
        ctx.lineTo(-hw * 0.22, -hh * 0.62);
        ctx.lineTo(-hw * 0.24, -hh * 0.18);
        ctx.lineTo(-hw * 0.96, -hh * 0.16);
        ctx.lineTo(-hw * 0.96, hh * 0.08);
        ctx.lineTo(-hw * 0.24, hh * 0.16);
        ctx.lineTo(-hw * 0.24, hh * 0.64);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // High-visibility tactical supply chevron band
        ctx.fillStyle = '#f0a43c';
        ctx.fillRect(-hw * 0.16, -hh * 0.12, hw * 0.32, hh * 0.34);
        ctx.fillStyle = '#5ee09b';
        ctx.fillRect(-hw * 0.06, -hh * 0.04, hw * 0.12, hh * 0.18);
        break;
      }
    }

    ctx.restore();
  }

  public drawTheaterBackground(
    ctx: CanvasRenderingContext2D,
    theaterId: TheaterId,
    width: number,
    height: number,
    scrollY: number,
    timeSec = 0,
  ): void {
    const theater = getTheaterById(theaterId);
    const seamless = this.seamlessTheaters[theaterId];

    if (seamless && seamless.width > 0 && seamless.height > 0) {
      const scale = width / seamless.width;
      const tileH = Math.max(Math.round(seamless.height * scale), 300);
      const offset = ((scrollY % tileH) + tileH) % tileH;

      for (let i = -1; i <= Math.ceil(height / tileH) + 1; i++) {
        const y = offset + i * tileH;
        if (y > height + 4 || y + tileH < -4) continue;
        ctx.drawImage(seamless, 0, y, width, tileH + 1);
      }
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, theater.palette.baseTop);
      grad.addColorStop(1, theater.palette.baseBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Subtle theater-appropriate atmospheric grade
    this.drawTheaterAtmosphereGrade(ctx, theaterId, width, height, timeSec);

    // Clean matte steel military coordinate grid (restrained, zero neon cyan)
    ctx.save();
    const gridStep = 72;
    const gOff = ((scrollY % gridStep) + gridStep) % gridStep;
    const majorOff = ((scrollY % (gridStep * 2)) + gridStep * 2) % (gridStep * 2);

    ctx.strokeStyle = 'rgba(166, 182, 198, 0.045)';
    ctx.lineWidth = 1;
    for (let gx = gridStep; gx < width; gx += gridStep) {
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, 0);
      ctx.lineTo(gx + 0.5, height);
      ctx.stroke();
    }
    for (let gy = gOff; gy < height; gy += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, gy + 0.5);
      ctx.lineTo(width, gy + 0.5);
      ctx.stroke();
    }

    // Subtle registration crosshairs at major intersections
    ctx.strokeStyle = 'rgba(182, 198, 214, 0.11)';
    const arm = 4;
    for (let gx = gridStep * 2; gx < width; gx += gridStep * 2) {
      for (let gy = majorOff; gy < height; gy += gridStep * 2) {
        ctx.beginPath();
        ctx.moveTo(gx - arm, gy + 0.5);
        ctx.lineTo(gx + arm, gy + 0.5);
        ctx.moveTo(gx + 0.5, gy - arm);
        ctx.lineTo(gx + 0.5, gy + arm);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawTheaterAtmosphereGrade(
    ctx: CanvasRenderingContext2D,
    theaterId: TheaterId,
    width: number,
    height: number,
    timeSec: number,
  ): void {
    ctx.save();

    // Theater-tuned atmospheric wash
    switch (theaterId) {
      case 'ocean': {
        const tint = ctx.createLinearGradient(0, 0, 0, height);
        tint.addColorStop(0, 'rgba(8, 22, 34, 0.2)');
        tint.addColorStop(1, 'rgba(10, 26, 38, 0.12)');
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'canyon': {
        const tint = ctx.createLinearGradient(0, 0, 0, height);
        tint.addColorStop(0, 'rgba(42, 20, 12, 0.24)');
        tint.addColorStop(1, 'rgba(72, 34, 18, 0.12)');
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'arctic': {
        const tint = ctx.createLinearGradient(0, 0, 0, height);
        tint.addColorStop(0, 'rgba(18, 30, 44, 0.18)');
        tint.addColorStop(1, 'rgba(190, 212, 232, 0.07)');
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'desert': {
        const shimmer = 0.04 + 0.015 * Math.sin(timeSec * 0.9);
        const tint = ctx.createLinearGradient(0, 0, 0, height);
        tint.addColorStop(0, `rgba(68, 48, 26, ${(0.18 + shimmer).toFixed(3)})`);
        tint.addColorStop(1, 'rgba(138, 96, 48, 0.12)');
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'nightcity': {
        const tint = ctx.createLinearGradient(0, 0, 0, height);
        tint.addColorStop(0, 'rgba(7, 11, 18, 0.34)');
        tint.addColorStop(0.75, 'rgba(12, 16, 24, 0.22)');
        tint.addColorStop(1, 'rgba(46, 30, 16, 0.18)');
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'stratosphere': {
        const tint = ctx.createLinearGradient(0, 0, 0, height);
        tint.addColorStop(0, 'rgba(5, 9, 18, 0.34)');
        tint.addColorStop(1, 'rgba(14, 26, 46, 0.16)');
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, width, height);

        // Subtle high-altitude stars (gentle twinkle with timeSec)
        for (let i = 0; i < 24; i++) {
          const sx = ((i * 197 + 53) % 997) / 997 * width;
          const sy = ((i * 313 + 71) % 641) / 641 * (height * 0.52);
          const alpha = 0.16 + 0.2 * (0.5 + 0.5 * Math.sin(timeSec * (1.2 + (i % 5) * 0.35) + i * 2.1));
          ctx.fillStyle = `rgba(220, 232, 246, ${alpha.toFixed(3)})`;
          ctx.fillRect(sx, sy, 1.5, 1.5);
        }
        break;
      }
    }

    // Subtle matte edge vignette for high-altitude depth & bullet legibility
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      width * 0.24,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    );
    vig.addColorStop(0, 'rgba(6, 11, 17, 0.08)');
    vig.addColorStop(1, 'rgba(5, 9, 14, 0.44)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    ctx.restore();
  }
}

export const assetManager = new AssetManager();
