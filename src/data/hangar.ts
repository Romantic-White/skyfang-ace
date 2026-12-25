import type { HangarUpgradeDef } from '../types';

export const HANGAR_UPGRADES: HangarUpgradeDef[] = [
  {
    id: 'armor',
    name: '复合机身装甲',
    icon: '🛡',
    maxLevel: 6,
    baseCost: 45,
    costStep: 35,
    badge: '装甲',
    description: '永久强化机架复合 [装甲] 上限，显著提高高压缠斗容错。',
    perLevelLabel: (lv) => `+${lv * 18} 结构装甲`,
  },
  {
    id: 'shield',
    name: '偏导护盾矩阵',
    icon: '◈',
    maxLevel: 6,
    baseCost: 50,
    costStep: 40,
    badge: '护盾',
    description: '永久扩容 [护盾] 上限并加速脱战自动回充。',
    perLevelLabel: (lv) => `+${lv * 16} 偏导护盾 / +${lv * 12}% 回充`,
  },
  {
    id: 'firepower',
    name: '航空主炮火控',
    icon: '∥',
    maxLevel: 6,
    baseCost: 55,
    costStep: 45,
    badge: '主炮',
    description: '永久强化 [主炮] 与追踪导弹基础毁伤火力。',
    perLevelLabel: (lv) => `+${lv * 10}% 全武器伤害`,
  },
  {
    id: 'radar',
    name: '相控阵多锁雷达',
    icon: '◎',
    maxLevel: 4,
    baseCost: 70,
    costStep: 60,
    badge: '锁定',
    description: '永久增加初始 [锁定] 目标数与雷达扫描速率。',
    perLevelLabel: (lv) => `+${lv} 初始锁定 / +${lv * 14}% 扫频`,
  },
  {
    id: 'airdropSlots',
    name: '战术空投仓扩容',
    icon: '✦',
    maxLevel: 3,
    baseCost: 90,
    costStep: 85,
    badge: '超频',
    description: '扩展每波战术空投可选槽位，从 3 选 1 扩容至最高 6 选 1。',
    perLevelLabel: (lv) => `空投 ${3 + lv} 选 1`,
  },
  {
    id: 'flareCooldown',
    name: '热焰弹快装抛洒器',
    icon: '✸',
    maxLevel: 5,
    baseCost: 55,
    costStep: 45,
    badge: '热焰弹',
    description: '永久缩短 360° 桶滚与 [热焰弹] 抛洒冷却时间。',
    perLevelLabel: (lv) => `-${lv * 8}% 冷却`,
  },
];

export function getHangarCost(def: HangarUpgradeDef, currentLevel: number): number {
  return def.baseCost + currentLevel * def.costStep;
}
