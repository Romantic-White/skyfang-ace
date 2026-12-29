import type { PickupKind } from '../types';
import { assetManager } from './assets';
import {
  PLAYFIELD_W,
  type CombatRenderContext,
  type EnemyEntity,
  type SmokeTrailPoint,
} from './combatTypes';

const PICKUP_STYLE: Record<PickupKind, { fill: string; stroke: string; tag: string }> = {
  repair: { fill: '#28543d', stroke: '#5ee09b', tag: 'HULL' },
  shield_cell: { fill: '#1f4961', stroke: '#6be5ff', tag: 'SHLD' },
  overdrive_core: { fill: '#5c3c16', stroke: '#ffb84d', tag: 'CORE' },
  merit_box: { fill: '#574618', stroke: '#f5d26a', tag: 'MRIT' },
  rapid_ammo: { fill: '#5c2620', stroke: '#ff7052', tag: 'RPM+' },
};

export function renderCombatFrame(
  ctx: CanvasRenderingContext2D,
  rc: CombatRenderContext,
): void {
  const { theater, worldH, offsetX, scrollY, timeSec } = rc;
  const cam = rc.feel.getCameraOffset();
  const fullW = PLAYFIELD_W + offsetX * 2;

  ctx.save();
  if (rc.mode !== 'title') {
    ctx.translate(cam.x, cam.y);
  }

  // Layer 1: Seamless satellite theater terrain (full-bleed across wide viewports)
  ctx.save();
  ctx.translate(-offsetX, 0);
  assetManager.drawTheaterBackground(ctx, theater.id, fullW, worldH, scrollY, timeSec);
  ctx.restore();

  if (offsetX > 12) {
    ctx.save();
    ctx.strokeStyle = 'rgba(130, 178, 198, 0.14)';
    ctx.lineWidth = 1;
    ctx.setLineDash([8, 10]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, worldH);
    ctx.moveTo(PLAYFIELD_W, 0);
    ctx.lineTo(PLAYFIELD_W, worldH);
    ctx.stroke();
    ctx.restore();
  }

  // Layer 2: Mid-altitude volumetric cumulus clouds
  renderCloudLayer(ctx, rc, 'mid');

  // Layer 3: Theater atmospheric weather
  rc.weather.render(ctx, timeSec, offsetX, rc.settings.reduceFlashing);

  if (rc.mode !== 'title') {
    renderTacticalFields(ctx, rc);
    renderBurnZones(ctx, rc);
    renderContrails(ctx, rc);
    renderCruiseTelegraphs(ctx, rc);
    renderHazardLanes(ctx, rc);
    renderWarningsAndLasers(ctx, rc);
    renderEmlBeams(ctx, rc);
    renderOverdriveBeams(ctx, rc);
    renderSmokeAndExplosions(ctx, rc, 'under');
    renderPickups(ctx, rc);
    renderAlliedStrikes(ctx, rc);
    renderEnemies(ctx, rc);
    renderBossDeathCascade(ctx, rc);
    renderDebris(ctx, rc);
    renderMissiles(ctx, rc);
    renderFlares(ctx, rc);
    renderPlayerBullets(ctx, rc);
    renderWingmen(ctx, rc);
    renderVaporCones(ctx, rc);
    renderPlayer(ctx, rc);
    renderEwPulseRings(ctx, rc);
    renderShockwavesAndArcs(ctx, rc);
    renderCancelShards(ctx, rc);
    renderMilitaryHudArcAndRwr(ctx, rc);
    renderCiwsBursts(ctx, rc);
    renderEnemyBullets(ctx, rc);
    renderSmokeAndExplosions(ctx, rc, 'over');
    renderExecuteMark(ctx, rc);
    renderRadarLocks(ctx, rc);
  } else {
    const idleX = PLAYFIELD_W / 2 + Math.sin(timeSec * 1.1) * 65;
    const idleY = worldH * 0.64 + Math.cos(timeSec * 1.5) * 16;
    const idleBank = Math.cos(timeSec * 1.1) * 0.3;
    assetManager.drawJet(
      ctx,
      rc.jetId,
      idleX,
      idleY,
      76,
      idleBank,
      0,
      0.8,
      true,
      rc.livery,
      1,
    );
  }

  // Foreground wispy cirrus mist
  renderCloudLayer(ctx, rc, 'fore');

  ctx.restore(); // End camera shake transform for crisp screen-space overlays

  // Ghost Bullet Time subtle edge tint
  if (rc.mode === 'playing' && rc.overdriveActive && rc.overdriveId === 'ghost_bullet_time') {
    const g = ctx.createRadialGradient(
      PLAYFIELD_W / 2,
      worldH / 2,
      PLAYFIELD_W * 0.25,
      PLAYFIELD_W / 2,
      worldH / 2,
      worldH * 0.68,
    );
    g.addColorStop(0, 'rgba(60, 90, 150, 0)');
    g.addColorStop(1, 'rgba(78, 108, 185, 0.22)');
    ctx.fillStyle = g;
    ctx.fillRect(-offsetX, 0, fullW, worldH);
  }

  // Screen impact flash (respects reduceFlashing via GameFeelController)
  const flash = rc.feel.getFlashState();
  if (flash.alpha > 0.008) {
    ctx.save();
    ctx.globalAlpha = flash.alpha;
    ctx.fillStyle = flash.color;
    ctx.fillRect(-offsetX, 0, fullW, worldH);
    ctx.restore();
  }

  // Hull damage crimson edge vignette (impact flash + subtle low-hull caution pulse)
  const lowHullCaution =
    rc.mode === 'playing' && rc.playerHullRatio < 0.35
      ? (rc.settings.reduceFlashing ? 0.14 : 0.1 + 0.08 * (0.5 + 0.5 * Math.sin(rc.timeSec * 5.5))) *
        (1 - Math.max(0, rc.playerHullRatio) / 0.35)
      : 0;
  const vignetteStrength = Math.max(rc.hullFlash * 0.42, lowHullCaution);
  if (vignetteStrength > 0.008) {
    const grad = ctx.createRadialGradient(
      PLAYFIELD_W / 2,
      worldH / 2,
      PLAYFIELD_W * 0.25,
      PLAYFIELD_W / 2,
      worldH / 2,
      worldH * 0.65,
    );
    grad.addColorStop(0, 'rgba(210, 32, 32, 0)');
    grad.addColorStop(1, `rgba(215, 36, 42, ${vignetteStrength.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(-offsetX, 0, fullW, worldH);
  }

  // Screen-space military cockpit HUD tapes, floating callouts, stage banners & tutorial strip
  if (rc.mode !== 'title') {
    if (rc.settings.showHudTapes) {
      renderCockpitHudTapes(ctx, rc);
    }
    renderFloatingCallouts(ctx, rc);
    if (rc.mode === 'playing') {
      renderStageBanners(ctx, rc);
      renderTutorialHint(ctx, rc);
    }
  }
}

function renderCloudLayer(
  ctx: CanvasRenderingContext2D,
  rc: CombatRenderContext,
  layer: 'mid' | 'fore',
): void {
  for (const c of rc.clouds) {
    if (c.layer !== layer) continue;
    const sprite = assetManager.getCloudSprite(c.spriteIndex, layer);
    if (!sprite) continue;
    const dw = sprite.width * c.scale;
    const dh = sprite.height * c.scale;
    ctx.save();
    ctx.globalAlpha = c.alpha;
    ctx.translate(c.x, c.y);
    if (c.flipX) ctx.scale(-1, 1);
    ctx.drawImage(sprite, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  }
}

function renderTacticalFields(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  // 1. Player passive EW aura / EW Domain Overdrive dome
  if (rc.ewAuraRadius > 0) {
    const isDomain = rc.overdriveActive && rc.overdriveId === 'ew_domain';
    const pulse = 0.55 + 0.45 * Math.sin(rc.timeSec * (isDomain ? 6 : 2.8));
    ctx.save();
    const r = rc.ewAuraRadius;
    const grad = ctx.createRadialGradient(rc.px, rc.py, r * 0.55, rc.px, rc.py, r);
    grad.addColorStop(0, 'rgba(44, 230, 181, 0)');
    grad.addColorStop(
      0.85,
      isDomain
        ? `rgba(44, 230, 181, ${(0.08 + pulse * 0.06).toFixed(3)})`
        : 'rgba(44, 230, 181, 0.03)',
    );
    grad.addColorStop(1, 'rgba(44, 230, 181, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(rc.px, rc.py, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isDomain
      ? `rgba(94, 236, 200, ${(0.34 + pulse * 0.22).toFixed(3)})`
      : 'rgba(94, 224, 180, 0.18)';
    ctx.lineWidth = isDomain ? 1.5 : 1;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.arc(rc.px, rc.py, r, 0, Math.PI * 2);
    ctx.stroke();

    // Inner bullet-absorption ring during ew_domain
    if (isDomain) {
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = 'rgba(130, 245, 225, 0.42)';
      ctx.beginPath();
      ctx.arc(rc.px, rc.py, 110, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Enemy EW Jammer pulsing amber/cyan ECM rings & Aegis Drone hex-tether links
  for (const en of rc.enemies) {
    if (en.kind === 'ew_jammer') {
      const p = (rc.timeSec * 0.85 + en.patternSeed) % 1;
      ctx.save();
      ctx.strokeStyle = `rgba(240, 164, 60, ${((1 - p) * 0.42).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(en.x, en.y, 26 + p * 125, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(82, 224, 210, 0.22)';
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(en.x, en.y, 44, rc.timeSec, rc.timeSec + Math.PI * 1.6);
      ctx.stroke();
      ctx.restore();
    } else if (en.kind === 'aegis_drone') {
      // Render hex-tether shield links to nearby shielded allies
      ctx.save();
      for (const ally of rc.enemies) {
        if (ally.aegisSourceId !== en.id) continue;
        ctx.strokeStyle = 'rgba(94, 224, 188, 0.34)';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(en.x, en.y);
        ctx.lineTo(ally.x, ally.y);
        ctx.stroke();

        // Subtle protective hex shield arc around shielded ally
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(104, 228, 200, 0.42)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ally.x, ally.y, ally.radius + 7, Math.PI * 0.1, Math.PI * 0.9);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

function renderBurnZones(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.burnZones.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const bz of rc.burnZones) {
    const a = Math.min(1, bz.life / Math.min(0.6, bz.maxLife));
    const pulse = 0.88 + Math.sin(rc.timeSec * 12 + bz.x) * 0.12;
    const r = bz.radius * pulse;
    const g = ctx.createRadialGradient(bz.x, bz.y, r * 0.1, bz.x, bz.y, r);
    g.addColorStop(0, `rgba(255, 198, 102, ${(a * 0.32).toFixed(3)})`);
    g.addColorStop(0.55, `rgba(232, 92, 34, ${(a * 0.22).toFixed(3)})`);
    g.addColorStop(1, 'rgba(180, 42, 16, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bz.x, bz.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(255, 148, 56, ${(a * 0.36).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(bz.x, bz.y, r * 0.86, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function renderContrails(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  for (const trail of [rc.contrailLeft, rc.contrailRight]) {
    if (trail.length < 2) continue;
    for (let i = 1; i < trail.length; i++) {
      const prev = trail[i - 1];
      const cur = trail[i];
      ctx.strokeStyle = `rgba(232, 240, 248, ${Math.max(0, cur.alpha * 0.5).toFixed(3)})`;
      ctx.lineWidth = 1.0 + (i / trail.length) * 0.7;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(cur.x, cur.y);
      ctx.stroke();
    }
  }
}

function renderCruiseTelegraphs(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.cruiseTelegraphs.length === 0) return;
  ctx.save();
  for (const ct of rc.cruiseTelegraphs) {
    const a = Math.max(0, ct.timer / ct.duration);
    const pulse = 0.55 + Math.sin(rc.timeSec * 28) * 0.35;
    ctx.fillStyle = `rgba(224, 56, 44, ${(0.08 * a * pulse).toFixed(3)})`;
    ctx.fillRect(ct.x - 14, 0, 28, rc.worldH);

    ctx.strokeStyle = `rgba(255, 88, 66, ${(0.65 * a * pulse).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(ct.x, 0);
    ctx.lineTo(ct.x, rc.worldH);
    ctx.stroke();
    ctx.setLineDash([]);

    // Top warning chevron
    ctx.fillStyle = `rgba(255, 112, 84, ${(0.85 * a).toFixed(3)})`;
    ctx.font = '700 9px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MSL', ct.x, 22);
  }
  ctx.restore();
}

function renderWarningsAndLasers(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  for (const w of rc.warnings) {
    const ratio = 1 - w.timer / w.duration;
    const pulse = 0.55 + Math.sin(ratio * 28) * 0.35;
    ctx.save();
    ctx.strokeStyle =
      ratio > 0.72
        ? `rgba(255, 72, 52, ${pulse.toFixed(3)})`
        : `rgba(255, 174, 62, ${(pulse * 0.82).toFixed(3)})`;
    ctx.lineWidth = 1.4 + ratio * 1.4;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(255, 82, 56, 0.14)';
    ctx.lineWidth = w.width;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    ctx.restore();
  }

  for (const l of rc.lasers) {
    const a = Math.max(0, l.life / l.maxLife);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = l.color;
    ctx.globalAlpha = a * 0.8;
    ctx.lineWidth = l.width * (0.65 + a * 0.45);
    ctx.beginPath();
    ctx.moveTo(l.x1, l.y1);
    ctx.lineTo(l.x2, l.y2);
    ctx.stroke();

    ctx.strokeStyle = '#fff9ee';
    ctx.globalAlpha = a;
    ctx.lineWidth = l.width * 0.3;
    ctx.beginPath();
    ctx.moveTo(l.x1, l.y1);
    ctx.lineTo(l.x2, l.y2);
    ctx.stroke();
    ctx.restore();
  }
}

function renderOverdriveBeams(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (!rc.overdriveActive) return;

  if (rc.overdriveId === 'rail_sweep') {
    const pulse = 0.85 + Math.sin(rc.timeSec * 42) * 0.15;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const ox of [-18, 18]) {
      const bx = rc.px + ox;
      const by = rc.py - 22;
      ctx.strokeStyle = `rgba(116, 224, 255, ${(0.42 * pulse).toFixed(3)})`;
      ctx.lineWidth = 11 * pulse;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx, -20);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(240, 252, 255, 0.94)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx, -20);
      ctx.stroke();
    }
    ctx.restore();
  } else if (rc.overdriveId === 'tls_judgment') {
    const pulse = 0.88 + Math.sin(rc.timeSec * 50) * 0.12;
    const bx = rc.px;
    const by = rc.py - 24;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Outer crimson corona
    ctx.strokeStyle = `rgba(255, 58, 72, ${(0.36 * pulse).toFixed(3)})`;
    ctx.lineWidth = 38 * pulse;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx, -20);
    ctx.stroke();

    // Inner blazing beam
    ctx.strokeStyle = `rgba(255, 112, 102, ${(0.76 * pulse).toFixed(3)})`;
    ctx.lineWidth = 18 * pulse;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx, -20);
    ctx.stroke();

    // White-hot core
    ctx.strokeStyle = '#fff8f4';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx, -20);
    ctx.stroke();

    // Emitter lens flare at nose
    const lg = ctx.createRadialGradient(bx, by, 2, bx, by, 26);
    lg.addColorStop(0, 'rgba(255, 250, 245, 0.95)');
    lg.addColorStop(0.4, 'rgba(255, 78, 86, 0.65)');
    lg.addColorStop(1, 'rgba(255, 40, 50, 0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(bx, by, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function renderPickups(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.pickups.length === 0) return;
  ctx.save();
  ctx.font = '700 8px Consolas, "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const pk of rc.pickups) {
    const st = PICKUP_STYLE[pk.kind];
    const pulse = 0.72 + Math.sin(pk.age * 7) * 0.28;
    const blink = pk.life < 2 ? (Math.sin(pk.age * 22) > 0 ? 1 : 0.4) : 1;

    ctx.save();
    ctx.translate(pk.x, pk.y);
    ctx.globalAlpha = blink;

    // Subtle beacon ring
    ctx.strokeStyle = st.stroke;
    ctx.globalAlpha = blink * 0.28 * pulse;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 14 + (1 - pulse) * 5, 0, Math.PI * 2);
    ctx.stroke();

    // Chamfered military crate diamond/octahedron
    ctx.globalAlpha = blink;
    ctx.fillStyle = st.fill;
    ctx.strokeStyle = st.stroke;
    ctx.lineWidth = 1.4;
    const s = 10.5;
    const c = 4;
    ctx.beginPath();
    ctx.moveTo(-s + c, -s);
    ctx.lineTo(s - c, -s);
    ctx.lineTo(s, -s + c);
    ctx.lineTo(s, s - c);
    ctx.lineTo(s - c, s);
    ctx.lineTo(-s + c, s);
    ctx.lineTo(-s, s - c);
    ctx.lineTo(-s, -s + c);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f4f8fc';
    ctx.fillText(st.tag, 0, 0.5);
    ctx.restore();
  }
  ctx.restore();
}

function renderEnemies(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  for (const en of rc.enemies) {
    if (en.kind === 'boss' && en.dualAce && en.parts) {
      for (const part of en.parts) {
        if (part.destroyed) continue;
        const pos = rc.getBossPartPos(en, part);
        assetManager.drawEnemy(ctx, 'ace_fox', pos.x, pos.y, 96, 108, 0, part.flash);
        renderMiniHealthBar(ctx, pos.x, pos.y - 56, 72, part.hp / part.maxHp, '#ff5238', part.name);
      }
      continue;
    }

    ctx.save();
    if (en.stealthAlpha < 0.99) {
      ctx.globalAlpha = en.stealthAlpha;
    }

    if (en.kind === 'drone_swarm') {
      const ang = Math.atan2(en.vy, en.vx) - Math.PI / 2;
      assetManager.drawDroneSwarmUnit(ctx, en.x, en.y, ang * 0.45, en.flash);
    } else if (en.kind === 'aegis_drone') {
      assetManager.drawAegisDrone(ctx, en.x, en.y, 0, en.flash, en.age);
    } else if (en.kind === 'cruise_missile') {
      assetManager.drawCruiseMissile(ctx, en.x, en.y, 0, en.age);
    } else {
      const bankRot =
        en.kind === 'supply_transport' ? (en.vx >= 0 ? -Math.PI * 0.45 : Math.PI * 0.45) : 0;
      assetManager.drawEnemy(
        ctx,
        en.spriteKey,
        en.x,
        en.y,
        en.width,
        en.height,
        bankRot,
        en.flash,
      );
    }
    ctx.restore();

    // Cloaked stealth striker shimmer outline
    if (en.kind === 'stealth_striker' && en.stealthAlpha < 0.5) {
      ctx.save();
      ctx.strokeStyle = 'rgba(130, 198, 224, 0.25)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(en.x, en.y, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // HVT Ace Intruder golden diamond lock bracket + top countdown tag
    if (en.isHvt) {
      renderHvtBracket(ctx, en, rc.timeSec);
      renderMiniHealthBar(ctx, en.x, en.y - en.height * 0.54, 62, en.hp / en.maxHp, '#f5c451');
    } else if (en.kind === 'supply_transport') {
      // Supply transport amber tactical tag
      renderCornerBracket(ctx, en.x, en.y, 34, 7, 'rgba(245, 200, 84, 0.78)');
      renderMiniHealthBar(ctx, en.x, en.y - 44, 54, en.hp / en.maxHp, '#f5c854', 'SUPPLY');
    } else if (en.kind === 'elite_leader') {
      // Elite mid-boss gold tactical bracket
      renderCornerBracket(ctx, en.x, en.y, 44, 9, 'rgba(255, 196, 72, 0.85)');
      renderMiniHealthBar(ctx, en.x, en.y - 56, 76, en.hp / en.maxHp, '#ffb84d', 'ELITE');
    } else if (en.kind === 'boss' && en.parts) {
      // Boss parts brackets & scorched craters
      for (const part of en.parts) {
        const pos = rc.getBossPartPos(en, part);
        if (part.destroyed) {
          ctx.fillStyle = 'rgba(18, 20, 24, 0.82)';
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 11, 0, Math.PI * 2);
          ctx.fill();
        } else {
          renderCornerBracket(
            ctx,
            pos.x,
            pos.y,
            16,
            5,
            part.isCore ? 'rgba(255, 82, 56, 0.76)' : 'rgba(255, 184, 76, 0.68)',
          );
          renderMiniHealthBar(
            ctx,
            pos.x,
            pos.y + part.radius * 0.78,
            54,
            part.hp / part.maxHp,
            part.isCore ? '#ff5238' : '#e8a445',
          );
        }
      }
    } else if (en.hp < en.maxHp) {
      renderMiniHealthBar(ctx, en.x, en.y - en.height * 0.54, 38, en.hp / en.maxHp, '#e87838');
    }

    // Subtle burn or EMP stun status feedback
    if (en.burnTimer > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 134, 48, 0.55)';
      ctx.beginPath();
      ctx.arc(
        en.x + Math.sin(rc.timeSec * 19 + en.id) * 8,
        en.y + Math.cos(rc.timeSec * 15 + en.id) * 6,
        3.2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }
    if (en.stunTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(120, 232, 255, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(en.x, en.y, en.radius + 4, rc.timeSec * 6, rc.timeSec * 6 + Math.PI * 0.6);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function renderCornerBracket(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  c: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - r, y - r + c);
  ctx.lineTo(x - r, y - r);
  ctx.lineTo(x - r + c, y - r);
  ctx.moveTo(x + r - c, y - r);
  ctx.lineTo(x + r, y - r);
  ctx.lineTo(x + r, y - r + c);
  ctx.moveTo(x - r, y + r - c);
  ctx.lineTo(x - r, y + r);
  ctx.lineTo(x - r + c, y + r);
  ctx.moveTo(x + r - c, y + r);
  ctx.lineTo(x + r, y + r);
  ctx.lineTo(x + r, y + r - c);
  ctx.stroke();
  ctx.restore();
}

function renderMiniHealthBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  ratio: number,
  color: string,
  label?: string,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 16, 0.82)';
  ctx.fillRect(x - w / 2, y, w, 3.5);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, ratio)), 3.5);
  if (label) {
    ctx.fillStyle = '#f2dec0';
    ctx.font = 'bold 9.5px Consolas, "Segoe UI", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y - 4);
  }
  ctx.restore();
}

function renderPlayerBullets(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  ctx.save();
  for (const b of rc.playerBullets) {
    const tailLen =
      b.weaponStyle === 'rail_dart' || b.weaponStyle === 'twin_laser' || b.weaponStyle === 'tls_beam'
        ? 0.036
        : b.pierceLeft > 0
          ? 0.033
          : 0.026;
    const x0 = b.x;
    const y0 = b.y;
    const x1 = b.x - b.vx * tailLen;
    const y1 = b.y - b.vy * tailLen;

    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    if (b.weaponStyle === 'tls_beam') {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.28, '#ffb0b8');
      grad.addColorStop(0.72, 'rgba(255, 62, 78, 0.62)');
      grad.addColorStop(1, 'rgba(210, 28, 42, 0)');
    } else if (b.weaponStyle === 'twin_laser') {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.28, '#a6fff0');
      grad.addColorStop(0.72, 'rgba(54, 224, 198, 0.56)');
      grad.addColorStop(1, 'rgba(28, 168, 152, 0)');
    } else if (b.weaponStyle === 'ew_pulse') {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.28, '#bae8ff');
      grad.addColorStop(0.72, 'rgba(72, 186, 245, 0.52)');
      grad.addColorStop(1, 'rgba(42, 130, 210, 0)');
    } else if (b.weaponStyle === 'rail_dart') {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.26, '#e6f5ff');
      grad.addColorStop(0.68, 'rgba(232, 206, 146, 0.54)');
      grad.addColorStop(1, 'rgba(180, 154, 92, 0)');
    } else if (b.crit) {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.24, '#ffe8a3');
      grad.addColorStop(0.7, 'rgba(255, 146, 42, 0.58)');
      grad.addColorStop(1, 'rgba(255, 110, 20, 0)');
    } else if (b.weaponStyle === 'cluster_cannon') {
      grad.addColorStop(0, '#fffdf0');
      grad.addColorStop(0.3, '#ffb862');
      grad.addColorStop(0.75, 'rgba(228, 108, 36, 0.52)');
      grad.addColorStop(1, 'rgba(180, 62, 16, 0)');
    } else {
      grad.addColorStop(0, '#fffef2');
      grad.addColorStop(0.25, '#ffd078');
      grad.addColorStop(0.72, 'rgba(228, 128, 36, 0.42)');
      grad.addColorStop(1, 'rgba(195, 88, 18, 0)');
    }

    const baseWidth =
      b.weaponStyle === 'cluster_cannon'
        ? 2.1
        : b.weaponStyle === 'tls_beam' || b.weaponStyle === 'twin_laser'
          ? 1.85
          : b.crit
            ? 1.65
            : b.isWingman
              ? 1.15
              : 1.38;

    ctx.strokeStyle = grad;
    ctx.lineWidth = baseWidth;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x0, y0, b.crit ? 1.25 : 0.95, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderSmokeRibbon(
  ctx: CanvasRenderingContext2D,
  pts: SmokeTrailPoint[],
  maxAge: number,
  baseWidth: number,
  tint: 'player' | 'enemy',
): void {
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const outerRgb = tint === 'player' ? '220, 228, 236' : '198, 204, 212';
  const coreRgb = tint === 'player' ? '244, 248, 252' : '226, 230, 236';

  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const lifeRatio = Math.max(0, 1 - p1.age / maxAge);
    if (lifeRatio <= 0.02) continue;
    const expand = 1 - lifeRatio;

    ctx.strokeStyle = `rgba(${outerRgb}, ${(lifeRatio * lifeRatio * 0.34).toFixed(3)})`;
    ctx.lineWidth = baseWidth * (0.45 + expand * 1.45);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();

    ctx.strokeStyle = `rgba(${coreRgb}, ${(lifeRatio * lifeRatio * 0.48).toFixed(3)})`;
    ctx.lineWidth = baseWidth * (0.28 + expand * 0.62);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
  ctx.restore();
}

function renderMissiles(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  for (const r of rc.lingeringTrails) {
    renderSmokeRibbon(ctx, r.pts, r.maxAge, r.baseWidth, r.tint);
  }

  for (const m of rc.missiles) {
    renderSmokeRibbon(ctx, m.trail, 0.58, m.isMini ? 4.4 : 6.2, 'player');

    const ang = Math.atan2(m.vy, m.vx);
    const s = m.isMini ? 0.78 : 1;
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(ang);
    ctx.scale(s, s);

    ctx.fillStyle = '#48525e';
    ctx.beginPath();
    ctx.moveTo(-7.5, -1.2);
    ctx.lineTo(-9.5, -4.2);
    ctx.lineTo(-5.5, -4.2);
    ctx.lineTo(-4.5, -1.2);
    ctx.moveTo(-7.5, 1.2);
    ctx.lineTo(-9.5, 4.2);
    ctx.lineTo(-5.5, 4.2);
    ctx.lineTo(-4.5, 1.2);
    ctx.fill();

    ctx.fillStyle = '#6c7785';
    ctx.beginPath();
    ctx.moveTo(-1, -1.3);
    ctx.lineTo(-2.5, -3.4);
    ctx.lineTo(1.2, -1.3);
    ctx.moveTo(-1, 1.3);
    ctx.lineTo(-2.5, 3.4);
    ctx.lineTo(1.2, 1.3);
    ctx.fill();

    ctx.fillStyle = '#d4dce4';
    ctx.fillRect(-7.8, -1.4, 13.8, 2.8);
    ctx.fillStyle = '#8e99a6';
    ctx.fillRect(-7.8, 0.2, 13.8, 1.2);
    ctx.fillStyle = '#b8422e';
    ctx.fillRect(2.4, -1.4, 1.6, 2.8);

    ctx.fillStyle = '#eef4fa';
    ctx.beginPath();
    ctx.moveTo(6.0, -1.4);
    ctx.lineTo(10.5, 0);
    ctx.lineTo(6.0, 1.4);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fg = ctx.createLinearGradient(-7.8, 0, -15.5, 0);
    fg.addColorStop(0, '#fffce6');
    fg.addColorStop(0.45, '#ff9c38');
    fg.addColorStop(1, 'rgba(255, 90, 20, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-7.8, -1.6);
    ctx.lineTo(-15.5, 0);
    ctx.lineTo(-7.8, 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }
}

function renderFlares(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const f of rc.flares) {
    const a = Math.max(0, f.life / f.maxLife);
    const grad = ctx.createRadialGradient(f.x, f.y, 0.4, f.x, f.y, 12);
    grad.addColorStop(0, `rgba(255, 255, 250, ${a.toFixed(3)})`);
    grad.addColorStop(0.32, `rgba(255, 224, 152, ${(a * 0.92).toFixed(3)})`);
    grad.addColorStop(0.68, `rgba(255, 142, 46, ${(a * 0.42).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255, 90, 20, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(255, 252, 235, ${(a * 0.78).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(f.x - 5, f.y);
    ctx.lineTo(f.x + 5, f.y);
    ctx.moveTo(f.x, f.y - 5);
    ctx.lineTo(f.x, f.y + 5);
    ctx.stroke();
  }
  ctx.restore();
}

function renderPlayer(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  const jitterBank =
    rc.hitJitter > 0 ? Math.sin(rc.timeSec * 90) * 0.22 * rc.hitJitter : 0;

  assetManager.drawJet(
    ctx,
    rc.jetId,
    rc.px,
    rc.py,
    68,
    rc.bankAngle + jitterBank,
    rc.rollProgress,
    rc.overdriveActive ? 1.38 : 0.85,
    true,
    rc.livery,
    rc.stealthAlpha,
  );

  // Conical muzzle flashes
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const mf of rc.muzzleFlashes) {
    const a = mf.life / mf.maxLife;
    const g = ctx.createLinearGradient(mf.x, mf.y, mf.x, mf.y - mf.length);
    g.addColorStop(0, `rgba(255, 252, 234, ${a.toFixed(3)})`);
    g.addColorStop(0.45, mf.color ?? `rgba(255, 192, 86, ${(a * 0.78).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255, 118, 28, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(mf.x - 2.4, mf.y);
    ctx.lineTo(mf.x + 2.4, mf.y);
    ctx.lineTo(mf.x, mf.y - mf.length);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function renderWingmen(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  for (const wp of rc.wingmen) {
    assetManager.drawJet(ctx, 'b21', wp.x, wp.y, 32, rc.bankAngle * 0.6, 0, 0.62, true, rc.livery, 1);
  }
}

function renderShockwavesAndArcs(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.shockwaves.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sw of rc.shockwaves) {
      const a = Math.max(0, sw.life / sw.maxLife);
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = a * 0.75;
      ctx.lineWidth = sw.lineWidth * (0.4 + a * 0.6);
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (rc.electricArcs.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const arc of rc.electricArcs) {
      const a = Math.max(0, arc.life / arc.maxLife);
      const dx = arc.x2 - arc.x1;
      const dy = arc.y2 - arc.y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const segs = 6;

      ctx.strokeStyle = arc.color;
      ctx.globalAlpha = a * 0.9;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(arc.x1, arc.y1);
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        const jitter = Math.sin(rc.timeSec * 85 + i * 3.7) * 10;
        ctx.lineTo(arc.x1 + dx * t + nx * jitter, arc.y1 + dy * t + ny * jitter);
      }
      ctx.lineTo(arc.x2, arc.y2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }
}

function renderMilitaryHudArcAndRwr(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  ctx.save();
  ctx.translate(rc.px, rc.py);

  const arcR = 54;
  const lowHull = rc.playerHullRatio < 0.35;
  const highStyle = rc.styleRank === 'ACE' || rc.styleRank === 'SS' || rc.styleRank === 'S';
  ctx.strokeStyle = rc.ecmJammed
    ? 'rgba(240, 164, 60, 0.34)'
    : lowHull
      ? 'rgba(245, 92, 74, 0.34)'
      : rc.styleRank === 'ACE'
        ? 'rgba(245, 196, 81, 0.34)'
        : 'rgba(94, 224, 155, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, arcR, -Math.PI * 0.68, -Math.PI * 0.32);
  ctx.stroke();

  for (let i = -2; i <= 2; i++) {
    const a = -Math.PI / 2 + i * 0.14;
    const tickLen = i === 0 ? 5 : 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * arcR, Math.sin(a) * arcR);
    ctx.lineTo(Math.cos(a) * (arcR + tickLen), Math.sin(a) * (arcR + tickLen));
    ctx.stroke();
  }

  const sweepA = -Math.PI / 2 + Math.sin(rc.radarSweepPhase) * 0.28;
  ctx.strokeStyle = rc.ecmJammed
    ? 'rgba(240, 164, 60, 0.52)'
    : lowHull
      ? 'rgba(255, 108, 86, 0.54)'
      : rc.styleRank === 'ACE'
        ? 'rgba(245, 196, 81, 0.58)'
        : highStyle
          ? 'rgba(94, 240, 198, 0.48)'
          : 'rgba(94, 224, 155, 0.42)';
  ctx.beginPath();
  ctx.moveTo(Math.cos(sweepA) * (arcR - 2), Math.sin(sweepA) * (arcR - 2));
  ctx.lineTo(Math.cos(sweepA) * (arcR + 6), Math.sin(sweepA) * (arcR + 6));
  ctx.stroke();

  // RWR (Radar Warning Receiver) directional crimson threat arcs for incoming enemy missiles
  if (rc.rwrThreats.length > 0) {
    const pulse = 0.6 + 0.4 * Math.sin(rc.timeSec * 24);
    const rwrR = 44;
    for (const threat of rc.rwrThreats) {
      const a = threat.angle;
      const alpha = Math.min(0.95, (0.45 + threat.urgency * 0.5) * pulse);
      ctx.strokeStyle = `rgba(255, 62, 54, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, rwrR, a - 0.26, a + 0.26);
      ctx.stroke();

      // Directional missile warning pip pointing toward incoming missile
      const px = Math.cos(a) * (rwrR + 6);
      const py = Math.sin(a) * (rwrR + 6);
      ctx.fillStyle = `rgba(255, 92, 76, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Momentary shield refraction shimmer ONLY on shield hit
  if (rc.shieldFlash > 0.05) {
    ctx.strokeStyle = `rgba(196, 236, 255, ${(rc.shieldFlash * 0.55).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 34, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
  }

  ctx.restore();
}

function renderCiwsBursts(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.ciwsBursts.length === 0) return;
  ctx.save();
  for (const b of rc.ciwsBursts) {
    const grad = ctx.createLinearGradient(b.x1, b.y1, b.x2, b.y2);
    grad.addColorStop(0, 'rgba(255, 224, 150, 0.15)');
    grad.addColorStop(1, 'rgba(255, 248, 220, 0.92)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ctx.moveTo(b.x1, b.y1);
    ctx.lineTo(b.x2, b.y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function renderEnemyBullets(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  for (const eb of rc.enemyBullets) {
    if (eb.kind === 'missile' && eb.trail && eb.trail.length > 1) {
      renderSmokeRibbon(ctx, eb.trail, 0.48, 4.8, 'enemy');
    }
    const ang = Math.atan2(eb.vy, eb.vx);
    ctx.save();
    ctx.translate(eb.x, eb.y);
    ctx.rotate(ang);

    if (eb.kind === 'missile') {
      ctx.fillStyle = '#2d343e';
      ctx.fillRect(-9, -3.6, 3.2, 7.2);
      ctx.fillStyle = '#4f5a66';
      ctx.fillRect(-8, -1.6, 13.5, 3.2);
      ctx.fillStyle = '#d9442e';
      ctx.fillRect(2.2, -1.6, 2, 3.2);
      ctx.fillStyle = '#b4bfc9';
      ctx.beginPath();
      ctx.moveTo(5.5, -1.6);
      ctx.lineTo(10.2, 0);
      ctx.lineTo(5.5, 1.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffaa3d';
      ctx.beginPath();
      ctx.moveTo(-8, -1.6);
      ctx.lineTo(-14.5, 0);
      ctx.lineTo(-8, 1.6);
      ctx.closePath();
      ctx.fill();
    } else if (eb.kind === 'flak') {
      const tg = ctx.createLinearGradient(0, 0, -14, 0);
      tg.addColorStop(0, 'rgba(255, 132, 42, 0.92)');
      tg.addColorStop(1, 'rgba(210, 52, 16, 0)');
      ctx.strokeStyle = tg;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-2, 0);
      ctx.lineTo(-13.5, 0);
      ctx.stroke();

      ctx.fillStyle = '#242930';
      ctx.strokeStyle = '#ff9642';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(6.5, 0);
      ctx.lineTo(-2.8, -2.2);
      ctx.lineTo(-3.8, 0);
      ctx.lineTo(-2.8, 2.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fff5d6';
      ctx.beginPath();
      ctx.arc(4.2, 0, 1.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (eb.kind === 'plasma') {
      // Crisp magenta-amber stealth/EW dart
      ctx.strokeStyle = 'rgba(18, 12, 26, 0.65)';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(4.5, 0);
      ctx.stroke();

      const pg = ctx.createLinearGradient(5, 0, -9, 0);
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.32, '#ff8ce6');
      pg.addColorStop(0.75, 'rgba(190, 72, 232, 0.72)');
      pg.addColorStop(1, 'rgba(140, 40, 200, 0)');
      ctx.strokeStyle = pg;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-8.5, 0);
      ctx.lineTo(4.8, 0);
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(18, 8, 5, 0.65)';
      ctx.lineWidth = 3.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(4.5, 0);
      ctx.stroke();

      const g = ctx.createLinearGradient(5, 0, -10, 0);
      g.addColorStop(0, '#fffdf0');
      g.addColorStop(0.28, '#ff7a2e');
      g.addColorStop(0.75, 'rgba(232, 54, 24, 0.65)');
      g.addColorStop(1, 'rgba(200, 32, 14, 0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(-9.5, 0);
      ctx.lineTo(4.8, 0);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(4.2, 0, 1.05, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function renderDebris(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  for (const d of rc.debris) {
    const a = Math.max(0, d.life / d.maxLife);
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.globalAlpha = a;

    ctx.fillStyle = '#2d333c';
    ctx.strokeStyle = d.burning ? '#ff8b38' : '#7a8796';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-d.size, -d.size * 0.4);
    ctx.lineTo(d.size * 0.9, -d.size * 0.65);
    ctx.lineTo(d.size * 0.5, d.size * 0.6);
    ctx.lineTo(-d.size * 0.7, d.size * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (d.burning) {
      ctx.fillStyle = '#ffd278';
      ctx.beginPath();
      ctx.arc(0, 0, d.size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function renderExecuteMark(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  const mark = rc.executeMark;
  if (!mark) return;
  const en = rc.enemies.find((e) => e.id === mark.enemyId);
  if (!en) return;

  let tx = en.x;
  let ty = en.y;
  if (mark.partId && en.parts) {
    const p = en.parts.find((pp) => pp.id === mark.partId && !pp.destroyed);
    if (!p) return;
    const pos = rc.getBossPartPos(en, p);
    tx = pos.x;
    ty = pos.y;
  }

  const pulse = 0.75 + 0.25 * Math.sin(rc.timeSec * 14);
  const r = 24 + (1 - pulse) * 4;
  ctx.save();
  ctx.translate(tx, ty);
  ctx.strokeStyle = mark.guaranteedCrit
    ? `rgba(255, 58, 72, ${(0.88 * pulse).toFixed(3)})`
    : `rgba(255, 168, 68, ${(0.8 * pulse).toFixed(3)})`;
  ctx.lineWidth = 1.6;

  // Rotated diamond crosshair
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r, 0);
  ctx.lineTo(0, r);
  ctx.lineTo(-r, 0);
  ctx.closePath();
  ctx.stroke();

  // Crosshair ticks
  ctx.beginPath();
  ctx.moveTo(-r - 5, 0);
  ctx.lineTo(-r + 4, 0);
  ctx.moveTo(r - 4, 0);
  ctx.lineTo(r + 5, 0);
  ctx.moveTo(0, -r - 5);
  ctx.lineTo(0, -r + 4);
  ctx.moveTo(0, r - 4);
  ctx.lineTo(0, r + 5);
  ctx.stroke();

  ctx.fillStyle = mark.guaranteedCrit ? '#ff5260' : '#ffb84d';
  ctx.font = '700 9px Consolas, "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(mark.guaranteedCrit ? 'EXEC ×2.5' : 'MARK', 0, r + 12);
  ctx.restore();
}

function renderRadarLocks(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  const seen = new Map<
    string,
    { x: number; y: number; orders: number[]; locked: boolean; topBarY?: number }
  >();

  for (const l of rc.locks) {
    const en = rc.enemies.find((e) => e.id === l.enemyId);
    if (!en) continue;
    let tx = en.x;
    let ty = en.y;
    let topBarY: number | undefined;
    if (l.partId && en.parts) {
      const p = en.parts.find((pp) => pp.id === l.partId && !pp.destroyed);
      if (!p) continue;
      const pos = rc.getBossPartPos(en, p);
      tx = pos.x;
      ty = pos.y;
      if (en.dualAce) {
        topBarY = pos.y - 68;
      }
    } else if (en.isHvt) {
      topBarY = en.y - en.height * 0.54 - 20;
    } else if (en.hp < en.maxHp || en.kind === 'elite_leader' || en.kind === 'supply_transport') {
      topBarY = en.y - en.height * 0.54;
    }
    const key = `${l.enemyId}:${l.partId ?? ''}`;
    const existing = seen.get(key);
    if (existing) {
      existing.orders.push(l.order);
      existing.locked = existing.locked && l.progress >= 1;
    } else {
      seen.set(key, { x: tx, y: ty, orders: [l.order], locked: l.progress >= 1, topBarY });
    }
  }

  ctx.save();
  ctx.font = '700 9.5px Consolas, "JetBrains Mono", monospace';
  ctx.lineWidth = 1.2;

  for (const item of seen.values()) {
    const x = Math.round(item.x) + 0.5;
    const y = Math.round(item.y) + 0.5;
    const color = item.locked ? '#ff5238' : '#5ee09b';
    const box = item.locked ? 19 : 25;
    const c = 6;

    ctx.strokeStyle = color;

    const x0 = x - box;
    const y0 = y - box;
    const x1 = x + box;
    const y1 = y + box;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + c);
    ctx.lineTo(x0, y0);
    ctx.lineTo(x0 + c, y0);
    ctx.moveTo(x1 - c, y0);
    ctx.lineTo(x1, y0);
    ctx.lineTo(x1, y0 + c);
    ctx.moveTo(x0, y1 - c);
    ctx.lineTo(x0, y1);
    ctx.lineTo(x0 + c, y1);
    ctx.moveTo(x1 - c, y1);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1, y1 - c);
    ctx.stroke();

    if (item.locked) {
      const d = 7;
      ctx.beginPath();
      ctx.moveTo(x, y - d);
      ctx.lineTo(x + d, y);
      ctx.lineTo(x, y + d);
      ctx.lineTo(x - d, y);
      ctx.closePath();
      ctx.stroke();
    }

    const num = String(item.orders[0]).padStart(2, '0');
    const tag = item.orders.length > 1 ? `LK-${num} ×${item.orders.length}` : `LK-${num}`;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';

    let labelY = item.topBarY !== undefined ? Math.min(y0 - 6, item.topBarY - 12) : y0 - 6;
    if (labelY < 14) {
      labelY = y1 + 12;
    }
    ctx.fillText(tag, x, labelY);
  }
  ctx.restore();
}

function renderSmokeAndExplosions(
  ctx: CanvasRenderingContext2D,
  rc: CombatRenderContext,
  pass: 'under' | 'over',
): void {
  for (const p of rc.particles) {
    const isUnder = p.kind === 'smoke' || p.kind === 'missile_smoke';
    if ((pass === 'under') !== isUnder) continue;

    const t = 1 - Math.max(0, p.life / p.maxLife);
    const a = Math.max(0, p.life / p.maxLife);
    const radius = p.size + (p.endSize - p.size) * t;

    ctx.save();
    if (p.kind === 'smoke' || p.kind === 'missile_smoke') {
      const g = ctx.createRadialGradient(
        p.x - radius * 0.16,
        p.y - radius * 0.16,
        radius * 0.04,
        p.x,
        p.y,
        radius,
      );
      g.addColorStop(0, p.color);
      g.addColorStop(0.38, p.color);
      g.addColorStop(1, 'rgba(210, 218, 226, 0)');
      ctx.globalAlpha = a * (p.kind === 'missile_smoke' ? 0.62 : 0.86);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'fireball') {
      const hx = p.x + (p.hotBiasX ?? 0) * radius;
      const hy = p.y + (p.hotBiasY ?? 0) * radius;
      const g = ctx.createRadialGradient(hx, hy, radius * 0.05, p.x, p.y, radius);
      g.addColorStop(0, '#fff3c4');
      g.addColorStop(0.32, p.color);
      g.addColorStop(0.72, 'rgba(110, 24, 10, 0.55)');
      g.addColorStop(1, 'rgba(42, 10, 6, 0)');
      ctx.globalAlpha = a;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'flash') {
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, radius);
      g.addColorStop(0, `rgba(255, 255, 245, ${a.toFixed(3)})`);
      g.addColorStop(0.42, `rgba(255, 198, 112, ${(a * 0.68).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 120, 40, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'shrapnel' || p.kind === 'graze_arc') {
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = a;
      ctx.lineWidth = p.size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Ultra-restrained Ace Combat style phosphor-green Cockpit HUD Tapes:
 * - Left edge: Airspeed tape (knots)
 * - Right edge: Altitude tape (meters)
 * - Top center: Heading compass ticks
 */
function renderCockpitHudTapes(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  const midY = rc.worldH * 0.5;
  const tapeH = Math.min(200, rc.worldH * 0.34);
  const topY = midY - tapeH / 2;
  const botY = midY + tapeH / 2;

  ctx.save();
  ctx.strokeStyle = 'rgba(94, 224, 155, 0.24)';
  ctx.fillStyle = 'rgba(94, 224, 155, 0.34)';
  ctx.lineWidth = 1;
  ctx.font = '600 8.5px Consolas, "JetBrains Mono", monospace';

  // Left Airspeed Tape
  const lx = 14;
  ctx.beginPath();
  ctx.moveTo(lx, topY);
  ctx.lineTo(lx, botY);
  ctx.stroke();

  const knots = Math.round(
    rc.build.moveSpeed * (rc.overdriveActive ? 1.45 : 1.05) + Math.abs(rc.pvx) * 0.22 - rc.pvy * 0.14,
  );
  const spdStep = 24;
  const spdShift = (knots % 20) * (spdStep / 20);
  for (let y = topY + 6; y <= botY - 6; y += spdStep) {
    const ty = y + spdShift * 0.5;
    if (ty < topY || ty > botY) continue;
    ctx.beginPath();
    ctx.moveTo(lx, ty);
    ctx.lineTo(lx + 6, ty);
    ctx.stroke();
  }
  // Center airspeed caret + readout
  ctx.strokeStyle = 'rgba(94, 224, 155, 0.42)';
  ctx.beginPath();
  ctx.moveTo(lx, midY);
  ctx.lineTo(lx + 7, midY - 3);
  ctx.lineTo(lx + 7, midY + 3);
  ctx.closePath();
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillText(`${knots}`, lx + 10, midY + 3);

  // Right Altitude Tape
  const rx = PLAYFIELD_W - 14;
  ctx.strokeStyle = 'rgba(94, 224, 155, 0.24)';
  ctx.beginPath();
  ctx.moveTo(rx, topY);
  ctx.lineTo(rx, botY);
  ctx.stroke();

  const baseAlt = [7300, 4200, 9450, 5500, 6400, 18900][rc.theater.index] ?? 7000;
  const alt = Math.round(baseAlt + (rc.worldH - rc.py) * 0.9);
  const altShift = (rc.scrollY * 0.18) % spdStep;
  for (let y = topY + 6; y <= botY - 6; y += spdStep) {
    const ty = y + altShift * 0.5;
    if (ty < topY || ty > botY) continue;
    ctx.beginPath();
    ctx.moveTo(rx, ty);
    ctx.lineTo(rx - 6, ty);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(94, 224, 155, 0.42)';
  ctx.beginPath();
  ctx.moveTo(rx, midY);
  ctx.lineTo(rx - 7, midY - 3);
  ctx.lineTo(rx - 7, midY + 3);
  ctx.closePath();
  ctx.stroke();
  ctx.textAlign = 'right';
  ctx.fillText(`${alt}M`, rx - 10, midY + 3);

  // Top Heading Compass Ticks
  const cx = PLAYFIELD_W * 0.5;
  const cy = 20;
  const headingDeg = (360 + Math.round(((rc.px - cx) / PLAYFIELD_W) * 32 + rc.bankAngle * 8)) % 360;
  ctx.strokeStyle = 'rgba(94, 224, 155, 0.24)';
  ctx.beginPath();
  ctx.moveTo(cx - 72, cy);
  ctx.lineTo(cx + 72, cy);
  ctx.stroke();

  const pxPerDeg = 2.4;
  for (let d = -25; d <= 25; d += 5) {
    const tickX = cx + d * pxPerDeg - ((headingDeg % 5) * pxPerDeg) / 5;
    if (tickX < cx - 70 || tickX > cx + 70) continue;
    const major = d % 10 === 0;
    ctx.beginPath();
    ctx.moveTo(tickX, cy);
    ctx.lineTo(tickX, cy - (major ? 6 : 3.5));
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(94, 224, 155, 0.42)';
  ctx.fillText(String(headingDeg).padStart(3, '0'), cx, cy + 10);

  if (rc.ecmJammed) {
    const pulse = 0.5 + 0.5 * Math.sin(rc.timeSec * 12);
    ctx.fillStyle = `rgba(245, 168, 66, ${(0.45 + pulse * 0.4).toFixed(3)})`;
    ctx.fillText('ECM JAMMED', cx, cy + 22);
  }

  ctx.restore();
}

function renderFloatingCallouts(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.feel.callouts.length === 0) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const c of rc.feel.callouts) {
    const alpha = Math.min(1, (c.life / c.maxLife) * 1.45);
    const fontSize = Math.round(10.5 * c.scale);
    ctx.font = `700 ${fontSize}px Consolas, "JetBrains Mono", monospace`;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgba(8, 12, 18, 0.72)';
    ctx.lineWidth = 2.6;
    ctx.strokeText(c.text, c.x, c.y);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, c.x, c.y);
  }
  ctx.restore();
}

function renderStageBanners(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.feel.banners.length === 0) return;

  const toneColors: Record<string, { border: string; kicker: string; bg: string }> = {
    hud: { border: '#5ee09b', kicker: '#7ff0b6', bg: 'rgba(10, 16, 22, 0.74)' },
    amber: { border: '#f0a43c', kicker: '#ffc76b', bg: 'rgba(20, 15, 10, 0.78)' },
    alert: { border: '#ff5244', kicker: '#ff8a7a', bg: 'rgba(26, 10, 12, 0.82)' },
    synergy: { border: '#f2c94c', kicker: '#ffe27a', bg: 'rgba(20, 16, 10, 0.8)' },
    medal: { border: '#e8b954', kicker: '#ffe08a', bg: 'rgba(20, 16, 10, 0.8)' },
  };

  // Show only the latest active banner as a slim single-line ticker near top edge
  // so combat sightlines stay completely unobstructed (full prose is in AWACS panel).
  const b = rc.feel.banners[rc.feel.banners.length - 1];
  const age = b.maxLife - b.life;
  const fadeIn = Math.min(1, age / 0.18);
  const fadeOut = Math.min(1, b.life / 0.32);
  const alpha = Math.min(fadeIn, fadeOut);
  const palette = toneColors[b.tone] ?? toneColors.hud;

  const hasBoss = rc.enemies.some((e) => e.kind === 'boss');
  const w = 316;
  const h = 30;
  const x = (PLAYFIELD_W - w) / 2;
  const baseY = hasBoss ? 86 : 48;
  const y = baseY + (1 - fadeIn) * -6;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = palette.bg;
  ctx.fillRect(x, y, w, h);

  // Crisp military left accent bar & subtle border
  ctx.fillStyle = palette.border;
  ctx.fillRect(x, y, 3, h);
  ctx.strokeStyle = 'rgba(210, 224, 238, 0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  // Clip strictly inside ticker box so text can NEVER overflow
  ctx.beginPath();
  ctx.rect(x + 8, y, w - 16, h);
  ctx.clip();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const kickerText = b.kicker.split('·')[0].trim();
  ctx.fillStyle = palette.kicker;
  ctx.font = '700 9px Consolas, "JetBrains Mono", monospace';
  const kickerW = Math.min(118, ctx.measureText(kickerText).width);
  ctx.fillText(kickerText, x + 11, y + h * 0.5, 118);

  const sepX = x + 11 + kickerW + 7;
  ctx.fillStyle = 'rgba(210, 224, 238, 0.32)';
  ctx.fillRect(sepX, y + 8, 1, h - 16);

  ctx.fillStyle = '#f2f6fa';
  ctx.font = '700 12px "Segoe UI", "Microsoft YaHei", sans-serif';
  const titleX = sepX + 8;
  const maxTitleW = x + w - 10 - titleX;
  ctx.fillText(b.title, titleX, y + h * 0.5, Math.max(40, maxTitleW));
  ctx.restore();
}

function renderCancelShards(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.cancelShards.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const sh of rc.cancelShards) {
    const fade = Math.min(1, Math.max(0, sh.life / Math.max(0.08, Math.min(0.28, sh.maxLife))));
    const isMerit = sh.kind === 'merit';
    const edgeColor = isMerit ? '#f5c451' : '#5ee09b';
    const coreColor = isMerit ? '#fff8dc' : '#e4fff2';
    const tailRgb = isMerit ? '245, 196, 81' : '94, 224, 155';

    // Smooth curved glowing tail leading into player jet
    const pts = sh.trail;
    if (pts.length >= 2) {
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const ratio = i / pts.length;
        ctx.strokeStyle = `rgba(${tailRgb}, ${(ratio * ratio * 0.58 * fade).toFixed(3)})`;
        ctx.lineWidth = 0.7 + ratio * 1.65;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      const last = pts[pts.length - 1];
      ctx.strokeStyle = `rgba(${tailRgb}, ${(0.66 * fade).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(sh.x, sh.y);
      ctx.stroke();
    } else {
      ctx.strokeStyle = `rgba(${tailRgb}, ${(0.52 * fade).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sh.x - sh.vx * 0.028, sh.y - sh.vy * 0.028);
      ctx.lineTo(sh.x, sh.y);
      ctx.stroke();
    }

    // Razor-sharp diamond shard body
    const ang = Math.atan2(sh.vy, sh.vx);
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(ang);
    ctx.globalAlpha = fade;

    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = edgeColor;
    ctx.beginPath();
    ctx.moveTo(6.2, 0);
    ctx.lineTo(-0.4, -2.7);
    ctx.lineTo(-4.8, 0);
    ctx.lineTo(-0.4, 2.7);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = coreColor;
    ctx.beginPath();
    ctx.moveTo(3.6, 0);
    ctx.lineTo(-0.2, -1.15);
    ctx.lineTo(-2.4, 0);
    ctx.lineTo(-0.2, 1.15);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function renderVaporCones(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.vaporCones.length === 0) return;

  ctx.save();
  for (const vc of rc.vaporCones) {
    const a = Math.max(0, vc.life / Math.max(0.01, vc.maxLife));
    const fade = Math.pow(a, 1.3);
    const r = vc.radius;

    ctx.save();
    ctx.translate(vc.x, vc.y);

    // Swept-wing Prandtl-Glauert Mach condensation wedge
    const grad = ctx.createRadialGradient(0, -r * 0.14, r * 0.08, 0, r * 0.06, r * 1.02);
    grad.addColorStop(0, vc.color);
    grad.addColorStop(0.55, 'rgba(226, 240, 252, 0.36)');
    grad.addColorStop(1, 'rgba(220, 236, 250, 0)');

    ctx.globalAlpha = fade * 0.48;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.44);
    ctx.quadraticCurveTo(-r * 0.56, -r * 0.12, -r * 0.96, r * 0.34);
    ctx.quadraticCurveTo(0, r * 0.06, r * 0.96, r * 0.34);
    ctx.quadraticCurveTo(r * 0.56, -r * 0.12, 0, -r * 0.44);
    ctx.closePath();
    ctx.fill();

    // Primary crisp transonic shock condensation arc
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = vc.color;
    ctx.globalAlpha = fade * 0.62;
    ctx.lineWidth = 1.0 + a * 2.4;
    ctx.beginPath();
    ctx.arc(0, r * 0.16, r * 0.72, Math.PI * 1.16, Math.PI * 1.84);
    ctx.stroke();

    // Soft outer trailing vapor skirt
    ctx.strokeStyle = 'rgba(235, 246, 255, 0.55)';
    ctx.globalAlpha = fade * 0.26;
    ctx.lineWidth = 1.5 + a * 4.2;
    ctx.beginPath();
    ctx.arc(0, r * 0.22, r * 0.92, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    ctx.restore();
  }
  ctx.restore();
}

function renderEmlBeams(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.emlBeams.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'butt';

  for (const beam of rc.emlBeams) {
    const a = Math.max(0, beam.life / Math.max(0.01, beam.maxLife));
    const sheathBase = beam.width > 0 ? beam.width : 22;
    const scaleW = sheathBase / 22;
    const sheathW = sheathBase * (0.55 + 0.45 * a);
    const coreW = 6 * scaleW * (0.45 + 0.55 * a);
    const yTop = Math.min(beam.y1, beam.y2);
    const yBot = Math.max(beam.y1, beam.y2);

    // Outer magnetic corona
    ctx.strokeStyle = `rgba(62, 192, 238, ${(a * 0.24).toFixed(3)})`;
    ctx.lineWidth = sheathW * 1.55;
    ctx.beginPath();
    ctx.moveTo(beam.x, yBot);
    ctx.lineTo(beam.x, yTop);
    ctx.stroke();

    // Steel-cyan magnetic sheath (22px nominal)
    ctx.strokeStyle = `rgba(116, 224, 255, ${(a * 0.66).toFixed(3)})`;
    ctx.lineWidth = sheathW;
    ctx.beginPath();
    ctx.moveTo(beam.x, yBot);
    ctx.lineTo(beam.x, yTop);
    ctx.stroke();

    // Razor-bright ice-white core (6px nominal)
    ctx.strokeStyle = `rgba(245, 252, 255, ${Math.min(1, a * 1.25).toFixed(3)})`;
    ctx.lineWidth = coreW;
    ctx.beginPath();
    ctx.moveTo(beam.x, yBot);
    ctx.lineTo(beam.x, yTop);
    ctx.stroke();

    // Spaced electromagnetic shock rings climbing vertically up the rail path
    const ringSpacing = 54;
    const travelShift = ((1 - a) * 44) % ringSpacing;
    const rx = sheathW * (0.68 + (1 - a) * 0.36);
    const ry = 4.2 * Math.max(0.7, scaleW);
    for (let ryPos = yBot - 22 - travelShift; ryPos > yTop + 12; ryPos -= ringSpacing) {
      ctx.strokeStyle = `rgba(176, 240, 255, ${(a * 0.78).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(beam.x, ryPos, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(244, 252, 255, ${(a * 0.65).toFixed(3)})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(beam.x - rx * 1.15, ryPos);
      ctx.lineTo(beam.x + rx * 1.15, ryPos);
      ctx.stroke();
    }

    // Emitter discharge flash at rail origin
    const flareR = sheathW * 1.2;
    const fg = ctx.createRadialGradient(beam.x, yBot, 1.5, beam.x, yBot, flareR);
    fg.addColorStop(0, `rgba(255, 255, 255, ${a.toFixed(3)})`);
    fg.addColorStop(0.42, `rgba(128, 228, 255, ${(a * 0.68).toFixed(3)})`);
    fg.addColorStop(1, 'rgba(62, 180, 235, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(beam.x, yBot, flareR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderEwPulseRings(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.ewPulseRings.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const ring of rc.ewPulseRings) {
    const a = Math.max(0, ring.life / Math.max(0.01, ring.maxLife));
    const progress = 1 - a;
    const r = ring.radius;
    const rot = rc.timeSec * 2.2 + progress * 1.15;

    ctx.save();
    ctx.translate(ring.x, ring.y);

    // Subtle thin sweep aura along the leading wave edge
    if (r > 18) {
      const wg = ctx.createRadialGradient(0, 0, r * 0.82, 0, 0, r);
      wg.addColorStop(0, 'rgba(94, 232, 212, 0)');
      wg.addColorStop(0.88, `rgba(94, 232, 212, ${(a * 0.14).toFixed(3)})`);
      wg.addColorStop(1, 'rgba(94, 232, 212, 0)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Outer 4-segment radar ring
    ctx.strokeStyle = ring.color;
    ctx.globalAlpha = a * 0.86;
    ctx.lineWidth = 1.75;
    const segStep = Math.PI * 0.5;
    const segSpan = Math.PI * 0.35;
    for (let i = 0; i < 4; i++) {
      const start = rot + i * segStep;
      ctx.beginPath();
      ctx.arc(0, 0, r, start, start + segSpan);
      ctx.stroke();
    }

    // Counter-rotating thin inner dashed track
    if (r > 16) {
      ctx.globalAlpha = a * 0.44;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, -rot * 1.3, -rot * 1.3 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Rotating perimeter tick marks (12 azimuth ticks)
    ctx.globalAlpha = a * 0.82;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const ang = rot + (i / 12) * Math.PI * 2;
      const major = i % 3 === 0;
      const inner = Math.max(4, r - (major ? 7 : 4));
      const outer = r + (major ? 4 : 2);
      ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
      ctx.lineTo(Math.cos(ang) * outer, Math.sin(ang) * outer);
    }
    ctx.stroke();

    ctx.restore();
  }
  ctx.restore();
}

function renderHvtBracket(
  ctx: CanvasRenderingContext2D,
  en: EnemyEntity,
  timeSec: number,
): void {
  const pulse = 0.78 + 0.22 * Math.sin(timeSec * 10);
  const r = Math.max(en.radius + 14, 30);
  const tick = 5.5;
  const goldStroke = `rgba(245, 196, 81, ${(0.92 * pulse).toFixed(3)})`;

  ctx.save();
  ctx.translate(en.x, en.y);

  // Crisp golden diamond lock bracket
  ctx.strokeStyle = goldStroke;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r, 0);
  ctx.lineTo(0, r);
  ctx.lineTo(-r, 0);
  ctx.closePath();
  ctx.stroke();

  // Inner subtle rotated bracket corners + cardinal ticks
  ctx.strokeStyle = `rgba(255, 232, 156, ${(0.72 * pulse).toFixed(3)})`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -r - tick);
  ctx.lineTo(0, -r + 3);
  ctx.moveTo(0, r - 3);
  ctx.lineTo(0, r + tick);
  ctx.moveTo(-r - tick, 0);
  ctx.lineTo(-r + 3, 0);
  ctx.moveTo(r - 3, 0);
  ctx.lineTo(r + tick, 0);
  ctx.stroke();
  ctx.restore();

  // Top tactical tag: "HVT // 11.2s"
  const secText = Math.max(0, en.hvtTimer ?? 0).toFixed(1);
  const label = `HVT // ${secText}s`;
  ctx.save();
  ctx.font = '700 9.5px Consolas, "JetBrains Mono", monospace';
  const textW = ctx.measureText(label).width;
  const pillW = textW + 12;
  const pillH = 15;
  const pillX = Math.max(8, Math.min(PLAYFIELD_W - pillW - 8, en.x - pillW / 2));
  const rawPillY = en.y - en.height * 0.54 - 20;
  const pillY = en.y > 10 ? Math.max(14, rawPillY) : rawPillY;

  ctx.fillStyle = 'rgba(18, 14, 8, 0.84)';
  ctx.fillRect(pillX, pillY, pillW, pillH);
  ctx.strokeStyle = 'rgba(245, 196, 81, 0.82)';
  ctx.lineWidth = 1;
  ctx.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, pillH - 1);

  ctx.fillStyle = '#fae08a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
  ctx.restore();
}

function renderAlliedStrikes(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.alliedStrikes.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  for (const st of rc.alliedStrikes) {
    if (st.detonated) {
      const a = Math.min(1, Math.max(0, st.life / 0.28));
      const r = 12 + (1 - a) * 28;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(st.x, st.targetY, 1, st.x, st.targetY, r);
      g.addColorStop(0, `rgba(245, 255, 250, ${(a * 0.92).toFixed(3)})`);
      g.addColorStop(0.45, `rgba(94, 224, 155, ${(a * 0.62).toFixed(3)})`);
      g.addColorStop(1, 'rgba(54, 195, 130, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(st.x, st.targetY, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    // Subtle emerald target reticle at impact altitude
    ctx.save();
    ctx.strokeStyle = 'rgba(94, 224, 155, 0.36)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(st.x, st.targetY, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(st.x - 5, st.targetY);
    ctx.lineTo(st.x + 5, st.targetY);
    ctx.moveTo(st.x, st.targetY - 5);
    ctx.lineTo(st.x, st.targetY + 5);
    ctx.stroke();
    ctx.restore();

    // Bright emerald-white steep incoming artillery/missile streak
    const streakLen = Math.min(156, Math.max(58, Math.abs(st.vy) * 0.14));
    const tailY = st.y - streakLen;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sheathGrad = ctx.createLinearGradient(st.x, st.y, st.x, tailY);
    sheathGrad.addColorStop(0, 'rgba(138, 252, 196, 0.88)');
    sheathGrad.addColorStop(0.4, 'rgba(84, 224, 156, 0.45)');
    sheathGrad.addColorStop(1, 'rgba(46, 190, 128, 0)');
    ctx.strokeStyle = sheathGrad;
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    ctx.moveTo(st.x, st.y);
    ctx.lineTo(st.x, tailY);
    ctx.stroke();

    const coreGrad = ctx.createLinearGradient(st.x, st.y, st.x, tailY + streakLen * 0.25);
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.32, '#c8ffe4');
    coreGrad.addColorStop(1, 'rgba(94, 224, 155, 0)');
    ctx.strokeStyle = coreGrad;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(st.x, st.y);
    ctx.lineTo(st.x, tailY + streakLen * 0.25);
    ctx.stroke();

    // Crisp leading warhead glint diamond
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(st.x, st.y + 5);
    ctx.lineTo(st.x + 3.2, st.y);
    ctx.lineTo(st.x, st.y - 4);
    ctx.lineTo(st.x - 3.2, st.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function renderHazardLanes(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  if (rc.hazardLanes.length === 0) return;

  ctx.save();
  for (const lane of rc.hazardLanes) {
    const halfW = lane.width * 0.5;
    const left = lane.x - halfW;
    const right = lane.x + halfW;

    if (!lane.struck && lane.timer > 0) {
      const progress = lane.duration > 0 ? 1 - Math.max(0, lane.timer / lane.duration) : 1;
      const pulse = rc.settings.reduceFlashing
        ? 0.65
        : 0.5 + 0.5 * Math.sin(rc.timeSec * (11 + progress * 24));
      const imminent = progress > 0.68;

      // Translucent vertical amber/cyan lightning corridor wash
      ctx.fillStyle = imminent
        ? `rgba(245, 174, 62, ${(0.07 + 0.08 * pulse).toFixed(3)})`
        : `rgba(92, 214, 245, ${(0.045 + 0.055 * pulse).toFixed(3)})`;
      ctx.fillRect(left, 0, lane.width, rc.worldH);

      // Crisp corridor boundary stripes
      ctx.strokeStyle = imminent
        ? `rgba(255, 194, 82, ${(0.48 + 0.4 * pulse).toFixed(3)})`
        : `rgba(112, 224, 250, ${(0.36 + 0.34 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(left, 0);
      ctx.lineTo(left, rc.worldH);
      ctx.moveTo(right, 0);
      ctx.lineTo(right, rc.worldH);
      ctx.stroke();
      ctx.setLineDash([]);

      // Converging inner discharge guide line
      const guideOffset = Math.max(2, halfW * (1 - progress) * 0.72);
      ctx.strokeStyle = imminent
        ? `rgba(255, 224, 140, ${(0.32 + 0.32 * pulse).toFixed(3)})`
        : `rgba(148, 236, 255, ${(0.22 + 0.2 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lane.x - guideOffset, 0);
      ctx.lineTo(lane.x - guideOffset, rc.worldH);
      ctx.moveTo(lane.x + guideOffset, 0);
      ctx.lineTo(lane.x + guideOffset, rc.worldH);
      ctx.stroke();

      // Compact top corridor warning marker
      ctx.fillStyle = imminent ? '#ffd278' : '#8ee6ff';
      ctx.font = '700 8.5px Consolas, "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(imminent ? 'ARC !' : 'STORM', lane.x, 32);
    } else if (lane.struck && lane.activeLife > 0) {
      const a = Math.min(1, lane.activeLife / 0.34);

      // Ionized corridor flash
      ctx.fillStyle = `rgba(128, 232, 255, ${(a * (rc.settings.reduceFlashing ? 0.12 : 0.22)).toFixed(3)})`;
      ctx.fillRect(left, 0, lane.width, rc.worldH);

      // Jagged crackling atmospheric lightning bolt
      const stepSeed =
        Math.floor(rc.timeSec * (rc.settings.reduceFlashing ? 10 : 28)) * 31 +
        Math.round(lane.x);
      const segs = 18;
      const pts: Array<{ x: number; y: number }> = [{ x: lane.x, y: 0 }];
      for (let i = 1; i < segs; i++) {
        const y = (i / segs) * rc.worldH;
        const hash = Math.sin(stepSeed * 1.37 + i * 12.9898) * 43758.5453;
        const jitter = (hash - Math.floor(hash) - 0.5) * 2;
        pts.push({
          x: lane.x + jitter * halfW * 0.62,
          y,
        });
      }
      pts.push({ x: lane.x, y: rc.worldH });

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'miter';

      const traceBolt = (): void => {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();
      };

      // Wide cyan-electric discharge sheath
      ctx.strokeStyle = `rgba(82, 214, 255, ${(a * 0.46).toFixed(3)})`;
      ctx.lineWidth = 11 * a + 2;
      traceBolt();

      // Secondary amber-cyan plasma core
      ctx.strokeStyle = `rgba(202, 246, 255, ${(a * 0.88).toFixed(3)})`;
      ctx.lineWidth = 4.0 * a + 0.8;
      traceBolt();

      // Crisp ice-white lightning filament
      ctx.strokeStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
      ctx.lineWidth = 1.6;
      traceBolt();

      // Crackling side forks
      ctx.strokeStyle = `rgba(176, 240, 255, ${(a * 0.66).toFixed(3)})`;
      ctx.lineWidth = 1.3;
      for (const idx of [4, 9, 13]) {
        const base = pts[idx];
        const dir = (idx + stepSeed) % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(base.x + dir * halfW * 0.48, base.y + 20);
        ctx.lineTo(base.x + dir * halfW * 0.72, base.y + 44);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

function renderBossDeathCascade(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  const c = rc.bossDeathCascade;
  if (!c) return;

  const progress = c.duration > 0 ? Math.max(0, Math.min(1, 1 - c.timer / c.duration)) : 1;
  const shakeScale = rc.settings.reduceFlashing ? 0.5 : 1;
  const shakeAmp = (3.5 + progress * 8.5) * shakeScale;
  const sx = Math.sin(rc.timeSec * 68) * shakeAmp;
  const sy = Math.cos(rc.timeSec * 57) * shakeAmp * 0.7;
  const tilt = Math.sin(rc.timeSec * 29) * (0.04 + progress * 0.08);
  const hullAlpha = progress > 0.88 ? Math.max(0.25, 1 - (progress - 0.88) / 0.12) : 1;
  const flash = Math.min(1, 0.3 + progress * 0.7);

  ctx.save();
  ctx.globalAlpha = hullAlpha;
  if (c.dualAce) {
    assetManager.drawEnemy(ctx, 'ace_fox', c.x - 56 + sx, c.y + sy, 96, 108, tilt, flash);
    assetManager.drawEnemy(ctx, 'ace_fox', c.x + 56 - sx * 0.8, c.y - sy * 0.7, 96, 108, -tilt, flash);
  } else {
    assetManager.drawEnemy(ctx, c.spriteKey, c.x + sx, c.y + sy, c.width, c.height, tilt, flash);
  }
  ctx.restore();

  // Glowing internal hull fracture cracks tearing across the doomed airframe
  const drawHullCracks = (
    cx: number,
    cy: number,
    hullW: number,
    hullH: number,
    rot: number,
  ): void => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const crackCount = Math.min(7, 3 + Math.floor(progress * 4.5) + Math.min(2, c.blastStep));
    const rx = hullW * 0.34;
    const ry = hullH * 0.32;

    for (let i = 0; i < crackCount; i++) {
      const baseAng = (i / 7) * Math.PI * 2 + 0.35;
      const lenRatio = Math.min(1, 0.35 + progress * 0.75 - i * 0.04);
      if (lenRatio <= 0.1) continue;

      const midAng = baseAng + (i % 2 === 0 ? 0.24 : -0.22);
      const x1 = Math.cos(baseAng) * rx * 0.42 * lenRatio;
      const y1 = Math.sin(baseAng) * ry * 0.42 * lenRatio;
      const x2 = Math.cos(midAng) * rx * 0.78 * lenRatio;
      const y2 = Math.sin(midAng) * ry * 0.78 * lenRatio;
      const x3 = Math.cos(baseAng - 0.12) * rx * 1.02 * lenRatio;
      const y3 = Math.sin(baseAng - 0.12) * ry * 1.02 * lenRatio;

      ctx.strokeStyle = `rgba(255, 88, 32, ${(0.46 + progress * 0.44).toFixed(3)})`;
      ctx.lineWidth = 3.6 + progress * 2.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 244, 198, ${(0.72 + progress * 0.28).toFixed(3)})`;
      ctx.lineWidth = 1.3 + progress * 0.9;
      ctx.stroke();
    }

    // Overloaded core rupture bloom
    const coreR = Math.max(18, Math.min(hullW, hullH) * (0.16 + progress * 0.34));
    const cg = ctx.createRadialGradient(0, 0, 2, 0, 0, coreR);
    cg.addColorStop(0, `rgba(255, 252, 232, ${(0.65 + progress * 0.35).toFixed(3)})`);
    cg.addColorStop(0.4, `rgba(255, 138, 44, ${(0.45 + progress * 0.35).toFixed(3)})`);
    cg.addColorStop(1, 'rgba(220, 42, 16, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  if (c.dualAce) {
    drawHullCracks(c.x - 56 + sx, c.y + sy, 96, 108, tilt);
    drawHullCracks(c.x + 56 - sx * 0.8, c.y - sy * 0.7, 96, 108, -tilt);
  } else {
    drawHullCracks(c.x + sx, c.y + sy, c.width, c.height, tilt);
  }
}

function renderTutorialHint(ctx: CanvasRenderingContext2D, rc: CombatRenderContext): void {
  const hint = rc.tutorialHint;
  if (!hint) return;

  const h = 26;
  const y = rc.worldH - 34;

  ctx.save();
  ctx.font = '700 10px Consolas, "JetBrains Mono", monospace';
  const rawKey = hint.keyBadge.trim();
  const keyText = rawKey.startsWith('[') && rawKey.endsWith(']') ? rawKey : `[${rawKey}]`;
  const keyW = Math.max(34, Math.ceil(ctx.measureText(keyText).width) + 12);

  const progText = hint.progress ? hint.progress.trim() : '';
  const progW = progText ? Math.ceil(ctx.measureText(progText).width) + 14 : 0;

  ctx.font = '600 11px "Segoe UI", "Microsoft YaHei", sans-serif';
  const bodyW = Math.ceil(ctx.measureText(hint.text).width);

  const maxW = PLAYFIELD_W - 28;
  const rawW = 14 + keyW + 10 + bodyW + (progW > 0 ? 10 + progW : 0) + 12;
  const w = Math.min(maxW, Math.max(200, rawW));
  const x = Math.round((PLAYFIELD_W - w) / 2);

  // Fade gently if player flies directly over the bottom strip so it never obstructs the jet
  const jetNearPill = rc.py > y - 42 && Math.abs(rc.px - PLAYFIELD_W / 2) < w * 0.56;
  ctx.globalAlpha = jetNearPill ? 0.38 : 0.94;

  // Ultra-clean matte dark military strip
  ctx.fillStyle = 'rgba(9, 14, 20, 0.84)';
  ctx.fillRect(x, y, w, h);

  ctx.fillStyle = '#5ee09b';
  ctx.fillRect(x, y, 2.5, h);

  ctx.strokeStyle = 'rgba(136, 186, 174, 0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  // Key badge chip
  const keyX = x + 9;
  const keyY = y + 4;
  const keyH = h - 8;
  ctx.fillStyle = 'rgba(94, 224, 155, 0.16)';
  ctx.fillRect(keyX, keyY, keyW, keyH);
  ctx.strokeStyle = 'rgba(94, 224, 155, 0.72)';
  ctx.lineWidth = 1;
  ctx.strokeRect(keyX + 0.5, keyY + 0.5, keyW - 1, keyH - 1);

  ctx.font = '700 10px Consolas, "JetBrains Mono", monospace';
  ctx.fillStyle = '#8ef5be';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(keyText, keyX + keyW / 2, y + h / 2 + 0.5);

  // Optional right-aligned amber progress counter
  let textRightLimit = x + w - 10;
  if (progText) {
    const px = x + w - progW - 8;
    ctx.fillStyle = 'rgba(245, 196, 81, 0.14)';
    ctx.fillRect(px, keyY, progW, keyH);
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.56)';
    ctx.strokeRect(px + 0.5, keyY + 0.5, progW - 1, keyH - 1);

    ctx.fillStyle = '#f5c451';
    ctx.textAlign = 'center';
    ctx.fillText(progText, px + progW / 2, y + h / 2 + 0.5);
    textRightLimit = px - 8;
  }

  // Crisp 1-line instruction (clipped cleanly)
  const textX = keyX + keyW + 9;
  const maxTextW = Math.max(40, textRightLimit - textX);
  ctx.beginPath();
  ctx.rect(textX, y, maxTextW, h);
  ctx.clip();

  ctx.font = '600 11px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#e8f0f7';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(hint.text, textX, y + h / 2 + 0.5, maxTextW);
  ctx.restore();
}

export function getEnemyDisplayPos(
  en: EnemyEntity,
  partId: string | undefined,
  getBossPartPos: CombatRenderContext['getBossPartPos'],
): { x: number; y: number } {
  if (partId && en.parts) {
    const p = en.parts.find((pp) => pp.id === partId && !pp.destroyed);
    if (p) return getBossPartPos(en, p);
  }
  return { x: en.x, y: en.y };
}
