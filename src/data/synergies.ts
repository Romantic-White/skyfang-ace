import type { SynergyDef } from '../types';

export const SYNERGIES: SynergyDef[] = [
  {
    id: 'syn_swarm_link',
    code: 'LINK-01',
    name: '蜂群数据链',
    icon: 'wingman',
    requires: ['wingman_squad', 'multilock_array'],
    summary: '所有护航僚机接入主机相控阵火控网，主炮齐射与导弹发射同步联动。',
    effects: [
      '主机发动导弹齐射时，每架僚机同步发射微型追踪导弹',
      '僚机射击自动优先锁定高威胁与已标记目标',
    ],
  },
  {
    id: 'syn_thermal_emp',
    code: 'LINK-02',
    name: '炙热电磁风暴',
    icon: 'emp',
    requires: ['flare_blast', 'emp_pulse'],
    summary: '热焰抛洒与高压电容耦合，每次桶滚直接激发大范围电磁灼烧脉冲环。',
    effects: [
      '触发 360° 桶滚时释放大半径电磁冲击波清空周围弹幕',
      '范围内的敌机同时陷入火控瘫痪与持续高温灼烧',
    ],
  },
  {
    id: 'syn_du_detonation',
    code: 'LINK-03',
    name: '贫铀殉爆弹芯',
    icon: 'pierce',
    requires: ['railgun_pierce', 'tungsten_core'],
    summary: '高速穿甲弹芯在穿透装甲的瞬间发生二次动能殉爆，撕碎密集纵列与 Boss 节点。',
    effects: [
      '穿甲主炮打出暴击时触发二次高爆溅射伤害',
      '对重甲炮艇与 Boss 装甲部件造成额外破甲压制',
    ],
  },
  {
    id: 'syn_kinetic_arc',
    code: 'LINK-04',
    name: '动能偏导回流',
    icon: 'graze',
    requires: ['shield_overcharge', 'graze_capacitor'],
    summary: '偏导护盾将近身弹幕动能反向聚束，在极限擦弹瞬间自动电弧反击敌机。',
    effects: [
      '每次极限擦弹释放高压反击电弧自动锁定最近敌机',
      '电弧命中同时追加少量护盾充能与连击维持',
    ],
  },
  {
    id: 'syn_iron_dome',
    code: 'LINK-05',
    name: '铁穹反击矩阵',
    icon: 'ciws',
    requires: ['ciws_laser', 'salvo_expander'],
    summary: '近防激光拦截网与外挂复式弹架闭环联动，化被动防空为主动反杀。',
    effects: [
      'CIWS 每拦截敌方导弹或危险弹幕，自动反射高速微型追踪导弹',
      '反击导弹继承当前导弹伤害与爆破加成',
    ],
  },
  {
    id: 'syn_scorched_sky',
    code: 'LINK-06',
    name: '焦土空域封锁',
    icon: 'flame',
    requires: ['cluster_warhead', 'thermobaric_warhead'],
    summary: '集束破片与温压燃烧装药叠加，导弹爆点在空域留存高温燃爆云团。',
    effects: [
      '导弹命中后生成持续灼烧的高温燃爆区',
      '穿越燃爆区的敌机与无人机群持续承受高额燃烧伤害',
    ],
  },
  {
    id: 'syn_ghost_hunter',
    code: 'LINK-07',
    name: '幽灵处决协议',
    icon: 'stealth',
    requires: ['optical_camo', 'sniper_fcs'],
    summary: '隐身低特征巡航配合光电狙击标定，对高危目标实施致命一击。',
    effects: [
      '周期性锁定场上最高威胁目标并施加处决标定',
      '对被标定目标的主炮与导弹攻击触发 2.5 倍必爆伤害',
    ],
  },
  {
    id: 'syn_resonance_drive',
    code: 'LINK-08',
    name: '超频共振矩阵',
    icon: 'bolt',
    requires: ['overdrive_capacitor', 'oc_cannon'],
    summary: '军工超频总线与超载电容同步谐振，显著强化战术超载爆发与续航。',
    effects: [
      '战术超载持续时间大幅延长',
      '启动超载瞬间立即回复 35% 偏导护盾并重置导弹齐射冷却',
    ],
  },
  {
    id: 'syn_broadside_storm',
    code: 'LINK-09',
    name: '矢量弹幕风暴',
    icon: 'cannon',
    requires: ['vulcan_overdrive', 'flank_autocannon'],
    summary: '主炮转管增压与侧翼斜射吊舱形成交叉火网，压制正面与两翼整片空域。',
    effects: [
      '航炮齐射附加高速交错弹幕并额外提升穿甲能力',
      '侧翼副炮同步享受主炮暴击与增伤倍率',
    ],
  },
  {
    id: 'syn_field_logistics',
    code: 'LINK-10',
    name: '前线自愈后勤',
    icon: 'repair',
    requires: ['nanobot_hull', 'supply_beacon'],
    summary: '战地纳米修复与空投引导信标形成闭环后勤，以战养战保持满状态推进。',
    effects: [
      '击落精英旗舰或破坏 Boss 火力节点立即修复机身装甲',
      '同时在爆点额外掉出一枚战术超载能量核心',
    ],
  },
];

export function getActiveSynergies(upgradeCounts: Map<string, number>): SynergyDef[] {
  return SYNERGIES.filter(
    (syn) =>
      (upgradeCounts.get(syn.requires[0]) ?? 0) > 0 &&
      (upgradeCounts.get(syn.requires[1]) ?? 0) > 0,
  );
}
