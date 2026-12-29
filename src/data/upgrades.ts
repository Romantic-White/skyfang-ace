import type { UpgradeDef } from '../types';

export const AIRDROP_UPGRADES: UpgradeDef[] = [
  // =========================================================
  // 核心基础与高阶战术模块（保留原 10 个核心 ID 以兼容旧存档）
  // =========================================================
  {
    id: 'multilock_array',
    name: '相控阵多锁扩容',
    category: 'missile',
    rarity: 'tactical',
    maxStacks: 3,
    icon: 'radar',
    badges: ['锁定', '齐射'],
    description: '扩展相控阵通道，锁定上限 +2（封顶 12）并提升 22% 雷达扫频速度。',
    effects: ['多目标锁定上限 +2（最高 12 目标）', '雷达扫频速度 +22%'],
    synergyPartners: ['wingman_squad'],
    apexName: '全域相控阵觉醒',
    apexDesc: '锁定速率额外 +35%，每次齐射额外追加 2 枚追击导弹',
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
    icon: 'missile',
    badges: ['齐射', '锁定'],
    description: '追踪导弹换装集束破片装药，威力 +28%，命中产生大范围高爆溅射。',
    effects: ['追踪导弹伤害 +28%', '导弹爆炸半径 +28px，集束阶数 +1'],
    synergyPartners: ['thermobaric_warhead'],
    apexName: '集束子母弹觉醒',
    apexDesc: '主导弹引爆后二次分裂出 3 枚自动寻的子母微弹',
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
    icon: 'ciws',
    badges: ['近防拦截', '护盾'],
    description: '加装机载全自动近防激光塔，主动拦截逼近机身的敌方导弹与危险弹幕。',
    effects: ['近防激光拦截阶数 +1', '自动点杀近距威胁弹幕与来袭导弹'],
    synergyPartners: ['salvo_expander'],
    apexName: '双联近防觉醒',
    apexDesc: 'CIWS 升级为双目标并行激光拦截并附带反伤电弧',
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
    icon: 'wingman',
    badges: ['僚机', '主炮'],
    description: '增派 1 架自主索敌隐身无人僚机协同护航，持续以微型航炮压制视野内目标。',
    effects: ['编队僚机数量 +1（上限 4 架）', '僚机自主索敌并持续齐射掩护'],
    synergyPartners: ['multilock_array'],
    apexName: '蜂群编队觉醒',
    apexDesc: '全员僚机获得高能脉冲激光束，定期穿透扫射前排敌群',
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
    icon: 'flare',
    badges: ['热焰弹', '护盾'],
    description: '热焰弹诱偏导弹后触发高热爆震清扫周围弹幕，并缩短 12% 桶滚冷却。',
    effects: ['热焰爆震阶数 +1，灼伤近距敌机并清弹', '桶滚与热焰弹冷却 -12%'],
    synergyPartners: ['emp_pulse'],
    apexName: '凤凰火环觉醒',
    apexDesc: '桶滚抛洒瞬间展开大范围清弹火环并延长无敌窗口',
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
    icon: 'emp',
    badges: ['电磁脉冲', '护盾'],
    description: '周期释放电磁脉冲冲击波瘫痪敌机火控，护盾击破瞬间自动震散近身弹幕。',
    effects: ['电磁反制等级 +1，周期释放清弹脉冲', '破盾瞬间自动震散周围敌弹'],
    synergyPartners: ['flare_blast'],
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
    icon: 'pierce',
    badges: ['穿甲', '主炮'],
    description: '主炮升级为高初速穿甲动能弹，穿透敌机纵列与重型装甲节点，伤害 +24%。',
    effects: ['主炮穿甲层数 +1，贯穿纵列目标', '航炮基础伤害 +24%'],
    synergyPartners: ['tungsten_core'],
    apexName: '轨道贯穿觉醒',
    apexDesc: '主炮每第 5 轮自动发射超高速高能穿透轨炮箭弹',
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
    icon: 'cannon',
    badges: ['主炮', '暴击'],
    description: '航炮弹道额外增加 1 路齐射并提升 18% 射速，正面压制火力全面增强。',
    effects: ['航炮齐射弹道 +1 路（上限 6 路）', '航炮射速 +18%'],
    synergyPartners: ['flank_autocannon'],
    apexName: '狂暴转管觉醒',
    apexDesc: '连续命中叠加火控热机，最高额外 +30% 射速',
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
    icon: 'shield',
    badges: ['护盾', '擦弹'],
    description: '扩充 35 点偏导护盾并加速脱战回充，每次极限擦弹立即回复 5 点护盾。',
    effects: ['偏导护盾上限 +35，回充速率 +45%', '每次擦弹立即回复 +5 护盾'],
    synergyPartners: ['graze_capacitor'],
    apexName: '零延迟相控盾觉醒',
    apexDesc: '护盾回充启动延迟减半，满盾状态下主炮暴击率 +15%',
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
    icon: 'graze',
    badges: ['擦弹', '锁定'],
    description: '扩大擦弹感应场并大幅强化超载积蓄，同时小幅提升雷达扫频效率。',
    effects: ['擦弹感应半径 +14px，擦弹充能大幅加速', '雷达扫频速度 +15%'],
    synergyPartners: ['shield_overcharge'],
    apply: (s) => {
      s.grazeRadiusBonus += 14;
      s.grazeChargeBonus += 0.85;
      s.lockSpeed *= 1.15;
    },
  },

  // =========================================================
  // 新增 26 项深度战术 / 电子战 / 补给 / 黑市高危模块
  // =========================================================
  {
    id: 'thermobaric_warhead',
    name: '温压燃烧弹头',
    category: 'missile',
    rarity: 'tactical',
    maxStacks: 3,
    icon: 'flame',
    badges: ['燃烧', '齐射'],
    description: '导弹加装铝热温压装药，引爆后对目标附加持续高温灼烧并扩大爆伤半径。',
    effects: ['燃烧附伤阶数 +1，导弹伤害 +14%', '导弹爆炸半径 +14px'],
    synergyPartners: ['cluster_warhead'],
    apply: (s) => {
      s.incendiaryLevel += 1;
      s.missileDamage *= 1.14;
      s.missileBlastRadius += 14;
    },
  },
  {
    id: 'flank_autocannon',
    name: '侧翼斜射航炮吊舱',
    category: 'weapon',
    rarity: 'tactical',
    maxStacks: 2,
    icon: 'crosshair',
    badges: ['主炮'],
    description: '在机翼外挂一对大仰角斜射副炮，自动覆盖左右两翼死角并提升整体射速。',
    effects: ['外挂侧翼斜射副炮 +1 组（最高 2 组）', '主炮综合射速 +8%'],
    synergyPartners: ['vulcan_overdrive'],
    apply: (s) => {
      s.flankCannons = Math.min(2, s.flankCannons + 1);
      s.cannonRate *= 1.08;
    },
  },
  {
    id: 'sniper_fcs',
    name: '狙击火控处决系统',
    category: 'weapon',
    rarity: 'ace',
    maxStacks: 2,
    icon: 'crosshair',
    badges: ['暴击', '锁定'],
    description: '精密光学火控持续标定敌机薄弱点，大幅提高暴击率与暴击倍率并解锁处决标记。',
    effects: ['高危目标处决标记阶数 +1', '暴击率 +10%，暴击倍率 +25%'],
    synergyPartners: ['optical_camo'],
    apply: (s) => {
      s.executeMarkLevel += 1;
      s.critChance = Math.min(0.9, s.critChance + 0.1);
      s.critMultiplier += 0.25;
    },
  },
  {
    id: 'optical_camo',
    name: '自适应光学迷彩',
    category: 'ew',
    rarity: 'ace',
    maxStacks: 2,
    icon: 'stealth',
    badges: ['隐身', '电子战'],
    description: '机身蒙皮激活光学相位偏折，获得 14% 弹幕相位闪避几率并拓宽擦弹窗口。',
    effects: ['受击相位闪避几率 +14%（上限 45%）', '擦弹感应半径 +10px'],
    synergyPartners: ['sniper_fcs'],
    apply: (s) => {
      s.stealthDodgeChance = Math.min(0.45, s.stealthDodgeChance + 0.14);
      s.grazeRadiusBonus += 10;
    },
  },
  {
    id: 'nanobot_hull',
    name: '纳米装甲自愈涂层',
    category: 'defense',
    rarity: 'tactical',
    maxStacks: 3,
    icon: 'repair',
    badges: ['装甲', '补给'],
    description: '机身注入自修复纳米结构胶，每结束一个波次自动修复 18 点受损装甲。',
    effects: ['每波次结束自动修复 +18 装甲', '机身结构装甲上限 +16'],
    synergyPartners: ['supply_beacon'],
    apply: (s) => {
      s.nanobotHealPerWave += 18;
      s.maxHull += 16;
    },
  },
  {
    id: 'supply_beacon',
    name: '战地空投补给信标',
    category: 'drone',
    rarity: 'tactical',
    maxStacks: 2,
    icon: 'supply',
    badges: ['补给', '僚机'],
    description: '向运输编队广播战地引导信标，大幅提高击毁敌机后的补给掉率与磁吸回收范围。',
    effects: ['战地补给掉落倍率 +35%', '补给磁吸回收半径 +65px'],
    synergyPartners: ['nanobot_hull'],
    apply: (s) => {
      s.supplyDropMult *= 1.35;
      s.supplyMagnetRadius += 65;
    },
  },
  {
    id: 'ew_dampener',
    name: '电子战减速立场',
    category: 'ew',
    rarity: 'tactical',
    maxStacks: 3,
    icon: 'emp',
    badges: ['电子战', '护盾'],
    description: '以战机为中心释放定向电磁阻尼场，持续压低进入范围内敌方弹幕的飞行速度。',
    effects: ['电子减速立场半径 +75px', '抗电子阻塞能力 +25%'],
    apply: (s) => {
      s.ewSlowRadius += 75;
      s.ewJamResist = Math.min(1, s.ewJamResist + 0.25);
    },
  },
  {
    id: 'eccm_suite',
    name: '反电子干扰套件 ECCM',
    category: 'ew',
    rarity: 'standard',
    maxStacks: 2,
    icon: 'radar',
    badges: ['电子战', '锁定'],
    description: '加装跳频抗干扰滤波阵列，大幅削弱敌方电子战机干扰并加速雷达锁定。',
    effects: ['电子干扰抗性 +50%，雷达扫频 +20%', '多目标锁定上限 +1'],
    apply: (s) => {
      s.ewJamResist = Math.min(1, s.ewJamResist + 0.5);
      s.lockSpeed *= 1.2;
      s.maxLocks = Math.min(12, s.maxLocks + 1);
    },
  },
  {
    id: 'overdrive_capacitor',
    name: '战术超载电容扩容',
    category: 'ew',
    rarity: 'ace',
    maxStacks: 3,
    icon: 'bolt',
    badges: ['超频', '电子战'],
    description: '升级座机高能超导电容，显著延长专属战术超载持续时间并提升 24% 充能效率。',
    effects: ['战术超载持续时间 +1.6s', '全途径超载充能效率 +24%'],
    synergyPartners: ['oc_cannon'],
    apply: (s) => {
      s.overdriveDuration += 1.6;
      s.overdriveChargeMult *= 1.24;
    },
  },
  {
    id: 'salvo_expander',
    name: '外挂复式导弹弹架',
    category: 'missile',
    rarity: 'tactical',
    maxStacks: 3,
    icon: 'missile',
    badges: ['齐射', '锁定'],
    description: '机腹加装复式复合挂架，每次导弹齐射额外追加 2 枚伴随追踪弹并加速锁定。',
    effects: ['每次齐射额外发射 +2 枚追踪导弹', '雷达扫频速率 +12%'],
    synergyPartners: ['ciws_laser'],
    apply: (s) => {
      s.missileSalvoBonus += 2;
      s.lockSpeed *= 1.12;
    },
  },
  {
    id: 'tungsten_core',
    name: '贫铀钨合金穿甲弹芯',
    category: 'weapon',
    rarity: 'standard',
    maxStacks: 3,
    icon: 'pierce',
    badges: ['穿甲', '暴击'],
    description: '航炮弹链换装高密度贫铀弹芯，直接拔升主炮单发毁伤与会心一击伤害。',
    effects: ['航炮伤害 +20%', '暴击伤害倍率 +18%'],
    synergyPartners: ['railgun_pierce'],
    apply: (s) => {
      s.cannonDamage *= 1.2;
      s.critMultiplier += 0.18;
    },
  },
  {
    id: 'reactive_armor',
    name: '复合爆炸反应装甲',
    category: 'defense',
    rarity: 'standard',
    maxStacks: 3,
    icon: 'armor',
    badges: ['装甲'],
    description: '在机身关键部位贴装轻质复合反应装甲，增加 28 点结构上限并提供常驻减伤。',
    effects: ['机身装甲上限 +28', '受到的所有直接伤害降低 9%（上限 45%）'],
    apply: (s) => {
      s.maxHull += 28;
      s.damageReduction = Math.min(0.45, s.damageReduction + 0.09);
    },
  },
  {
    id: 'drone_overclock',
    name: '僚机火控数据链增压',
    category: 'drone',
    rarity: 'tactical',
    maxStacks: 3,
    icon: 'wingman',
    badges: ['僚机', '主炮'],
    description: '升级无人僚机实时算力与火控输出；若当前尚未编组僚机，则立即补配 1 架侦察僚机。',
    effects: ['僚机全武器伤害 +38%', '未编组僚机时自动增派 1 架并提升主机射速 6%'],
    apply: (s) => {
      s.wingmanDamageMult *= 1.38;
      if (s.wingmanCount === 0) {
        s.wingmanCount = 1;
      }
      s.cannonRate *= 1.06;
    },
  },
  {
    id: 'kinetic_siphon',
    name: '动能护盾汲取模块',
    category: 'defense',
    rarity: 'tactical',
    maxStacks: 2,
    icon: 'graze',
    badges: ['擦弹', '护盾'],
    description: '将近距掠过机体的弹幕动能转化为护盾能量，强化擦弹回复与脱战回充速度。',
    effects: ['每次擦弹额外回复 +8 偏导护盾', '擦弹超载充能 +45%，护盾回充速率 +20%'],
    apply: (s) => {
      s.grazeShieldRestore += 8;
      s.grazeChargeBonus += 0.45;
      s.shieldRegenRate *= 1.2;
    },
  },
  {
    id: 'afterburner_tune',
    name: '矢量加力推力调校',
    category: 'weapon',
    rarity: 'standard',
    maxStacks: 3,
    icon: 'jet',
    badges: ['擦弹', '热焰弹'],
    description: '重新标定涡扇发动机加力曲线，全面改善巡航航速、侧倾响应与桶滚周转。',
    effects: ['战机机动航速 +12%（上限 620）', '擦弹半径 +8px，桶滚冷却 -8%'],
    apply: (s) => {
      s.moveSpeed = Math.min(620, s.moveSpeed * 1.12);
      s.grazeRadiusBonus += 8;
      s.flareCooldown = Math.max(1.8, s.flareCooldown * 0.92);
    },
  },
  {
    id: 'dual_flare_pod',
    name: '双联快装热焰弹舱',
    category: 'defense',
    rarity: 'standard',
    maxStacks: 3,
    icon: 'flare',
    badges: ['热焰弹'],
    description: '机尾增设双联高速抛洒舱，显著压缩桶滚冷却并强化热焰清弹冲击。',
    effects: ['桶滚与热焰弹冷却 -18%', '热焰爆震等级 +1'],
    apply: (s) => {
      s.flareCooldown = Math.max(1.6, s.flareCooldown * 0.82);
      s.flareBlastLevel += 1;
    },
  },
  {
    id: 'chaff_curtain',
    name: '箔条电子干扰幕',
    category: 'ew',
    rarity: 'standard',
    maxStacks: 2,
    icon: 'stealth',
    badges: ['电子战', '隐身'],
    description: '持续播撒微米级铝箔干扰幕，提供 8% 闪避概率、扩展减速场并提前触发护盾回充。',
    effects: ['相位闪避 +8%，电子减速半径 +45px', '护盾脱战回充延迟 -15%'],
    apply: (s) => {
      s.stealthDodgeChance = Math.min(0.45, s.stealthDodgeChance + 0.08);
      s.ewSlowRadius += 45;
      s.shieldRegenDelay = Math.max(1.2, s.shieldRegenDelay * 0.85);
    },
  },
  {
    id: 'micro_ciws',
    name: '近防拦截速射模组',
    category: 'defense',
    rarity: 'tactical',
    maxStacks: 2,
    icon: 'ciws',
    badges: ['近防拦截', '装甲'],
    description: '压缩近防激光冷却周期并加固机背炮塔防盾，强化点防拦截密度与常驻减伤。',
    effects: ['近防激光拦截等级 +1', '常驻全伤害减免 +5%'],
    apply: (s) => {
      s.ciwsLevel += 1;
      s.damageReduction = Math.min(0.45, s.damageReduction + 0.05);
    },
  },
  {
    id: 'target_designator',
    name: '激光火控指示吊舱',
    category: 'missile',
    rarity: 'standard',
    maxStacks: 3,
    icon: 'laser',
    badges: ['锁定', '暴击'],
    description: '光电吊舱为全武器提供实时测距校准，显著提升扫频速度并额外增加暴击率。',
    effects: ['雷达扫频速度 +26%', '全武器暴击率 +7%'],
    apply: (s) => {
      s.lockSpeed *= 1.26;
      s.critChance = Math.min(0.9, s.critChance + 0.07);
    },
  },
  {
    id: 'plasma_injector',
    name: '高温电浆弹链供弹器',
    category: 'weapon',
    rarity: 'ace',
    maxStacks: 2,
    icon: 'flame',
    badges: ['主炮', '燃烧'],
    description: '航炮弹丸出膛瞬间裹覆电浆热层，同步强化伤害、射速与高温灼烧叠层。',
    effects: ['航炮伤害 +18%，射速 +16%', '燃烧附伤等级 +1'],
    apply: (s) => {
      s.cannonDamage *= 1.18;
      s.cannonRate *= 1.16;
      s.incendiaryLevel += 1;
    },
  },
  {
    id: 'aegis_capacitor',
    name: '神盾高能护盾电容',
    category: 'defense',
    rarity: 'ace',
    maxStacks: 2,
    icon: 'shield',
    badges: ['护盾'],
    description: '换装军规高压偏导电容库，大幅拔高护盾总量并缩短受击后的回充启动时间。',
    effects: ['偏导护盾上限 +55，回充速率 +35%', '脱战回充启动延迟 -20%'],
    apply: (s) => {
      s.maxShield += 55;
      s.shieldRegenRate *= 1.35;
      s.shieldRegenDelay = Math.max(1.2, s.shieldRegenDelay * 0.8);
    },
  },
  {
    id: 'recon_datalink',
    name: '战区侦察加密数据链',
    category: 'drone',
    rarity: 'standard',
    maxStacks: 2,
    icon: 'supply',
    badges: ['补给', '锁定'],
    description: '接入联队实时战损评估链路，扩大补给回收范围、提速锁定并提高本局战功结算。',
    effects: ['本局功勋结算 +20%，雷达扫频 +15%', '战地补给吸附半径 +50px'],
    apply: (s) => {
      s.meritMult *= 1.2;
      s.lockSpeed *= 1.15;
      s.supplyMagnetRadius += 50;
    },
  },
  {
    id: 'bm_glass_cannon',
    name: '黑市：拆甲强攻核心',
    category: 'blackmarket',
    rarity: 'blackmarket',
    maxStacks: 2,
    icon: 'skull',
    badges: ['黑市', '主炮'],
    description: '拆除机身 35% 防护装甲换取无限制火控解禁，主炮与导弹伤害暴涨 60%。',
    effects: ['主炮与导弹伤害 +60%', '代价：机身结构装甲上限 -35%'],
    apply: (s) => {
      s.glassCannonStacks += 1;
      s.cannonDamage *= 1.6;
      s.missileDamage *= 1.6;
      s.maxHull = Math.max(40, Math.round(s.maxHull * 0.65));
    },
  },
  {
    id: 'bm_overheat_loader',
    name: '黑市：极限导弹装填器',
    category: 'blackmarket',
    rarity: 'blackmarket',
    maxStacks: 2,
    icon: 'warning',
    badges: ['黑市', '齐射'],
    description: '绕过弹仓过热保护，导弹伤害 +55% 且每次齐射多发 2 枚，代价是护盾回充显著延后。',
    effects: ['导弹伤害 +55%，单次齐射额外 +2 枚', '代价：护盾脱战回充延迟 +1.2s'],
    apply: (s) => {
      s.missileDamage *= 1.55;
      s.missileSalvoBonus += 2;
      s.shieldRegenDelay += 1.2;
    },
  },
  {
    id: 'bm_merit_transponder',
    name: '黑市：公开悬赏应答机',
    category: 'blackmarket',
    rarity: 'blackmarket',
    maxStacks: 2,
    icon: 'trophy',
    badges: ['黑市', '补给'],
    description: '向敌方明码广播自身坐标以换取高额赏金：本局功勋 +50%、补给掉率 +40%，但护盾削减 15%。',
    effects: ['本局功勋 +50%，补给掉率 +40%', '代价：偏导护盾上限 -15%'],
    apply: (s) => {
      s.meritMult *= 1.5;
      s.supplyDropMult *= 1.4;
      s.maxShield = Math.max(30, Math.round(s.maxShield * 0.85));
    },
  },
  {
    id: 'bm_berserk_reactor',
    name: '黑市：狂暴超载反应堆',
    category: 'blackmarket',
    rarity: 'blackmarket',
    maxStacks: 2,
    icon: 'bolt',
    badges: ['黑市', '超频'],
    description: '将部分护盾电容硬改直连武器总线，射速与超载充能暴增 35%、暴击 +12%，但护盾上限削减 28%。',
    effects: ['主炮射速 +35%，超载充能 +35%，暴击 +12%', '代价：偏导护盾上限 -28%'],
    apply: (s) => {
      s.cannonRate *= 1.35;
      s.overdriveChargeMult *= 1.35;
      s.critChance = Math.min(0.9, s.critChance + 0.12);
      s.maxShield = Math.max(30, Math.round(s.maxShield * 0.72));
    },
  },

  // =========================================================
  // 6 项不封顶「无限军工超频」模块
  // =========================================================
  {
    id: 'oc_cannon',
    name: '无限超频·火控增压',
    category: 'overclock',
    rarity: 'overclock',
    maxStacks: 0,
    icon: 'overclock',
    badges: ['超频', '主炮'],
    description: '不封顶军工超频：航炮全段伤害永久 +15%，射速 +6%。',
    effects: ['不封顶无限叠层', '航炮伤害 +15%，射速 +6%'],
    synergyPartners: ['overdrive_capacitor'],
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
    icon: 'overclock',
    badges: ['超频', '齐射'],
    description: '不封顶军工超频：追踪导弹威力永久 +18%，爆炸半径扩大 8px。',
    effects: ['不封顶无限叠层', '追踪导弹伤害 +18%，爆炸半径 +8px'],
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
    icon: 'overclock',
    badges: ['超频', '护盾'],
    description: '不封顶军工超频：护盾上限 +22、装甲上限 +15，并加速 10% 护盾回充。',
    effects: ['不封顶无限叠层', '护盾 +22、装甲 +15，护盾回充 +10%'],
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
    icon: 'overclock',
    badges: ['超频', '锁定'],
    description: '不封顶军工超频：雷达扫频速率 +18%，战机机动航速 +6%。',
    effects: ['不封顶无限叠层', '雷达扫频速率 +18%，航速 +6%'],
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
    icon: 'overclock',
    badges: ['超频', '暴击'],
    description: '不封顶军工超频：暴击几率 +9%（上限 88%），暴击伤害倍率 +20%。',
    effects: ['不封顶无限叠层', '暴击率 +9%，暴击倍率 +20%'],
    apply: (s) => {
      s.critChance = Math.min(0.88, s.critChance + 0.09);
      s.critMultiplier += 0.2;
      s.overclockCount += 1;
    },
  },
  {
    id: 'oc_overdrive',
    name: '无限超频·核心共振',
    category: 'overclock',
    rarity: 'overclock',
    maxStacks: 0,
    icon: 'overclock',
    badges: ['超频', '电子战'],
    description: '不封顶军工超频：战术超载持续时长 +0.9s，充能效率 +16%，航速小幅提升。',
    effects: ['不封顶无限叠层', '超载时长 +0.9s，充能效率 +16%，航速 +4%'],
    apply: (s) => {
      s.overdriveDuration += 0.9;
      s.overdriveChargeMult *= 1.16;
      s.moveSpeed = Math.min(640, s.moveSpeed * 1.04);
      s.overclockCount += 1;
    },
  },

  // =========================================================
  // v2.0 外挂武器 / 战技评级 / 消弹晶簇 / 直连总线模块
  // =========================================================
  {
    id: 'sp_hardpoint_amp',
    name: '外挂弹架增压器',
    category: 'missile',
    rarity: 'tactical',
    maxStacks: 3,
    icon: 'missile',
    badges: ['外挂', '齐射'],
    description: '强化机翼重型外挂供电总线与装填驱动，显著提高特殊外挂伤害并缩短齐射间隔。',
    effects: ['特殊外挂武器伤害 +24%', '特殊外挂齐射冷却 -12%'],
    apply: (s) => {
      s.spWeaponDamageBonus += 0.24;
      s.spWeaponCooldownMult *= 0.88;
    },
  },
  {
    id: 'style_telemetry',
    name: '王牌战技遥测仪',
    category: 'weapon',
    rarity: 'tactical',
    maxStacks: 2,
    icon: 'star',
    badges: ['暴击', '超频'],
    description: '实时解算高机动截击与擦弹战技遥测数据，大幅加速风格评级攀升并提升会心率。',
    effects: ['战技风格点数获取速率 +35%', '全武器暴击率 +6%（上限 90%）'],
    apply: (s) => {
      s.styleGainMult += 0.35;
      s.critChance = Math.min(0.9, s.critChance + 0.06);
    },
  },
  {
    id: 'shard_harvester',
    name: '消弹晶簇捕收器',
    category: 'ew',
    rarity: 'ace',
    maxStacks: 2,
    icon: 'bolt',
    badges: ['电子战', '补给'],
    description: '加装机腹电磁晶簇捕收线圈，放大清弹转化晶簇收益并大幅扩宽全向磁吸半径。',
    effects: ['消弹晶簇收益 +55%', '战地补给与晶簇吸附半径 +50px'],
    apply: (s) => {
      s.cancelShardMult += 0.55;
      s.supplyMagnetRadius += 50;
    },
  },
  {
    id: 'apex_accelerator',
    name: '军工模块直连总线',
    category: 'ew',
    rarity: 'ace',
    maxStacks: 1,
    icon: 'overclock',
    badges: ['外挂', '觉醒'],
    description: '绕过常规航电中继建立直连军工总线，同步抬升特殊外挂出力、超载充能与战功结算。',
    effects: ['特殊外挂武器伤害 +18%', '超载充能效率 +25%，本局功勋结算 +18%'],
    apply: (s) => {
      s.spWeaponDamageBonus += 0.18;
      s.overdriveChargeMult += 0.25;
      s.meritMult += 0.18;
    },
  },
];
