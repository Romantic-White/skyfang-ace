import type {
  DifficultyId,
  FlightLogEntry,
  GameModeType,
  LiveryId,
  UpgradeDef,
} from '../types';
import { JET_SPECS, LIVERIES } from '../data/jets';
import { SYNERGIES } from '../data/synergies';
import { assetManager } from './assets';

const SANS_FONT =
  '"HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
const MONO_FONT = '"JetBrains Mono", "Cascadia Mono", "Consolas", "SFMono-Regular", monospace';

const MODE_LABELS: Record<GameModeType, { zh: string; code: string }> = {
  campaign: { zh: '战役出击', code: 'CAMPAIGN' },
  endless: { zh: '无尽王牌', code: 'ENDLESS' },
  boss_rush: { zh: '首领连战', code: 'BOSS RUSH' },
  daily: { zh: '每日空域', code: 'DAILY OP' },
};

const DIFFICULTY_LABELS: Record<
  DifficultyId,
  { zh: string; code: string; color: string; fill: string }
> = {
  standard: {
    zh: '标准难度',
    code: 'STANDARD',
    color: '#5ee09b',
    fill: 'rgba(94, 224, 155, 0.08)',
  },
  ace: {
    zh: '王牌难度',
    code: 'ACE',
    color: '#f0a43c',
    fill: 'rgba(240, 164, 60, 0.09)',
  },
  realistic: {
    zh: '拟真难度',
    code: 'REALISTIC',
    color: '#d9534f',
    fill: 'rgba(217, 83, 79, 0.1)',
  },
};

function traceChamferRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number,
): void {
  const c = Math.min(cut, w * 0.4, h * 0.4);
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

function drawChamferBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  arm: number,
  cut: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  // Top-left chamfered corner bracket
  ctx.moveTo(x, y + arm);
  ctx.lineTo(x, y + cut);
  ctx.lineTo(x + cut, y);
  ctx.lineTo(x + arm, y);
  // Top-right
  ctx.moveTo(x + w - arm, y);
  ctx.lineTo(x + w - cut, y);
  ctx.lineTo(x + w, y + cut);
  ctx.lineTo(x + w, y + arm);
  // Bottom-right
  ctx.moveTo(x + w, y + h - arm);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x + w - arm, y + h);
  // Bottom-left
  ctx.moveTo(x + arm, y + h);
  ctx.lineTo(x + cut, y + h);
  ctx.lineTo(x, y + h - cut);
  ctx.lineTo(x, y + h - arm);
  ctx.stroke();
  ctx.restore();
}

function drawStampPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  accent: string,
  fill: string,
): number {
  ctx.save();
  ctx.font = `700 12px ${MONO_FONT}`;
  const tw = ctx.measureText(text).width + 20;
  const h = 24;
  traceChamferRect(ctx, x, y, tw, h, 4);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 10, y + h * 0.5 + 0.5);
  ctx.restore();
  return tw;
}

function getRarityAccent(rarity: UpgradeDef['rarity']): { border: string; fill: string; pip: string } {
  switch (rarity) {
    case 'overclock':
      return {
        border: 'rgba(240, 164, 60, 0.58)',
        fill: 'rgba(240, 164, 60, 0.09)',
        pip: '#f0a43c',
      };
    case 'blackmarket':
      return {
        border: 'rgba(217, 83, 79, 0.58)',
        fill: 'rgba(217, 83, 79, 0.09)',
        pip: '#d9534f',
      };
    case 'ace':
      return {
        border: 'rgba(217, 181, 102, 0.52)',
        fill: 'rgba(217, 181, 102, 0.08)',
        pip: '#d9b566',
      };
    case 'tactical':
      return {
        border: 'rgba(94, 224, 155, 0.48)',
        fill: 'rgba(94, 224, 155, 0.07)',
        pip: '#5ee09b',
      };
    default:
      return {
        border: 'rgba(139, 156, 176, 0.36)',
        fill: 'rgba(139, 156, 176, 0.06)',
        pip: '#8b9cb0',
      };
  }
}

function drawRadarPolarPlot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.save();

  // Matte radar instrument recess
  ctx.fillStyle = '#090e14';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle directional phosphor sweep wedge
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, radius - 2, -Math.PI * 0.42, -Math.PI * 0.14);
  ctx.closePath();
  const sweep = ctx.createRadialGradient(cx, cy, 8, cx, cy, radius);
  sweep.addColorStop(0, 'rgba(94, 224, 155, 0.04)');
  sweep.addColorStop(1, 'rgba(94, 224, 155, 0.16)');
  ctx.fillStyle = sweep;
  ctx.fill();
  ctx.restore();

  // Concentric range rings
  for (const frac of [0.33, 0.66, 1]) {
    ctx.strokeStyle = frac === 1 ? 'rgba(94, 224, 155, 0.36)' : 'rgba(94, 224, 155, 0.16)';
    ctx.lineWidth = frac === 1 ? 1.5 : 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * frac, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Orthogonal & 45-deg bearing radials
  ctx.strokeStyle = 'rgba(139, 156, 176, 0.16)';
  ctx.lineWidth = 1;
  for (let deg = 0; deg < 180; deg += 45) {
    const rad = (deg * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(rad) * radius, cy - Math.sin(rad) * radius);
    ctx.lineTo(cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius);
    ctx.stroke();
  }

  // Bezel degree ticks every 10° (major every 30°)
  for (let deg = 0; deg < 360; deg += 10) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const inner = radius - (isMajor ? 10 : 5);
    ctx.strokeStyle = isMajor ? 'rgba(94, 224, 155, 0.52)' : 'rgba(139, 156, 176, 0.28)';
    ctx.lineWidth = isMajor ? 1.3 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
    ctx.lineTo(cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius);
    ctx.stroke();
  }

  // Cardinal compass bearings
  ctx.fillStyle = '#7e93a8';
  ctx.font = `700 10px ${MONO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('000', cx, cy - radius - 11);
  ctx.fillText('180', cx, cy + radius + 11);
  ctx.fillText('090', cx + radius + 16, cy);
  ctx.fillText('270', cx - radius - 16, cy);

  // Sweep leading edge needle
  const leadRad = -Math.PI * 0.14;
  ctx.strokeStyle = 'rgba(94, 224, 155, 0.52)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(leadRad) * radius, cy + Math.sin(leadRad) * radius);
  ctx.stroke();

  ctx.restore();
}

export function exportCombatPosterPng(log: FlightLogEntry): void {
  const width = 1200;
  const height = 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const jet = JET_SPECS[log.jetId] ?? JET_SPECS.j20;
  const livery: LiveryId = log.livery ?? 'standard';
  const liverySpec = LIVERIES[livery];
  const liveryName = liverySpec?.name ?? '标准低可视涂装';
  const liveryCode = liverySpec?.code ?? 'STD-LO';

  const resolvedMode: GameModeType =
    log.gameMode ?? (log.endlessMode ? 'endless' : 'campaign');
  const resolvedDiff: DifficultyId = log.difficulty ?? 'standard';
  const modeInfo = MODE_LABELS[resolvedMode];
  const diffInfo = DIFFICULTY_LABELS[resolvedDiff];

  // 1. Matte charcoal-slate aviation dossier background (#0b1016 -> #121a23)
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#0b1016');
  bg.addColorStop(0.55, '#0f161f');
  bg.addColorStop(1, '#121a23');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 2. Sharp 1px architectural steel grid (minor 40px, major 160px)
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 40) {
    ctx.strokeStyle = x % 160 === 0 ? 'rgba(148, 166, 184, 0.095)' : 'rgba(148, 166, 184, 0.045)';
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 40) {
    ctx.strokeStyle = y % 160 === 0 ? 'rgba(148, 166, 184, 0.095)' : 'rgba(148, 166, 184, 0.045)';
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
    ctx.stroke();
  }

  // 3. Outer architectural dossier frame + chamfered corner brackets
  traceChamferRect(ctx, 20, 20, width - 40, height - 40, 14);
  ctx.strokeStyle = 'rgba(148, 166, 184, 0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  drawChamferBrackets(ctx, 20, 20, width - 40, height - 40, 34, 14, '#5ee09b');

  // 4. Top military classification header band
  const serial = (log.id || '000000').replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase().padStart(6, '0');
  ctx.fillStyle = '#5ee09b';
  ctx.fillRect(42, 40, 4, 28);

  ctx.fillStyle = '#8b9cb0';
  ctx.font = `700 12px ${MONO_FONT}`;
  ctx.fillText(`FLIGHT RECORDER DEBRIEF // DOC-${serial}`, 56, 51);
  ctx.fillStyle = '#d8e3ee';
  ctx.font = `700 13px ${SANS_FONT}`;
  ctx.fillText('苍穹截击 · SKYFANG ACE  //  航空战术黑匣子记录', 56, 68);

  // Top-right military stencil classification header: SORTIE DOSSIER // CONFIRMED
  const stampW = 296;
  const stampH = 34;
  const stampX = width - 42 - stampW;
  const stampY = 38;
  traceChamferRect(ctx, stampX, stampY, stampW, stampH, 6);
  ctx.fillStyle = 'rgba(94, 224, 155, 0.08)';
  ctx.fill();
  ctx.strokeStyle = '#5ee09b';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = '#5ee09b';
  ctx.fillRect(stampX + 10, stampY + 11, 6, 12);
  ctx.font = `700 13px ${MONO_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText('SORTIE DOSSIER // CONFIRMED', stampX + stampW - 14, stampY + 21);
  ctx.textAlign = 'left';

  // Full-width top structural hairline
  ctx.strokeStyle = 'rgba(148, 166, 184, 0.24)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(42, 84.5);
  ctx.lineTo(width - 42, 84.5);
  ctx.stroke();

  // Vertical divider between left dossier column & right radar column
  ctx.beginPath();
  ctx.moveTo(754.5, 96);
  ctx.lineTo(754.5, 656);
  ctx.stroke();

  // 5. Left Column Header + Mode/Difficulty Stamps + Grade Block
  ctx.fillStyle = '#7e93a8';
  ctx.font = `700 11px ${MONO_FONT}`;
  ctx.fillText('AIRFRAME & SORTIE CLASSIFICATION', 42, 108);

  ctx.fillStyle = '#e6edf3';
  ctx.font = `900 36px ${SANS_FONT}`;
  ctx.fillText('空战战术出击档案', 42, 148);

  ctx.fillStyle = '#f0a43c';
  ctx.font = `700 17px ${SANS_FONT}`;
  ctx.fillText(`${jet.code} ${jet.name}  ·  ${log.theaterName}  ·  ${liveryName}`, 42, 178);

  // Mode + Difficulty + Outcome stamps
  let pillX = 42;
  const pillY = 192;
  pillX += drawStampPill(
    ctx,
    pillX,
    pillY,
    `${modeInfo.zh} // ${modeInfo.code}`,
    '#5ee09b',
    'rgba(94, 224, 155, 0.08)',
  ) + 10;
  pillX += drawStampPill(
    ctx,
    pillX,
    pillY,
    `${diffInfo.zh} // ${diffInfo.code}`,
    diffInfo.color,
    diffInfo.fill,
  ) + 10;
  drawStampPill(
    ctx,
    pillX,
    pillY,
    log.clearedCampaign ? '制空通关 // CLEARED' : '黑匣归档 // LOGGED',
    log.clearedCampaign ? '#f0a43c' : '#8b9cb0',
    log.clearedCampaign ? 'rgba(240, 164, 60, 0.1)' : 'rgba(139, 156, 176, 0.07)',
  );

  // Chamfered Grade Stamp (top-right of left column)
  const gradeX = 616;
  const gradeY = 102;
  const gradeW = 114;
  const gradeH = 112;
  const gradeColor =
    log.grade === 'S+' || log.grade === 'S'
      ? '#f0a43c'
      : log.grade === 'A'
        ? '#5ee09b'
        : '#9fb0c2';

  traceChamferRect(ctx, gradeX, gradeY, gradeW, gradeH, 10);
  ctx.fillStyle = 'rgba(16, 24, 33, 0.96)';
  ctx.fill();
  ctx.strokeStyle = gradeColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  traceChamferRect(ctx, gradeX + 5, gradeY + 5, gradeW - 10, gradeH - 10, 7);
  ctx.strokeStyle = 'rgba(148, 166, 184, 0.24)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#8b9cb0';
  ctx.font = `700 10px ${MONO_FONT}`;
  ctx.fillText('SORTIE GRADE', gradeX + gradeW * 0.5, gradeY + 23);

  ctx.fillStyle = gradeColor;
  ctx.font = `900 50px ${MONO_FONT}`;
  ctx.fillText(log.grade, gradeX + gradeW * 0.5, gradeY + 76);

  ctx.fillStyle = '#7e93a8';
  ctx.font = `700 10px ${MONO_FONT}`;
  ctx.fillText('VERIFIED', gradeX + gradeW * 0.5, gradeY + 98);
  ctx.textAlign = 'left';

  // 6. Telemetry Matrix (6 flight recorder readout blocks)
  const mins = Math.floor(log.durationSec / 60);
  const secs = Math.floor(log.durationSec % 60);
  const telemetry: Array<{ idx: string; label: string; value: string; color: string }> = [
    { idx: '01', label: '战术总分 / SCORE', value: log.score.toLocaleString(), color: '#f0a43c' },
    { idx: '02', label: '推进波次 / WAVE', value: `WAVE ${log.wave}`, color: '#5ee09b' },
    { idx: '03', label: '击落战果 / KILLS', value: `${log.kills} 架`, color: '#e6edf3' },
    { idx: '04', label: '最高连击 / COMBO', value: `${log.maxCombo} HIT`, color: '#e6edf3' },
    { idx: '05', label: '极限擦弹 / GRAZE', value: `${log.grazeCount} 次`, color: '#5ee09b' },
    {
      idx: '06',
      label: '空战时长 / TIME',
      value: `${mins}:${secs.toString().padStart(2, '0')}`,
      color: '#e6edf3',
    },
  ];

  telemetry.forEach((cell, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const bx = 42 + col * 234;
    const by = 234 + row * 78;
    const bw = 220;
    const bh = 68;

    traceChamferRect(ctx, bx, by, bw, bh, 7);
    ctx.fillStyle = 'rgba(16, 24, 33, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 166, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Left 3px telemetry status stripe
    ctx.fillStyle = i === 0 ? '#f0a43c' : i === 1 || i === 4 ? '#5ee09b' : '#5f7285';
    ctx.fillRect(bx, by + 10, 3, bh - 20);

    ctx.fillStyle = '#7e93a8';
    ctx.font = `700 11px ${MONO_FONT}`;
    ctx.fillText(`${cell.idx} // ${cell.label}`, bx + 14, by + 23);

    ctx.fillStyle = cell.color;
    ctx.font = `900 24px ${MONO_FONT}`;
    ctx.fillText(cell.value, bx + 14, by + 54);
  });

  // 7. Active Synergy Protocol Badges section
  ctx.fillStyle = '#f0a43c';
  ctx.font = `700 12px ${MONO_FONT}`;
  ctx.fillText('SYNERGY PROTOCOLS // 协同作战协议', 42, 412);

  const synergyMap = new Map(SYNERGIES.map((s) => [s.id, s]));
  const activeSynergies = (log.synergies ?? []).slice(0, 6);
  if (activeSynergies.length === 0) {
    traceChamferRect(ctx, 42, 422, 688, 32, 5);
    ctx.fillStyle = 'rgba(16, 24, 33, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 166, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#6c7f92';
    ctx.font = `600 12px ${SANS_FONT}`;
    ctx.fillText('本局未激活双模组协同协议  //  SINGLE-LINK TACTICAL LOADOUT', 56, 442);
  } else {
    let sx = 42;
    const sy = 422;
    let shownSyn = 0;
    for (const synId of activeSynergies) {
      const def = synergyMap.get(synId);
      const label = def ? `[${def.code}] ${def.name}` : `[SYN] ${synId}`;
      ctx.font = `700 12px ${SANS_FONT}`;
      const tw = ctx.measureText(label).width + 24;
      const reserveMore = shownSyn < activeSynergies.length - 1 ? 66 : 0;
      if (sx + tw + reserveMore > 732) break;
      traceChamferRect(ctx, sx, sy, tw, 30, 5);
      ctx.fillStyle = 'rgba(240, 164, 60, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(240, 164, 60, 0.62)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#f5c77e';
      ctx.fillText(label, sx + 12, sy + 19);
      sx += tw + 8;
      shownSyn++;
    }
    const remainingSyn = (log.synergies?.length ?? 0) - shownSyn;
    if (remainingSyn > 0) {
      const moreText = `+${remainingSyn}`;
      ctx.font = `700 12px ${MONO_FONT}`;
      const mw = ctx.measureText(moreText).width + 20;
      traceChamferRect(ctx, sx, sy, mw, 30, 5);
      ctx.fillStyle = 'rgba(240, 164, 60, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(240, 164, 60, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#f0a43c';
      ctx.fillText(moreText, sx + 10, sy + 19);
    }
  }

  // 8. Equipped Modules Manifest section
  ctx.fillStyle = '#5ee09b';
  ctx.font = `700 12px ${MONO_FONT}`;
  ctx.fillText(
    `ORDNANCE & MODULE MANIFEST // 本局战术空投挂载清单 (${log.upgrades.length})`,
    42,
    482,
  );

  const maxChips = 12;
  const shownModules = log.upgrades.slice(0, maxChips);
  if (shownModules.length === 0) {
    ctx.fillStyle = '#7e93a8';
    ctx.font = `600 13px ${SANS_FONT}`;
    ctx.fillText('原厂标准挂载（未装备战术空投强化模块）', 42, 514);
  } else {
    let chipX = 42;
    let chipY = 496;
    ctx.font = `700 13px ${SANS_FONT}`;

    for (const mod of shownModules) {
      const label = `${mod.name} ×${mod.count}`;
      const tw = ctx.measureText(label).width + 32;
      if (chipX + tw > 732) {
        chipX = 42;
        chipY += 36;
      }
      if (chipY > 620) break;

      const style = getRarityAccent(mod.rarity);
      traceChamferRect(ctx, chipX, chipY, tw, 28, 4);
      ctx.fillStyle = style.fill;
      ctx.fill();
      ctx.strokeStyle = style.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Crisp geometric rarity pip (never raw IconId text)
      ctx.fillStyle = style.pip;
      ctx.fillRect(chipX + 9, chipY + 10, 6, 8);

      ctx.fillStyle = '#dde7f0';
      ctx.fillText(label, chipX + 21, chipY + 18.5);
      chipX += tw + 8;
    }

    if (log.upgrades.length > maxChips && chipY <= 620) {
      const moreLabel = `+${log.upgrades.length - maxChips} MORE`;
      const mw = ctx.measureText(moreLabel).width + 18;
      if (chipX + mw > 732) {
        chipX = 42;
        chipY += 36;
      }
      if (chipY <= 620) {
        traceChamferRect(ctx, chipX, chipY, mw, 28, 4);
        ctx.fillStyle = 'rgba(139, 156, 176, 0.08)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(139, 156, 176, 0.32)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#9bb0c4';
        ctx.font = `700 11px ${MONO_FONT}`;
        ctx.fillText(moreLabel, chipX + 9, chipY + 18);
      }
    }
  }

  // 9. Right Column: Radar Polar Plot + Player Jet in Actual Livery
  const radarCx = 966;
  const radarCy = 290;
  const radarR = 166;
  drawRadarPolarPlot(ctx, radarCx, radarCy, radarR);

  // Corner radar telemetry annotations
  ctx.fillStyle = '#5ee09b';
  ctx.font = `700 11px ${MONO_FONT}`;
  ctx.fillText('RADAR // POLAR TRACK', 776, 110);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f0a43c';
  ctx.fillText(`LIVERY: ${liveryCode}`, 1156, 110);
  ctx.textAlign = 'left';

  // Render the player jet in its actual sortie livery!
  assetManager.drawJet(ctx, log.jetId, radarCx, radarCy - 6, 196, -0.15, 0, 0.9, true, livery, 1);

  // 10. Right Column Bottom: Airframe Dossier Card
  const cardX = 776;
  const cardY = 486;
  const cardW = 380;
  const cardH = 164;
  traceChamferRect(ctx, cardX, cardY, cardW, cardH, 10);
  ctx.fillStyle = 'rgba(16, 24, 33, 0.95)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 166, 184, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Top phosphor bar on dossier card
  ctx.fillStyle = '#5ee09b';
  ctx.fillRect(cardX + 14, cardY, 92, 3);

  ctx.fillStyle = '#5ee09b';
  ctx.font = `700 11px ${MONO_FONT}`;
  ctx.fillText(`${jet.squadron || 'SKYFANG WING'}  //  ${jet.callsign}`, cardX + 18, cardY + 28);

  ctx.fillStyle = '#e6edf3';
  ctx.font = `900 22px ${SANS_FONT}`;
  ctx.fillText(`${jet.code} ${jet.name}`, cardX + 18, cardY + 58);

  ctx.fillStyle = '#8b9cb0';
  ctx.font = `600 12px ${SANS_FONT}`;
  ctx.fillText(`涂装识别：${liveryName} (${liveryCode})`, cardX + 18, cardY + 82);

  // Divider inside airframe card
  ctx.strokeStyle = 'rgba(148, 166, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX + 18, cardY + 98.5);
  ctx.lineTo(cardX + cardW - 18, cardY + 98.5);
  ctx.stroke();

  ctx.fillStyle = '#f0a43c';
  ctx.font = `700 15px ${MONO_FONT}`;
  ctx.fillText(`MERIT AWARDED  +${log.meritEarned}`, cardX + 18, cardY + 122);

  if (log.medalsEarned && log.medalsEarned.length > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#5ee09b';
    ctx.font = `700 12px ${MONO_FONT}`;
    ctx.fillText(`MEDALS +${log.medalsEarned.length}`, cardX + cardW - 18, cardY + 122);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#7e93a8';
  ctx.font = `600 12px ${MONO_FONT}`;
  const formattedTime = new Date(log.dateIso).toLocaleString('zh-CN');
  ctx.fillText(`TIMESTAMP // ${formattedTime}`, cardX + 18, cardY + 146);

  // 11. Footer Stamp Bar
  ctx.strokeStyle = 'rgba(148, 166, 184, 0.24)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(42, height - 56.5);
  ctx.lineTo(width - 42, height - 56.5);
  ctx.stroke();

  ctx.fillStyle = '#8b9cb0';
  ctx.font = `700 12px ${MONO_FONT}`;
  ctx.fillText('Skyfang Ace v1.0  //  苍穹截击 · TACTICAL FLIGHT RECORDER', 42, height - 34);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#5f7285';
  ctx.fillText('BY ROMANTIC-WHITE', width * 0.5, height - 34);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#5ee09b';
  ctx.fillText('RECORD INTEGRITY: VERIFIED', width - 42, height - 34);

  const link = document.createElement('a');
  link.download = `skyfang-ace-dossier-${log.jetId}-${log.score}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
