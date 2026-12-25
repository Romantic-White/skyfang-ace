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

  private bakedJets: Partial<Record<JetId, HTMLCanvasElement>> = {};
  private previewCache: Partial<Record<JetId, string>> = {};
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
      this.ensureBakedJet(id);
      this.tryLoadImage(`./assets/jets/${id}.png`, (img) => {
        this.assets.jets[id] = img;
        delete this.previewCache[id];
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
      // Seamless fallback to baked/procedural assets
    };
    img.src = src;
  }

  public getJetPreviewDataUrl(jetId: JetId): string {
    const override = this.assets.jets[jetId];
    if (override) return override.src;
    if (!this.previewCache[jetId]) {
      const canvas = this.ensureBakedJet(jetId);
      this.previewCache[jetId] = canvas.toDataURL('image/png');
    }
    return this.previewCache[jetId]!;
  }

  private ensureBakedJet(jetId: JetId): HTMLCanvasElement {
    const existing = this.bakedJets[jetId];
    if (existing) return existing;

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    this.bakeHighResJet(ctx, jetId, size);
    this.bakedJets[jetId] = canvas;
    return canvas;
  }

  private bakeHighResJet(ctx: CanvasRenderingContext2D, jetId: JetId, size: number): void {
    const cx = size / 2;
    const cy = size / 2;
    const s = size * 0.44;

    ctx.save();
    ctx.translate(cx, cy);

    // Subtle soft airframe drop ambient shadow for metallic depth
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;

    const buildHullPath = () => {
      ctx.beginPath();
      if (jetId === 'j20') {
        // J-20B Canard-Delta Stealth Fighter
        ctx.moveTo(0, -s * 1.02);
        ctx.lineTo(s * 0.13, -s * 0.62);
        ctx.lineTo(s * 0.19, -s * 0.42);
        ctx.lineTo(s * 0.48, -s * 0.24); // forward canard
        ctx.lineTo(s * 0.45, -s * 0.11);
        ctx.lineTo(s * 0.22, -s * 0.14);
        ctx.lineTo(s * 0.25, 0.0);
        ctx.lineTo(s * 0.86, s * 0.34); // stealth delta wing
        ctx.lineTo(s * 0.84, s * 0.54);
        ctx.lineTo(s * 0.32, s * 0.48);
        ctx.lineTo(s * 0.4, s * 0.82); // canted tail boom
        ctx.lineTo(s * 0.22, s * 0.88);
        ctx.lineTo(s * 0.15, s * 0.74);
        ctx.lineTo(s * 0.07, s * 0.78);
        ctx.lineTo(0, s * 0.68);
        ctx.lineTo(-s * 0.07, s * 0.78);
        ctx.lineTo(-s * 0.15, s * 0.74);
        ctx.lineTo(-s * 0.22, s * 0.88);
        ctx.lineTo(-s * 0.4, s * 0.82);
        ctx.lineTo(-s * 0.32, s * 0.48);
        ctx.lineTo(-s * 0.84, s * 0.54);
        ctx.lineTo(-s * 0.86, s * 0.34);
        ctx.lineTo(-s * 0.25, 0.0);
        ctx.lineTo(-s * 0.22, -s * 0.14);
        ctx.lineTo(-s * 0.45, -s * 0.11);
        ctx.lineTo(-s * 0.48, -s * 0.24);
        ctx.lineTo(-s * 0.19, -s * 0.42);
        ctx.lineTo(-s * 0.13, -s * 0.62);
      } else if (jetId === 'su35') {
        // Su-35S Twin-Tail Flanker Air-Superiority Fighter
        ctx.moveTo(0, -s * 1.02);
        ctx.lineTo(s * 0.11, -s * 0.58);
        ctx.lineTo(s * 0.26, -s * 0.26); // broad LERX
        ctx.lineTo(s * 0.92, s * 0.22); // swept main wing
        ctx.lineTo(s * 0.9, s * 0.42);
        ctx.lineTo(s * 0.36, s * 0.34);
        ctx.lineTo(s * 0.58, s * 0.72); // wide tailplanes
        ctx.lineTo(s * 0.46, s * 0.84);
        ctx.lineTo(s * 0.22, s * 0.72);
        ctx.lineTo(s * 0.18, s * 0.88); // twin engines
        ctx.lineTo(s * 0.07, s * 0.86);
        ctx.lineTo(0, s * 0.96); // Flanker tail sting
        ctx.lineTo(-s * 0.07, s * 0.86);
        ctx.lineTo(-s * 0.18, s * 0.88);
        ctx.lineTo(-s * 0.22, s * 0.72);
        ctx.lineTo(-s * 0.46, s * 0.84);
        ctx.lineTo(-s * 0.58, s * 0.72);
        ctx.lineTo(-s * 0.36, s * 0.34);
        ctx.lineTo(-s * 0.9, s * 0.42);
        ctx.lineTo(-s * 0.92, s * 0.22);
        ctx.lineTo(-s * 0.26, -s * 0.26);
        ctx.lineTo(-s * 0.11, -s * 0.58);
      } else if (jetId === 'f22') {
        // F-22A Diamond Clipped-Delta Stealth Interceptor
        ctx.moveTo(0, -s * 1.0);
        ctx.lineTo(s * 0.16, -s * 0.52);
        ctx.lineTo(s * 0.28, -s * 0.24);
        ctx.lineTo(s * 0.88, s * 0.16);
        ctx.lineTo(s * 0.84, s * 0.42);
        ctx.lineTo(s * 0.34, s * 0.34);
        ctx.lineTo(s * 0.52, s * 0.68);
        ctx.lineTo(s * 0.42, s * 0.84);
        ctx.lineTo(s * 0.18, s * 0.78);
        ctx.lineTo(s * 0.12, s * 0.86);
        ctx.lineTo(0, s * 0.74);
        ctx.lineTo(-s * 0.12, s * 0.86);
        ctx.lineTo(-s * 0.18, s * 0.78);
        ctx.lineTo(-s * 0.42, s * 0.84);
        ctx.lineTo(-s * 0.52, s * 0.68);
        ctx.lineTo(-s * 0.34, s * 0.34);
        ctx.lineTo(-s * 0.84, s * 0.42);
        ctx.lineTo(-s * 0.88, s * 0.16);
        ctx.lineTo(-s * 0.28, -s * 0.24);
        ctx.lineTo(-s * 0.16, -s * 0.52);
      } else {
        // B-21X Stealth Flying Wing Heavy Striker
        ctx.moveTo(0, -s * 0.78);
        ctx.lineTo(s * 0.36, -s * 0.46);
        ctx.lineTo(s * 1.02, s * 0.18);
        ctx.lineTo(s * 0.92, s * 0.42);
        ctx.lineTo(s * 0.56, s * 0.22);
        ctx.lineTo(s * 0.32, s * 0.44);
        ctx.lineTo(0, s * 0.24);
        ctx.lineTo(-s * 0.32, s * 0.44);
        ctx.lineTo(-s * 0.56, s * 0.22);
        ctx.lineTo(-s * 0.92, s * 0.42);
        ctx.lineTo(-s * 1.02, s * 0.18);
        ctx.lineTo(-s * 0.36, -s * 0.46);
      }
      ctx.closePath();
    };

    // Base metallic fuselage gradient
    const palettes: Record<JetId, [string, string, string, string, string]> = {
      j20: ['#7f93a6', '#4a5a6a', '#24303c', '#364656', '#38e8ff'],
      su35: ['#8ea8be', '#526f89', '#27394c', '#3d5870', '#ff9d3b'],
      f22: ['#9aaab8', '#5e6f7e', '#2d3742', '#475563', '#6be5ff'],
      b21: ['#626b7a', '#383f4d', '#191e28', '#2a303c', '#c299ff'],
    };
    const [hi, mid, dark, camo, accent] = palettes[jetId];

    const grad = ctx.createLinearGradient(-s, -s * 0.8, s, s * 0.8);
    grad.addColorStop(0, hi);
    grad.addColorStop(0.45, mid);
    grad.addColorStop(1, dark);

    buildHullPath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Clip everything inside airframe for splinter camo, metallic panel lines & rivets
    ctx.save();
    ctx.shadowColor = 'transparent';
    buildHullPath();
    ctx.clip();

    // Tactical digital/splinter camo polygons
    ctx.fillStyle = camo;
    ctx.globalAlpha = 0.62;
    const splinterPolys: Array<Array<[number, number]>> = [
      [[-0.85, 0.08], [-0.22, -0.18], [-0.08, 0.22], [-0.62, 0.48]],
      [[0.12, -0.28], [0.78, 0.06], [0.56, 0.38], [0.06, 0.16]],
      [[-0.36, 0.38], [0.24, 0.32], [0.38, 0.82], [-0.24, 0.72]],
    ];
    for (const poly of splinterPolys) {
      ctx.beginPath();
      poly.forEach(([px, py], i) => {
        if (i === 0) ctx.moveTo(px * s, py * s);
        else ctx.lineTo(px * s, py * s);
      });
      ctx.closePath();
      ctx.fill();
    }

    // Center metallic fuselage ridge highlight
    ctx.globalAlpha = 1;
    const spineGrad = ctx.createLinearGradient(-s * 0.18, 0, s * 0.18, 0);
    spineGrad.addColorStop(0, 'rgba(255,255,255,0)');
    spineGrad.addColorStop(0.42, 'rgba(225,245,255,0.22)');
    spineGrad.addColorStop(0.55, 'rgba(255,255,255,0.06)');
    spineGrad.addColorStop(1, 'rgba(0,0,0,0.24)');
    ctx.fillStyle = spineGrad;
    ctx.fillRect(-s * 0.22, -s, s * 0.44, s * 2);

    // Panel seam lines & control surface flaps
    ctx.strokeStyle = 'rgba(12, 20, 28, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.92);
    ctx.lineTo(0, s * 0.74);
    // Wing root & flap seams
    ctx.moveTo(-s * 0.22, -s * 0.2);
    ctx.lineTo(-s * 0.22, s * 0.62);
    ctx.moveTo(s * 0.22, -s * 0.2);
    ctx.lineTo(s * 0.22, s * 0.62);
    ctx.moveTo(-s * 0.82, s * 0.36);
    ctx.lineTo(-s * 0.24, s * 0.26);
    ctx.moveTo(s * 0.82, s * 0.36);
    ctx.lineTo(s * 0.24, s * 0.26);
    ctx.stroke();

    // Subtle specular panel edge highlights
    ctx.strokeStyle = 'rgba(218, 242, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-s * 0.78, s * 0.34);
    ctx.lineTo(-s * 0.24, s * 0.24);
    ctx.moveTo(s * 0.78, s * 0.34);
    ctx.lineTo(s * 0.24, s * 0.24);
    ctx.stroke();

    // Subtle rivet dots along dorsal spine and wing roots
    ctx.fillStyle = 'rgba(215, 238, 255, 0.32)';
    for (let ry = -0.35; ry <= 0.55; ry += 0.14) {
      ctx.fillRect(-s * 0.14, ry * s, 2, 2);
      ctx.fillRect(s * 0.14, ry * s, 2, 2);
    }

    // Twin DSI stealth engine intakes
    ctx.fillStyle = 'rgba(12, 18, 26, 0.78)';
    if (jetId !== 'b21') {
      ctx.fillRect(-s * 0.24, -s * 0.22, s * 0.08, s * 0.28);
      ctx.fillRect(s * 0.16, -s * 0.22, s * 0.08, s * 0.28);
    } else {
      ctx.fillRect(-s * 0.32, -s * 0.26, s * 0.14, s * 0.12);
      ctx.fillRect(s * 0.18, -s * 0.26, s * 0.14, s * 0.12);
    }

    // Tactical wing stripe accent
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-s * 0.62, s * 0.26);
    ctx.lineTo(-s * 0.44, s * 0.2);
    ctx.moveTo(s * 0.62, s * 0.26);
    ctx.lineTo(s * 0.44, s * 0.2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.restore();

    // Crisp metallic fuselage bevel outline
    ctx.shadowColor = 'transparent';
    buildHullPath();
    ctx.strokeStyle = 'rgba(198, 236, 255, 0.62)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Titanium twin engine exhaust nozzles (heat-tinted)
    const nozzleXs = jetId === 'b21' ? [-s * 0.2, s * 0.2] : [-s * 0.12, s * 0.12];
    const nozzleY = jetId === 'b21' ? s * 0.26 : s * 0.74;
    for (const nx of nozzleXs) {
      const ng = ctx.createLinearGradient(nx, nozzleY - 8, nx, nozzleY + 14);
      ng.addColorStop(0, '#444b57');
      ng.addColorStop(0.55, '#68594c');
      ng.addColorStop(1, '#262930');
      ctx.fillStyle = ng;
      ctx.strokeStyle = 'rgba(255, 198, 128, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(nx - 7, nozzleY - 6, 14, 18, 3);
      ctx.fill();
      ctx.stroke();
    }

    // Vertical tail fins (shadow + angled metallic ridges)
    if (jetId !== 'b21') {
      ctx.fillStyle = '#2b3642';
      ctx.strokeStyle = 'rgba(195, 232, 255, 0.48)';
      ctx.lineWidth = 1.4;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * s * 0.16, s * 0.24);
        ctx.lineTo(side * s * 0.28, s * 0.74);
        ctx.lineTo(side * s * 0.2, s * 0.78);
        ctx.lineTo(side * s * 0.12, s * 0.36);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Multi-layer reflective stealth cockpit canopy
    const cyCanopy = jetId === 'b21' ? -s * 0.36 : -s * 0.42;
    const rxCanopy = jetId === 'b21' ? s * 0.16 : s * 0.095;
    const ryCanopy = jetId === 'b21' ? s * 0.15 : s * 0.23;

    ctx.fillStyle = '#0d1824';
    ctx.beginPath();
    ctx.ellipse(0, cyCanopy, rxCanopy + 2.5, ryCanopy + 2.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const canopyGrad = ctx.createLinearGradient(0, cyCanopy - ryCanopy, 0, cyCanopy + ryCanopy);
    canopyGrad.addColorStop(0, '#fff2bc');
    canopyGrad.addColorStop(0.32, '#f5b953');
    canopyGrad.addColorStop(0.68, '#2b8bb8');
    canopyGrad.addColorStop(1, '#0d2236');
    ctx.fillStyle = canopyGrad;
    ctx.beginPath();
    ctx.ellipse(0, cyCanopy, rxCanopy, ryCanopy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Canopy specular glass reflection streak
    ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.beginPath();
    ctx.ellipse(-rxCanopy * 0.28, cyCanopy - ryCanopy * 0.26, rxCanopy * 0.22, ryCanopy * 0.38, -0.18, 0, Math.PI * 2);
    ctx.fill();

    // Wingtip aviation navigation lights: Port = Red, Starboard = Green
    const tipX = jetId === 'b21' ? s * 0.94 : s * 0.83;
    const tipY = jetId === 'b21' ? s * 0.22 : s * 0.36;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const redGlow = ctx.createRadialGradient(-tipX, tipY, 0, -tipX, tipY, 10);
    redGlow.addColorStop(0, 'rgba(255, 72, 72, 1)');
    redGlow.addColorStop(1, 'rgba(255, 40, 40, 0)');
    ctx.fillStyle = redGlow;
    ctx.beginPath();
    ctx.arc(-tipX, tipY, 10, 0, Math.PI * 2);
    ctx.fill();

    const greenGlow = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 10);
    greenGlow.addColorStop(0, 'rgba(72, 255, 148, 1)');
    greenGlow.addColorStop(1, 'rgba(40, 255, 120, 0)');
    ctx.fillStyle = greenGlow;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  public drawJet(
    ctx: CanvasRenderingContext2D,
    jetId: JetId,
    x: number,
    y: number,
    size: number,
    bankAngle: number,
    rollSpin: number,
    afterburner: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);

    const spinScale = rollSpin > 0 ? Math.cos(rollSpin * Math.PI * 2) : 1;
    const bankScale = 1 - Math.abs(bankAngle) * 0.25;
    ctx.rotate(bankAngle * 0.15);
    ctx.scale(Math.max(0.24, Math.abs(spinScale) * bankScale) * (spinScale < 0 ? -1 : 1), 1);

    // Dynamic dual afterburner flames
    this.drawAfterburners(ctx, jetId, size, afterburner);

    const source: CanvasImageSource = this.assets.jets[jetId] ?? this.ensureBakedJet(jetId);
    ctx.drawImage(source, -size / 2, -size / 2, size, size);

    // Dynamic banking wing highlight sheen
    if (Math.abs(bankAngle) > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createLinearGradient(-size * 0.45, 0, size * 0.45, 0);
      if (bankAngle > 0) {
        grad.addColorStop(0, 'rgba(130, 238, 255, 0.24)');
        grad.addColorStop(0.55, 'rgba(130, 238, 255, 0)');
      } else {
        grad.addColorStop(0.45, 'rgba(130, 238, 255, 0)');
        grad.addColorStop(1, 'rgba(130, 238, 255, 0.24)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 0.44, size * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawAfterburners(
    ctx: CanvasRenderingContext2D,
    jetId: JetId,
    size: number,
    intensity: number,
  ): void {
    const flameLen = size * (0.28 + intensity * 0.2);
    const nozzleY = jetId === 'b21' ? size * 0.18 : size * 0.36;
    const offsets = jetId === 'b21' ? [-size * 0.1, size * 0.1] : [-size * 0.065, size * 0.065];

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const ox of offsets) {
      const outer = ctx.createLinearGradient(ox, nozzleY, ox, nozzleY + flameLen);
      outer.addColorStop(0, 'rgba(255, 248, 224, 0.96)');
      outer.addColorStop(0.28, 'rgba(72, 218, 255, 0.88)');
      outer.addColorStop(0.7, 'rgba(255, 132, 34, 0.56)');
      outer.addColorStop(1, 'rgba(255, 84, 18, 0)');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.moveTo(ox - size * 0.038, nozzleY);
      ctx.lineTo(ox + size * 0.038, nozzleY);
      ctx.lineTo(ox, nozzleY + flameLen);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  public drawEnemy(
    ctx: CanvasRenderingContext2D,
    spriteKey: EnemySpriteKey,
    x: number,
    y: number,
    width: number,
    height: number,
    angle: number,
    flash: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    const img = this.assets.enemies[spriteKey];
    if (img) {
      // Preserve natural aspect ratio inside target bounds
      const aspect = img.naturalWidth / img.naturalHeight;
      let drawW = width;
      let drawH = width / aspect;
      if (drawH > height * 1.15) {
        drawH = height * 1.15;
        drawW = drawH * aspect;
      }
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      this.drawFallbackEnemy(ctx, spriteKey, width, height);
    }

    if (flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 230, 184, ${Math.min(0.62, flash * 0.68)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, width * 0.42, height * 0.4, 0, 0, Math.PI * 2);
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
    ctx.fillStyle = key === 'ace_fox' ? '#7a2525' : '#4a5766';
    ctx.strokeStyle = 'rgba(255, 138, 92, 0.75)';
    ctx.lineWidth = 1.5;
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

    if (img) {
      // Seamless vertical scrolling with alternating upright and vertically mirrored tiles
      const scale = width / img.naturalWidth;
      const tileH = Math.max(Math.round(img.naturalHeight * scale), 360);
      const cycle = tileH * 2;
      const offset = ((scrollY % cycle) + cycle) % cycle;

      for (let i = -2; i <= 3; i++) {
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

      // Tactical atmospheric grade + edge vignette for crisp bullet/telegraph readability
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        width * 0.18,
        width * 0.5,
        height * 0.5,
        height * 0.72,
      );
      vig.addColorStop(0, 'rgba(5, 14, 24, 0.24)');
      vig.addColorStop(1, 'rgba(3, 9, 17, 0.56)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, theater.palette.baseTop);
      grad.addColorStop(1, theater.palette.baseBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Subtle aviation radar coordinate grid
    ctx.save();
    ctx.strokeStyle = theater.palette.grid;
    ctx.lineWidth = 1;
    const gridStep = 64;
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
