import type { IconId } from '../types';

const ICON_PATHS: Record<IconId, string> = {
  radar: '<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2.8"/><path d="M8 2v2M8 12v2M2 8h2M12 8h2M8 8l4.2-4.2"/>',
  missile: '<path d="M12.5 3.5L6.5 9.5M12.5 3.5l-3.8.5M12.5 3.5l-.5 3.8M5 8L3 10l1.5.5L5 12l2-2M3.5 12.5l1-1"/>',
  flare: '<path d="M8 2v3M8 11v3M2 8h3M11 8h3M3.8 3.8l2 2M10.2 10.2l2 2M12.2 3.8l-2 2M5.8 10.2l-2 2"/><circle cx="8" cy="8" r="1.8"/>',
  ciws: '<path d="M2.5 13.5l4-4M13.5 2.5l-4 4"/><circle cx="8" cy="8" r="2.2"/><path d="M4 4l1.5 1.5M10.5 10.5L12 12"/>',
  wingman: '<path d="M8 2.5l2.5 5-2.5-1.2-2.5 1.2L8 2.5zM3.2 8.5l1.8 4.2-1.8-.9-1.8.9 1.8-4.2zM12.8 8.5l1.8 4.2-1.8-.9-1.8.9 1.8-4.2z"/>',
  emp: '<circle cx="8" cy="8" r="5.8" stroke-dasharray="2.5 2"/><circle cx="8" cy="8" r="2.8"/><path d="M8 5.2V8l2 1.4"/>',
  cannon: '<path d="M5.5 13V4.5L6.5 3v10M9.5 13V4.5L10.5 3v10M3.5 10.5h9"/>',
  pierce: '<path d="M8 2v12M5 5l3-3 3 3M4 10h8"/>',
  shield: '<path d="M8 2.2l5 2v3.6c0 3.1-2.1 5.1-5 6.2-2.9-1.1-5-3.1-5-6.2V4.2l5-2z"/>',
  armor: '<path d="M3 4.5L8 2l5 2.5v5.5L8 14l-5-4V4.5z"/><path d="M8 2v12M3 7h10"/>',
  graze: '<path d="M2.5 11.5C5 9.5 6.2 6.5 8 2.5c1.8 4 3 7 5.5 9"/><path d="M5.5 12.5h5"/>',
  crit: '<path d="M8 2l1.6 4.4L14 8l-4.4 1.6L8 14l-1.6-4.4L2 8l4.4-1.6L8 2z"/>',
  overclock: '<path d="M4.6 10.5a2.6 2.6 0 110-5c1.8 0 2.6 2.5 3.4 2.5s1.6-2.5 3.4-2.5a2.6 2.6 0 110 5c-1.8 0-2.6-2.5-3.4-2.5s-1.6 2.5-3.4 2.5z"/>',
  stealth: '<path d="M8 2.5L14 11l-4-1.2L8 13l-2-3.2L2 11l6-8.5z"/>',
  synergy: '<polygon points="8,2 13,5 13,11 8,14 3,11 3,5"/><circle cx="8" cy="8" r="2"/>',
  flame: '<path d="M8.5 2.2c.6 2.4 3.5 3.6 3.5 6.8a4 4 0 01-8 0c0-2 1.2-3.6 2.2-4.6.2 1.3.9 2 1.5 2-.1-1.6.2-3 .8-4.2z"/>',
  laser: '<path d="M2 13.5L13.5 2M9 2h4.5v4.5M3 7l2 2M7 11l2 2"/>',
  supply: '<rect x="2.5" y="4.5" width="11" height="9" rx="1"/><path d="M2.5 7.5h11M8 4.5v9M5.5 2.5h5v2h-5z"/>',
  reroll: '<path d="M13 8a5 5 0 11-1.5-3.6"/><path d="M13 2.5v3h-3"/>',
  medal: '<circle cx="8" cy="10" r="3.6"/><path d="M5.5 2.2l1.8 4.2M10.5 2.2L8.7 6.4M4 2.2h8"/>',
  codex: '<path d="M3 2.8h8.5a1.5 1.5 0 011.5 1.5v8.9H4.5A1.5 1.5 0 013 11.7V2.8z"/><path d="M5.5 5.5h5M5.5 8h4M5.5 10.5h3"/>',
  hangar: '<path d="M2 7l6-4.2L14 7v6.5H2V7z"/><path d="M5.5 13.5V9.5h5v4"/>',
  logs: '<path d="M3 3.5h10M3 7h10M3 10.5h6.5M3 13.5h4.5"/><circle cx="12" cy="11.5" r="2"/>',
  save: '<path d="M3 2.5h8l2.5 2.5v8.5H3V2.5z"/><path d="M5.5 2.5v4h5v-4M5.5 13.5V9.5h5v4"/>',
  settings: '<circle cx="8" cy="8" r="2.4"/><path d="M8 2v1.8M8 12.2V14M2 8h1.8M12.2 8H14M3.7 3.7l1.3 1.3M11 11l1.3 1.3M12.3 3.7L11 5M5 11l-1.3 1.3"/>',
  sound_on: '<path d="M2.5 6h2.8l3.2-2.6v9.2L5.3 10H2.5V6z"/><path d="M11 5.6a3.5 3.5 0 010 4.8M12.8 3.8a6 6 0 010 8.4"/>',
  sound_off: '<path d="M2.5 6h2.8l3.2-2.6v9.2L5.3 10H2.5V6z"/><path d="M11 6l3 4M14 6l-3 4"/>',
  pause: '<path d="M5 3.2v9.6M11 3.2v9.6" stroke-width="2"/>',
  play: '<polygon points="4.5,3 13,8 4.5,13" fill="currentColor" stroke="none"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2"/>',
  skull: '<path d="M4 9.2A4 4 0 1112 9.2V11l-1.5 1v1.5h-5V12L4 11V9.2z"/><circle cx="6.3" cy="8.2" r=".8" fill="currentColor"/><circle cx="9.7" cy="8.2" r=".8" fill="currentColor"/>',
  bolt: '<path d="M9.2 2L3.5 9h4l-.7 5L12.5 7h-4l.7-5z"/>',
  crosshair: '<circle cx="8" cy="8" r="4.5"/><path d="M8 1.5v2.5M8 12v2.5M1.5 8H4M12 8h2.5"/>',
  trophy: '<path d="M4.5 2.5h7v3.8a3.5 3.5 0 01-7 0V2.5zM4.5 4H2.5v1.5a2 2 0 002 2M11.5 4h2v1.5a2 2 0 01-2 2M8 9.8v3.2M5.5 13.5h5"/>',
  calendar: '<rect x="2.5" y="3.5" width="11" height="10" rx="1"/><path d="M2.5 6.8h11M5.5 2v2.5M10.5 2v2.5"/>',
  infinity: '<path d="M4.8 10.6a2.6 2.6 0 110-5.2c1.8 0 2.5 2.6 3.2 2.6s1.4-2.6 3.2-2.6a2.6 2.6 0 110 5.2c-1.8 0-2.5-2.6-3.2-2.6s-1.4 2.6-3.2 2.6z"/>',
  jet: '<path d="M8 2l1.8 4.8L14 10v1.5l-4.2-1.2-.5 2.5 1.5 1v.7L8 13.8l-2.8.7v-.7l1.5-1-.5-2.5L2 11.5V10l4.2-3.2L8 2z"/>',
  warning: '<path d="M8 2.4L14 13H2L8 2.4z"/><path d="M8 6.4v3.2M8 11.2v.4"/>',
  repair: '<path d="M6.5 2.5h3v4h4v3h-4v4h-3v-4h-4v-3h4v-4z"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M3.5 10.5H3a.5.5 0 01-.5-.5V3a.5.5 0 01.5-.5h7a.5.5 0 01.5.5v.5"/>',
  download: '<path d="M8 2.5v7.5M5 7.5l3 3 3-3M2.5 12.8h11"/>',
  upload: '<path d="M8 10.5V3M5 5.5l3-3 3 3M2.5 12.8h11"/>',
  folder: '<path d="M2.5 4h4l1.5 1.5h5.5V13h-11V4z"/>',
};

export function renderIcon(id: IconId, size = 14, className = ''): string {
  const path = ICON_PATHS[id] ?? ICON_PATHS.radar;
  const cls = className ? `tac-icon ${className}` : 'tac-icon';
  return `<svg class="${cls}" viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${path}</svg>`;
}
