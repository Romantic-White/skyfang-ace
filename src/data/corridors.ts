import type { CorridorChoice, CorridorNodeKind } from '../types';

export const CORRIDOR_SPECS: Record<CorridorNodeKind, CorridorChoice> = {
  standard: {
    id: 'standard',
    code: 'VEC-STD',
    name: '常规拦截航道',
    tag: '标准空域',
    risk: 'low',
    icon: 'radar',
    summary: '沿既定巡航航道迎击敌方制式编队，态势平稳可控，适合稳步推进并完善基础构筑。',
    rewards: ['标准功勋收益与常规空投选装', '敌群节奏稳定，无额外空域危害'],
    hazards: ['敌军标准混编拦截中队'],
  },
  ace_intercept: {
    id: 'ace_intercept',
    code: 'VEC-ACE',
    name: '高危王牌猎杀',
    tag: '王牌悬赏',
    risk: 'high',
    icon: 'crosshair',
    summary: '主动切入敌方精锐王牌中队巡逻线，承受高密度精英围剿以换取高额功勋与顶尖模块。',
    rewards: ['本波次功勋收益 ×1.8', '空投必出王牌级或协同倾向模块'],
    hazards: ['高密度精英长机与王牌双机编队', '密集交叉火网与追踪导弹齐射'],
  },
  black_market: {
    id: 'black_market',
    code: 'VEC-BLK',
    name: '走私黑市空域',
    tag: '黑市军火',
    risk: 'high',
    icon: 'shop',
    summary: '截击穿越灰色航线的武装走私护航队，缴获违禁军工组件并接通黑市军火商空投频道。',
    rewards: ['解锁黑市军火商空投（必含黑市/超频模块）', '战地采购站全项享战备采购折扣'],
    hazards: ['武装护航炮艇与神盾无人机编队', '黑市改装模块附带机能代价需权衡取舍'],
  },
  tanker_refuel: {
    id: 'tanker_refuel',
    code: 'VEC-TNK',
    name: '空中加油护航',
    tag: '整备补给',
    risk: 'low',
    icon: 'repair',
    summary: '改道与高空加油机汇合并肃清轻度骚扰敌机，同时拦截途经空域的敌方补给运输机。',
    rewards: ['波次结束立即回复 +45% 装甲并回满护盾', '额外获赠免费重掷 +1，必刷补给运输机'],
    hazards: ['轻型骚扰编队低强度拦截'],
  },
  ecm_storm: {
    id: 'ecm_storm',
    code: 'VEC-ECM',
    name: '电子风暴走廊',
    tag: '电磁异常',
    risk: 'medium',
    icon: 'emp',
    summary: '借强对流电离风暴掩护穿插敌方干扰防线，吸收空域高压电磁能量加速战术超载启动。',
    rewards: ['开局立即获得 +50% 战术超载充能', '空投必含电子战或精锐防御模块'],
    hazards: ['电子战干扰机密集压制雷达锁定', '空域周期出现高压雷电预警通道'],
  },
  flagship: {
    id: 'flagship',
    code: 'VEC-BOSS',
    name: '战区旗舰突袭',
    tag: '旗舰决战',
    risk: 'boss',
    icon: 'skull',
    summary: '直插战区核心防空圈，正面对决镇守本战区的敌方主战旗舰或王牌头目编队。',
    rewards: ['击毁旗舰解锁战区突破奖励与高额功勋', '战后完整整备并进入下一战区'],
    hazards: ['敌方战区主战旗舰及多阶段重火力反扑', '优先拆解外挂火力节点以压低弹幕密度'],
  },
};

interface WeightedCorridor {
  kind: CorridorNodeKind;
  weight: number;
}

function pickWeighted(entries: WeightedCorridor[], rng: () => number): CorridorNodeKind {
  const total = entries.reduce((sum, item) => sum + item.weight, 0);
  if (total <= 0 || entries.length === 0) {
    return 'standard';
  }
  const roll = Math.max(0, Math.min(0.999999, rng())) * total;
  let acc = 0;
  for (const item of entries) {
    acc += item.weight;
    if (roll < acc) {
      return item.kind;
    }
  }
  return entries[entries.length - 1].kind;
}

export function rollNextCorridorChoices(
  theaterIdx: number,
  nextWaveInTheater: number,
  rng: () => number,
): CorridorChoice[] {
  if (nextWaveInTheater >= 5) {
    return [CORRIDOR_SPECS.flagship];
  }

  const stage = Math.max(0, theaterIdx);
  const preBoss = nextWaveInTheater === 4;

  // 第一选项偏向稳健推进或战术功能航道，Boss 前一波显著抬升空中加油护航权重
  const steadyPool: WeightedCorridor[] = [
    { kind: 'standard', weight: preBoss ? 1.0 : stage >= 2 ? 1.45 : 2.1 },
    { kind: 'tanker_refuel', weight: preBoss ? 2.6 : nextWaveInTheater <= 2 ? 1.15 : 1.75 },
    { kind: 'ecm_storm', weight: stage === 4 ? 2.1 : stage >= 1 ? 1.25 : 0.75 },
  ];
  const firstKind = pickWeighted(steadyPool, rng);

  // 第二选项始终提供高风险高回报或截然不同的战术收益分支
  const riskyCandidates: WeightedCorridor[] = [
    { kind: 'ace_intercept', weight: 2.2 + stage * 0.25 },
    { kind: 'black_market', weight: (nextWaveInTheater >= 3 ? 2.1 : 1.55) + stage * 0.2 },
    { kind: 'ecm_storm', weight: 1.35 + (stage === 4 ? 1.1 : stage * 0.12) },
  ];
  const riskyPool = riskyCandidates.filter((entry) => entry.kind !== firstKind);

  const secondKind = pickWeighted(riskyPool, rng);
  return [CORRIDOR_SPECS[firstKind], CORRIDOR_SPECS[secondKind]];
}
