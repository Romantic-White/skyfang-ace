import type { BadgeTag } from '../types';

const BADGE_CLASS_MAP: Record<BadgeTag, string> = {
  锁定: 'badge-cyan',
  齐射: 'badge-cyan',
  热焰弹: 'badge-amber',
  近防拦截: 'badge-emerald',
  擦弹: 'badge-sky',
  护盾: 'badge-sky',
  装甲: 'badge-slate',
  僚机: 'badge-violet',
  电磁脉冲: 'badge-indigo',
  穿甲: 'badge-cyan',
  隐身: 'badge-violet',
  超频: 'badge-gold',
  暴击: 'badge-crimson',
  主炮: 'badge-amber',
};

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderRichCopy(text: string): string {
  const safe = escapeHtml(text);
  return safe.replace(/\[([^\]]+)\]/g, (_match, tag: string) => {
    const cls = BADGE_CLASS_MAP[tag as BadgeTag] ?? 'badge-cyan';
    return `<span class="kw-badge ${cls}">${tag}</span>`;
  });
}

export function renderBadgeChip(tag: BadgeTag): string {
  const cls = BADGE_CLASS_MAP[tag] ?? 'badge-cyan';
  return `<span class="kw-badge ${cls}">${tag}</span>`;
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}
