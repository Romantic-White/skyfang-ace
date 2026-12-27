import type { UpgradeDef } from '../types';

export const AIRDROP_UPGRADES: UpgradeDef[] = [
  {
    id: 'multilock_array',
    name: '相控阵多锁扩容',
    category: 'missile',
    rarity: 'tactical',
    maxStacks: 3,
    icon: '◎',
    badges: ['锁定', '齐射'],
    description: '[锁定] 上限 +2（最高 12 目标），雷达扫频速度提升 22%，[齐射] 压制整片编队。',
    effects: ['[锁定] 目标上限 +2（最高 12 目标）', '[锁定] 雷达扫频速度 +22%', '[齐射] 编队多目标同步饱和压制'],
    apply: (s) => {
      s.maxLocks = Math.min(12, s.maxLocks + 2);
      s.lockSpeed *= 1.22;
    },
  },
  {
    id: 'cluster_warhead',
    name: '集束高爆导弹头',
    category: 'missile',
    rarity: 'ace',
    maxStacks: 3,
    icon: '✦',
    badges: ['齐射', '锁定'],
    description: '追踪导弹命中产生大范围高爆溅射，[齐射] 导弹威力 +28%，溅射范围大幅扩展。',
    effects: ['[齐射] 追踪导弹伤害 +28%', '[齐射] 命中触发大范围集束高爆溅射', '[锁定] 爆炸半径 +28px，清扫密集敌群'],
    apply: (s) => {
      s.missileDamage *= 1.28;
      s.missileBlastRadius += 28;
      s.missileCluster += 1;
    },
  },
  {
    id: 'ciws_laser',
    name: '近防激光拦截系统 CIWS',
    category: 'defense',
    rarity: 'ace',
    maxStacks: 3,
    icon: '⚡',
    badges: ['近防拦截', '护盾'],
    description: '加装全自动 [近防拦截] 激光塔，主动击落逼近机身的敌方追踪导弹与危险弹幕！',
    effects: ['[近防拦截] 挂载自动激光近防塔 +1 阶', '[护盾] 自动击落逼近机身的敌方导弹与弹幕'],
    apply: (s) => {
      s.ciwsLevel += 1;
    },
  },
  {
    id: 'wingman_squad',
    name: 'AI 隐身僚机编队',
    category: 'drone',
    rarity: 'ace',
    maxStacks: 3,
    icon: '▲',
    badges: ['僚机', '主炮'],
    description: '增派 1 架自主索敌 [僚机] 协同护航，持续齐射微型航炮并分担战场压力。',
    effects: ['[僚机] 编队增派 +1 架隐身护航无人机（最高 4 架）', '[主炮] 自主索敌并持续齐射微型航炮'],
    apply: (s) => {
      s.wingmanCount = Math.min(4, s.wingmanCount + 1);
    },
  },
  {
    id: 'flare_blast',
    name: '热焰弹爆震反击',
    category: 'defense',
    rarity: 'tactical',
    maxStacks: 3,
    icon: '✸',
    badges: ['热焰弹', '护盾'],
    description: '抛洒 [热焰弹] 诱偏导弹后引发高热爆震，清扫周围弹幕并对近距敌机造成灼烧重创，冷却缩短 12%。',
    effects: ['[热焰弹] 桶滚冷却 -12%，高热爆震清扫近距弹幕', '[护盾] 诱偏导弹并对近距敌机造成灼烧重创'],
    apply: (s) => {
      s.flareBlastLevel += 1;
      s.flareCooldown = Math.max(1.8, s.flareCooldown * 0.88);
    },
  },
  {
    id: 'emp_pulse',
    name: '电磁脉冲反制器 EMP',
    category: 'defense',
    rarity: 'ace',
    maxStacks: 2,
    icon: '◉',
    badges: ['电磁脉冲', '护盾'],
    description: '周期释放 [电磁脉冲] 冲击波，并在护盾击破瞬间自动震散全屏近距弹幕、瘫痪敌机火控。',
    effects: ['[电磁脉冲] 周期释放反制波，瘫痪敌机火控', '[护盾] 破盾瞬间自动震散周围近距弹幕'],
    apply: (s) => {
      s.empLevel += 1;
    },
  },
  {
    id: 'railgun_pierce',
    name: '电磁穿甲航炮改装',
    category: 'weapon',
    rarity: 'tactical',
    maxStacks: 3,
    icon: '⇪',
    badges: ['穿甲', '主炮'],
    description: '[主炮] 升级为高初速 [穿甲] 动能弹，穿透敌机编队与 Boss 装甲节点，伤害 +24%。',
    effects: ['[主炮] 航炮伤害 +24%，高初速直击核心', '[穿甲] 弹道穿透敌机纵列与 Boss 装甲节点'],
    apply: (s) => {
      s.piercingLevel += 1;
      s.cannonDamage *= 1.24;
    },
  },
  {
    id: 'vulcan_overdrive',
    name: '双联转管火控增压',
    category: 'weapon',
    rarity: 'standard',
    maxStacks: 3,
    icon: '∥',
    badges: ['主炮', '暴击'],
    description: '[主炮] 弹道额外增加 1 路齐射并提升 18% 射速，火力倾泻如暴雨。',
    effects: ['[主炮] 航炮齐射弹道 +1 路（最高 6 路）', '[主炮] 航炮射速 +18%，压制整片空域'],
    apply: (s) => {
      s.cannonSpread = Math.min(6, s.cannonSpread + 1);
      s.cannonRate *= 1.18;
    },
  },
  {
    id: 'shield_overcharge',
    name: '偏导护盾过充矩阵',
    category: 'defense',
    rarity: 'standard',
    maxStacks: 3,
    icon: '◈',
    badges: ['护盾', '擦弹'],
    description: '[护盾] 上限 +35，脱战回充速度 +45%，且每次 [擦弹] 立即回复 5 点偏导护盾。',
    effects: ['[护盾] 偏导护盾上限 +35，回充速率 +45%', '[擦弹] 每次极限擦弹立即回复 +5 护盾'],
    apply: (s) => {
      s.maxShield += 35;
      s.shieldRegenRate *= 1.45;
      s.shieldRegenDelay = Math.max(1.4, s.shieldRegenDelay * 0.86);
      s.grazeShieldRestore += 5;
    },
  },
  {
    id: 'graze_capacitor',
    name: '近距擦弹电容阵列',
    category: 'missile',
    rarity: 'tactical',
    maxStacks: 2,
    icon: '✧',
    badges: ['擦弹', '锁定'],
    description: '扩大 [擦弹] 感应场，擦弹充能速度翻倍，并大幅加速 [锁定] 与战术超载积蓄。',
    effects: ['[擦弹] 感应半径 +14px，超载充能 ×2', '[锁定] 雷达扫频速度额外 +15%'],
    apply: (s) => {
      s.grazeRadiusBonus += 14;
      s.grazeChargeBonus += 0.85;
      s.lockSpeed *= 1.15;
    },
  },
  // 5 项不封顶「无限军工超频」
  {
    id: 'oc_cannon',
    name: '无限超频·火控增压',
    category: 'overclock',
    rarity: 'overclock',
    maxStacks: 0,
    icon: '∞',
    badges: ['超频', '主炮'],
    description: '不封顶军工 [超频]：[主炮] 全段伤害永久 +15%，射速 +6%。',
    effects: ['[超频] 不封顶叠层强化', '[主炮] 全段伤害 +15%，射速 +6%'],
    apply: (s) => {
      s.cannonDamage *= 1.15;
      s.cannonRate *= 1.06;
      s.overclockCount += 1;
    },
  },
  {
    id: 'oc_missile',
    name: '无限超频·导弹装药',
    category: 'overclock',
    rarity: 'overclock',
    maxStacks: 0,
    icon: '∞',
    badges: ['超频', '齐射'],
    description: '不封顶军工 [超频]：追踪导弹 [齐射] 威力永久 +18%，爆炸半径小幅扩大。',
    effects: ['[超频] 不封顶叠层强化', '[齐射] 追踪导弹伤害 +18%，爆炸半径 +8px'],
    apply: (s) => {
      s.missileDamage *= 1.18;
      s.missileBlastRadius += 8;
      s.overclockCount += 1;
    },
  },
  {
    id: 'oc_shield',
    name: '无限超频·偏导谐振',
    category: 'overclock',
    rarity: 'overclock',
    maxStacks: 0,
    icon: '∞',
    badges: ['超频', '护盾'],
    description: '不封顶军工 [超频]：[护盾] 上限 +22，机身 [装甲] 上限 +15 并立即修复部分损伤。',
    effects: ['[护盾] 上限 +22，脱战回充 +10%', '[装甲] 上限 +15 并立即修复部分机身损伤'],
    apply: (s) => {
      s.maxShield += 22;
      s.maxHull += 15;
      s.shieldRegenRate *= 1.1;
      s.overclockCount += 1;
    },
  },
  {
    id: 'oc_radar',
    name: '无限超频·雷达超算',
    category: 'overclock',
    rarity: 'overclock',
    maxStacks: 0,
    icon: '∞',
    badges: ['超频', '锁定'],
    description: '不封顶军工 [超频]：[锁定] 速率 +18%，战机机动航速 +6%，导弹装填更迅捷。',
    effects: ['[锁定] 雷达扫频速率 +18%', '[超频] 战机机动航速 +6%，导弹装填提速'],
    apply: (s) => {
      s.lockSpeed *= 1.18;
      s.moveSpeed = Math.min(620, s.moveSpeed * 1.06);
      s.overclockCount += 1;
    },
  },
  {
    id: 'oc_crit',
    name: '无限超频·战术暴击',
    category: 'overclock',
    rarity: 'overclock',
    maxStacks: 0,
    icon: '∞',
    badges: ['超频', '暴击'],
    description: '不封顶军工 [超频]：[暴击] 几率 +9%，暴击倍率 +20%，撕碎高波次重甲目标。',
    effects: ['[暴击] 会心几率 +9%（最高 85%）', '[暴击] 暴击伤害倍率 +20%，撕碎重甲目标'],
    apply: (s) => {
      s.critChance = Math.min(0.85, s.critChance + 0.09);
      s.critMultiplier += 0.2;
      s.overclockCount += 1;
    },
  },
];
