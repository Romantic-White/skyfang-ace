import type { FlightLogEntry } from '../types';
import { JET_SPECS } from '../data/jets';
import { assetManager } from './assets';

export function exportCombatPosterPng(log: FlightLogEntry): void {
  const width = 1200;
  const height = 680;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const jet = JET_SPECS[log.jetId] ?? JET_SPECS.j20;

  // Deep tactical aviation backdrop
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#050d16');
  bg.addColorStop(0.55, '#0a1e30');
  bg.addColorStop(1, '#06101b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle radar grid
  ctx.strokeStyle = 'rgba(56, 232, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Right-side radar rings behind jet artwork
  const cx = 925;
  const cy = 285;
  for (const r of [85, 145, 205]) {
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.16)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255, 168, 76, 0.25)';
  ctx.beginPath();
  ctx.moveTo(cx - 225, cy);
  ctx.lineTo(cx + 225, cy);
  ctx.moveTo(cx, cy - 225);
  ctx.lineTo(cx, cy + 225);
  ctx.stroke();

  // Outer tactical frame
  ctx.strokeStyle = 'rgba(56, 232, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  // Corner L-brackets
  ctx.strokeStyle = '#38e8ff';
  ctx.lineWidth = 4;
  const corners = [
    [24, 24, 1, 1],
    [width - 24, 24, -1, 1],
    [24, height - 24, 1, -1],
    [width - 24, height - 24, -1, -1],
  ];
  for (const [x, y, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x + dx * 28, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * 28);
    ctx.stroke();
  }

  // Header classification bar
  ctx.fillStyle = 'rgba(56, 232, 255, 0.12)';
  ctx.fillRect(46, 46, 650, 36);
  ctx.fillStyle = '#38e8ff';
  ctx.font = 'bold 15px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  ctx.fillText('TACTICAL SORTIE DEBRIEFING // 苍穹截击 · SKYFANG ACE', 62, 70);

  // Title & Callsign
  ctx.fillStyle = '#f2fbff';
  ctx.font = '900 44px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  ctx.fillText('王牌空战战术战报', 46, 140);

  ctx.fillStyle = '#ffb14a';
  ctx.font = 'bold 20px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  const modeTag = log.endlessMode
    ? '无尽王牌模式'
    : log.clearedCampaign
      ? '全战役制空通关'
      : '高空截击出击';
  ctx.fillText(`${jet.code} ${jet.name}  ·  ${log.theaterName}  ·  ${modeTag}`, 48, 178);

  // Big Grade stamp
  ctx.save();
  ctx.translate(615, 134);
  ctx.fillStyle = 'rgba(255, 168, 64, 0.14)';
  ctx.strokeStyle = '#ffb14a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-52, -46, 104, 92, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffd573';
  ctx.font = '900 52px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(log.grade, 0, 18);
  ctx.font = 'bold 11px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  ctx.fillStyle = '#9fdcff';
  ctx.fillText('ACE GRADE', 0, 36);
  ctx.restore();

  // Telemetry grid (6 cards)
  const mins = Math.floor(log.durationSec / 60);
  const secs = Math.floor(log.durationSec % 60);
  const stats = [
    ['战术总分', log.score.toLocaleString()],
    ['推进波次', `WAVE ${log.wave}`],
    ['击落敌机', `${log.kills} 架`],
    ['最高连击', `${log.maxCombo} HIT`],
    ['极限擦弹', `${log.grazeCount} 次`],
    ['空战时长', `${mins}:${secs.toString().padStart(2, '0')}`],
  ];

  stats.forEach(([label, val], idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const bx = 46 + col * 218;
    const by = 212 + row * 98;
    ctx.fillStyle = 'rgba(9, 26, 42, 0.85)';
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, 204, 84, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#84bad6';
    ctx.font = 'bold 13px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
    ctx.fillText(label, bx + 16, by + 28);

    ctx.fillStyle = idx === 0 ? '#ffd573' : '#e8f9ff';
    ctx.font = '900 28px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
    ctx.fillText(val, bx + 16, by + 64);
  });

  // Equipped Airdrop Modules section
  ctx.fillStyle = '#38e8ff';
  ctx.font = 'bold 15px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  ctx.fillText('本局战术空投挂载清单', 46, 444);

  const modules = log.upgrades.slice(0, 12);
  if (modules.length === 0) {
    ctx.fillStyle = '#7ca4bc';
    ctx.font = '15px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
    ctx.fillText('原厂标准挂载（未装备战术空投强化）', 46, 480);
  } else {
    let chipX = 46;
    let chipY = 462;
    ctx.font = 'bold 14px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
    for (const m of modules) {
      const label = `${m.icon} ${m.name} ×${m.count}`;
      const tw = ctx.measureText(label).width + 24;
      if (chipX + tw > 690) {
        chipX = 46;
        chipY += 38;
      }
      ctx.fillStyle =
        m.rarity === 'overclock'
          ? 'rgba(255, 168, 56, 0.18)'
          : m.rarity === 'ace'
            ? 'rgba(182, 122, 255, 0.18)'
            : 'rgba(56, 232, 255, 0.14)';
      ctx.strokeStyle =
        m.rarity === 'overclock'
          ? 'rgba(255, 184, 76, 0.55)'
          : m.rarity === 'ace'
            ? 'rgba(196, 146, 255, 0.55)'
            : 'rgba(56, 232, 255, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(chipX, chipY, tw, 30, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#eaf8ff';
      ctx.fillText(label, chipX + 12, chipY + 20);
      chipX += tw + 10;
    }
  }

  // Draw the ace jet prominently inside right radar
  assetManager.drawJet(ctx, log.jetId, cx, cy - 10, 210, -0.18, 0, 1);

  // Jet callsign card under radar
  ctx.fillStyle = 'rgba(8, 22, 36, 0.88)';
  ctx.strokeStyle = 'rgba(56, 232, 255, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(745, 488, 360, 102, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#38e8ff';
  ctx.font = 'bold 14px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  ctx.fillText(`CALLSIGN // ${jet.callsign}`, 765, 518);
  ctx.fillStyle = '#eaf8ff';
  ctx.font = 'bold 22px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  ctx.fillText(`${jet.code} ${jet.name}`, 765, 548);
  ctx.fillStyle = '#9ec7de';
  ctx.font = '14px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  ctx.fillText(`功勋收益 +${log.meritEarned}  ·  ${new Date(log.dateIso).toLocaleString('zh-CN')}`, 765, 574);

  // Footer signature
  ctx.fillStyle = '#6da0bc';
  ctx.font = 'bold 14px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  ctx.fillText('苍穹截击 · Skyfang Ace  v0.1.0  |  by Romantic-White', 46, height - 42);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#38e8ff';
  ctx.fillText('MISSION RECORD VERIFIED', width - 46, height - 42);

  const link = document.createElement('a');
  link.download = `skyfang-ace-report-${log.jetId}-${log.score}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
