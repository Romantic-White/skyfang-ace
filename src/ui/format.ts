import type { BadgeTag } from '../types';

const BADGE_CLASS_MAP: Record<BadgeTag, string> = {
  锁定: 'tag-hud',
  齐射: 'tag-hud',
  穿甲: 'tag-hud',
  近防拦截: 'tag-hud',
  协同: 'tag-gold',
  超频: 'tag-gold',
  热焰弹: 'tag-amber',
  主炮: 'tag-amber',
  燃烧: 'tag-amber',
  补给: 'tag-amber',
  护盾: 'tag-ice',
  擦弹: 'tag-ice',
  电磁脉冲: 'tag-ice',
  电子战: 'tag-ice',
  激光: 'tag-ice',
  装甲: 'tag-steel',
  僚机: 'tag-steel',
  隐身: 'tag-steel',
  暴击: 'tag-red',
  黑市: 'tag-red',
  外挂: 'tag-hud',
  觉醒: 'tag-gold',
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
  const withNums = safe.replace(
    /([+\-×]\d+(?:\.\d+)?%?(?:px|s|秒)?|\b\d+(?:\.\d+)?(?:%|°|px|目标|架|路|选\s*1|次|秒|阶段|波|倍))/g,
    '<strong class="num-hl">$1</strong>',
  );
  return withNums.replace(/\[([^\]]+)\]/g, (_match, tag: string) => {
    const cls = BADGE_CLASS_MAP[tag as BadgeTag] ?? 'tag-steel';
    return `<span class="tac-tag ${cls}">${tag}</span>`;
  });
}

export function renderEffectList(lines: string[], compact = false): string {
  return `<ul class="effect-list${compact ? ' compact' : ''}">${lines
    .map((line) => `<li class="effect-line">${renderRichCopy(line)}</li>`)
    .join('')}</ul>`;
}

export function renderBadgeChip(tag: BadgeTag): string {
  const cls = BADGE_CLASS_MAP[tag] ?? 'tag-steel';
  return `<span class="tac-tag ${cls}">${tag}</span>`;
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}
