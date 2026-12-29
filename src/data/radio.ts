import type { AwacsMessage } from '../types';

export interface RadioLine {
  sender: string;
  channel: string;
  text: string;
  level: AwacsMessage['level'];
}

export const RADIO_CATALOG: Record<string, Record<string, RadioLine[]>> = {
  sortie_start: {
    j20: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: 'SKY-01 威龙离地确认。隐身构型正常，相控阵进入全域扫频，准许自由开火。',
        level: 'ace',
      },
      {
        sender: '地勤整备',
        channel: 'CH-02 塔台放行',
        text: '威龙加力点火稳定，内置弹仓自检全绿。祝你返航时机身漆面完好。',
        level: 'info',
      },
    ],
    su35: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: 'SKY-02 侧卫升空。矢量喷口联调完成，近距格斗权已下放。',
        level: 'ace',
      },
    ],
    f22: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: 'SKY-03 猛禽切入超音速巡航。穿甲电磁弹链供弹就绪，直指敌军纵深。',
        level: 'ace',
      },
    ],
    b21: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: 'SKY-04 幽灵携双无人僚机离场。战略弹仓保险已解除，保持护航队形。',
        level: 'ace',
      },
    ],
    j35: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: 'SKY-05 鹘鹰电磁弹射成功。舰载电子压制场在线，准备切入干扰空域。',
        level: 'ace',
      },
    ],
    f15ex: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: 'SKY-06 攻击鹰满载离地。全部保形挂架通电完毕，九目标齐射火控待命。',
        level: 'ace',
      },
    ],
    yf23: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: 'SKY-07 黑寡妇进入隐蔽航线。雷达回波近乎归零，双联相干激光充能完成。',
        level: 'ace',
      },
    ],
    adfx01: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: 'SKY-00 天穹原型机核准出击。机背 TLS 战术激光电容就绪，全域防空移交你接管。',
        level: 'ace',
      },
    ],
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '战术数据链已同步。敌方先遣编队正在接近识别区，各武器系统解锁。',
        level: 'info',
      },
      {
        sender: '地勤整备',
        channel: 'CH-02 塔台放行',
        text: '起落架收拢完毕，空域清空。后勤空投机已在高空待命支援。',
        level: 'info',
      },
    ],
  },

  theater_enter: {
    ocean: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '进入战区 1「远洋航母截击」，高度 FL240。注意锋面雷暴气流，击溃海神舰队护航网。',
        level: 'info',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 舰队通联',
        text: '第一岛链雷达站已标定敌浮空护航编队方位，空中截击拜托了。',
        level: 'info',
      },
    ],
    canyon: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '进入战区 2「赤霞峡谷突袭」，高度 FL140。峡谷风切变强烈，警戒低空巡航弹与赤狐双机。',
        level: 'warn',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 侦察连',
        text: '地面观测哨确认赤狐王牌编队正在赤岩走廊上空盘旋，保持高度警觉。',
        level: 'warn',
      },
    ],
    arctic: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '进入战区 3「极昼雪峰防线」，外部气温零下 46°C。前方出现护盾无人机与重装炮艇。',
        level: 'info',
      },
      {
        sender: '地勤整备',
        channel: 'CH-02 机务频道',
        text: '进气道防冰加温已切入自动挡，高空暴雪会降低肉眼视距，紧盯雷达回波。',
        level: 'info',
      },
    ],
    desert: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '进入战区 4「沙暴炼油走廊」。高空沙尘遮蔽明显，敌军重炮艇与导弹走廊正在合围。',
        level: 'warn',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 装甲营',
        text: '炼油干线上空炮火封锁极密，帮我们敲掉「蝎尾狮」就能打通补给线！',
        level: 'info',
      },
    ],
    nightcity: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 电子告警',
        text: '进入战区 5「暗夜海岸防空圈」。检测到高强度全频电子压制，优先清除干扰机与隐身突击机。',
        level: 'alert',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 海岸哨所',
        text: '沿岸雷达几乎全盲，全靠你机载相控阵撕开夜枭的电子封锁了。',
        level: 'warn',
      },
    ],
    stratosphere: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '高度突破 FL620，进入最终战区「平流层轨道天穹」。空天母舰「苍穹霸主」就在正前方。',
        level: 'ace',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 联队指挥',
        text: '这是最后一道防线。全联队雷达为你锁定轨道高度，击落苍穹霸主，结束这场战争。',
        level: 'ace',
      },
    ],
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '已切入新战区空域，敌方防空波次正在集结，准备接敌。',
        level: 'info',
      },
    ],
  },

  wave_formation: {
    chevron: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '12 点方向发现楔形截击编队高速俯冲，相控阵多锁齐射可一轮压制。',
        level: 'info',
      },
    ],
    pincer: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '左右两翼同时出现敌机包抄信号，敌方正在展开钳形突袭，注意防备侧翼交叉火力。',
        level: 'warn',
      },
    ],
    aegis: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '重型轰炸编队携带神盾护卫机进场，先点掉护盾无人机再集火本体。',
        level: 'warn',
      },
    ],
    swarm: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 雷达告警',
        text: '密集低特征回波涌入！微型无人机蜂群压境，保持横向机动清扫航线。',
        level: 'warn',
      },
    ],
    ew_raid: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 电子告警',
        text: '黑噪电子战机正掩护隐身突击机潜入，优先击毁干扰源恢复锁定速率！',
        level: 'alert',
      },
    ],
    cruise: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 导弹告警',
        text: '超音速巡航导弹走廊来袭！紧盯红色弹道预警线，横向撤离直击航道。',
        level: 'alert',
      },
    ],
    elite: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '高能回波确认！敌方中队指挥旗舰率护卫编队亲临督战，集中火力将其击坠。',
        level: 'alert',
      },
    ],
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '新一波敌方空中编队进入交战空域，雷达扫频就绪。',
        level: 'info',
      },
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '敌军增援波次抵达拦截线，保持机动节奏并注意回收战地补给。',
        level: 'info',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 联队内通',
        text: '长机，敌方二梯队切入高度一致，可以趁编队展开前先手多锁齐射。',
        level: 'info',
      },
    ],
  },

  boss_intro: {
    poseidon: [
      {
        sender: '海神号舰桥',
        channel: 'CH-07 敌方明码',
        text: '检测到单机闯入第一岛链。全舰近防炮塔解脱保险，把它按回海平面以下。',
        level: 'enemy',
      },
    ],
    redfox_duo: [
      {
        sender: '赤狐长机',
        channel: 'CH-07 敌方明码',
        text: '总算遇上能跟上节奏的对手。二号机，拉高翼尖占位，交叉剪刀机动准备。',
        level: 'enemy',
      },
    ],
    beluga_fortress: [
      {
        sender: '白鲸指挥室',
        channel: 'CH-07 敌方明码',
        text: '极地识别区入侵确认。蜂群弹射舱开启，右舷轨道炮充能至满载。',
        level: 'enemy',
      },
    ],
    manticore: [
      {
        sender: '蝎尾狮火控',
        channel: 'CH-07 敌方明码',
        text: '炼油干线上空禁飞。高炮弹链装填完毕，用破片火网锁死它的航路。',
        level: 'enemy',
      },
    ],
    night_owl: [
      {
        sender: '夜枭电子战官',
        channel: 'CH-07 敌方明码',
        text: '已截获入侵战机火控频段。全频阻塞波束发射，在雷达盲区里解决它。',
        level: 'enemy',
      },
    ],
    sky_sovereign: [
      {
        sender: '天穹中枢',
        channel: 'CH-07 敌方明码',
        text: '近空间最高戒备启动。四座主武装阵列展开，准备对入侵单机执行轨道清除。',
        level: 'enemy',
      },
    ],
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 最高告警',
        text: '超大型高危目标切入主空域！优先锁定并拆解外翼火力节点。',
        level: 'alert',
      },
    ],
  },

  boss_phase: {
    poseidon_p2: [
      {
        sender: '海神号舰桥',
        channel: 'CH-07 敌方明码',
        text: '护航防空网被撕破！主反应核心切入过载供电，扇形炮火覆盖全空域！',
        level: 'enemy',
      },
    ],
    redfox_duo_p2: [
      {
        sender: '赤狐长机',
        channel: 'CH-07 敌方明码',
        text: '好身手！二号机，解除加力限幅，齐射追踪导弹彻底压垮它！',
        level: 'enemy',
      },
    ],
    beluga_fortress_p2: [
      {
        sender: '白鲸指挥室',
        channel: 'CH-07 敌方明码',
        text: '外挂装甲损毁超限，冰核反应炉进入紧急增压，全炮门齐射！',
        level: 'enemy',
      },
    ],
    manticore_p2: [
      {
        sender: '蝎尾狮火控',
        channel: 'CH-07 敌方明码',
        text: '翼下吊舱中弹起火！切入无间隔扫射模式，把剩余火箭一次倾空！',
        level: 'enemy',
      },
    ],
    night_owl_p2: [
      {
        sender: '夜枭电子战官',
        channel: 'CH-07 敌方明码',
        text: '干扰桅杆过载！全部电容并入机首光学激光，执行定向灼毁！',
        level: 'enemy',
      },
    ],
    sky_sovereign_p2: [
      {
        sender: '天穹中枢',
        channel: 'CH-07 敌方明码',
        text: '完整度跌破 68%。解除轨道导弹与粒子棱镜限制，转入二阶段饱和压制。',
        level: 'enemy',
      },
    ],
    sky_sovereign_p3: [
      {
        sender: '天穹中枢',
        channel: 'CH-07 敌方明码',
        text: '警报——舰体临近解体！量子主核心启动轨道光束，执行焦土清除协议！',
        level: 'enemy',
      },
    ],
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 雷达告警',
        text: '目标能源读数骤增，已转入高烈度反扑阶段，立刻拉开规避裕度！',
        level: 'alert',
      },
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 雷达告警',
        text: '敌旗舰武装过载，弹幕密度大幅上升，注意保留桶滚与超载时机。',
        level: 'alert',
      },
    ],
  },

  supply_incoming: {
    default: [
      {
        sender: '地勤整备',
        channel: 'CH-03 后勤空投',
        text: '战术空投仓已脱离运输机，模块选装清单同步至座舱平显，请尽快确认。',
        level: 'info',
      },
      {
        sender: 'AWACS 天眼',
        channel: 'CH-03 后勤空投',
        text: '空域暂清，后勤机投下三选以上战术改装套件，完成换装后立即推进下一波。',
        level: 'info',
      },
      {
        sender: '地勤整备',
        channel: 'CH-03 后勤空投',
        text: '战地补给运输机正从侧翼横穿空域，击毁可夺取敌方修复与超载核心！',
        level: 'ace',
      },
    ],
  },

  synergy_online: {
    syn_swarm_link: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '协同协议「蜂群数据链」握手成功！所有护航僚机已接入主机导弹齐射火控。',
        level: 'synergy',
      },
    ],
    syn_thermal_emp: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '协同协议「炙热电磁风暴」在线！桶滚抛洒将同步激发大范围电磁灼烧脉冲。',
        level: 'synergy',
      },
    ],
    syn_du_detonation: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '协同协议「贫铀殉爆弹芯」已激活！穿甲暴击将触发二次高爆破片溅射。',
        level: 'synergy',
      },
    ],
    syn_kinetic_arc: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '协同协议「动能偏导回流」接通！极限擦弹将自动释放高压反击电弧。',
        level: 'synergy',
      },
    ],
    syn_iron_dome: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '协同协议「铁穹反击矩阵」上线！CIWS 拦截敌弹后将自动回敬高速追踪导弹。',
        level: 'synergy',
      },
    ],
    syn_scorched_sky: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '协同协议「焦土空域封锁」激活！导弹爆点将留存持续高温燃爆云。',
        level: 'synergy',
      },
    ],
    syn_ghost_hunter: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '协同协议「幽灵处决协议」激活！高危目标将被周期标定并承受 2.5 倍必爆打击。',
        level: 'synergy',
      },
    ],
    syn_resonance_drive: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '协同协议「超频共振矩阵」同步！开启超载瞬间立即回充护盾并重置齐射冷却。',
        level: 'synergy',
      },
    ],
    syn_broadside_storm: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '协同协议「矢量弹幕风暴」在线！主炮与侧翼斜射吊舱已合成穿甲交叉火网。',
        level: 'synergy',
      },
    ],
    syn_field_logistics: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '协同协议「前线自愈后勤」上线！击毁精英或 Boss 节点将即刻回血并掉出超载核。',
        level: 'synergy',
      },
    ],
    default: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '双模块数据链耦合完成，高级战术协同协议现已正式上线！',
        level: 'synergy',
      },
    ],
  },

  overdrive: {
    phantom_salvo: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '威龙「幻影饱和齐射」启动！锁定通道倍增，倾泻全部内置导弹！',
        level: 'ace',
      },
    ],
    cobra_frenzy: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '侧卫「眼镜蛇机动狂潮」接管推力！高射速机炮与爆震热焰已就位！',
        level: 'ace',
      },
    ],
    rail_sweep: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '猛禽「电磁穿甲清场」满载！高能穿甲箭弹已解禁，贯通敌阵！',
        level: 'ace',
      },
    ],
    carpet_barrage: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '幽灵「战略地毯齐射」开启！弹仓全开，执行全空域集束覆盖！',
        level: 'ace',
      },
    ],
    ew_domain: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '鹘鹰「全域电子压制场」展开！敌方弹幕与火控已陷入强制迟滞！',
        level: 'ace',
      },
    ],
    missile_storm: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '攻击鹰「苍穹导弹暴雨」点火！外挂弹架连发射击，清空视野目标！',
        level: 'ace',
      },
    ],
    ghost_bullet_time: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '黑寡妇「幽灵子弹时间」切入！敌机动作缓滞，双联激光转入必爆穿刺！',
        level: 'ace',
      },
    ],
    tls_judgment: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '天穹「战术激光天罚 TLS」全功率输出！高能主光束贯通空域！',
        level: 'ace',
      },
    ],
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '战术超载核心满载释放！武器出力已突破限幅，抓紧窗口压制！',
        level: 'ace',
      },
    ],
  },

  low_hull: {
    default: [
      {
        sender: '地勤整备',
        channel: 'CH-12 损管告警',
        text: '警告：机身结构完整度低于 30%！立刻使用桶滚脱战并优先回收战地修复箱！',
        level: 'alert',
      },
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 损管告警',
        text: '座机装甲逼近临界线，切勿硬吃散射火网，等待偏导护盾恢复后再拉近距离！',
        level: 'alert',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 联队内通',
        text: '机身尾部冒烟了！稳住拉升姿态，别把机头撞进交叉弹幕里！',
        level: 'warn',
      },
    ],
  },

  combo_milestone: {
    '50': [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '50 连击达成！敌方先遣中队阵型已被彻底打散，保持压迫节奏！',
        level: 'ace',
      },
    ],
    '100': [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '100 连击确认！联队雷达屏幕上的敌方光点正在成片消失，顶级空优表现！',
        level: 'ace',
      },
    ],
    '200': [
      {
        sender: '友军电台',
        channel: 'CH-09 联队内通',
        text: '200 连击不断档！敌方指挥频道全在喊撤退，这就是王牌飞行员的压制力！',
        level: 'ace',
      },
    ],
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '连击倍率持续攀升，火控节奏极为精准，继续保持！',
        level: 'ace',
      },
    ],
  },

  flawless_boss: {
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '难以置信——零战损击毁战区主战旗舰！黑匣子已标记无伤击坠认证！',
        level: 'ace',
      },
      {
        sender: '地勤整备',
        channel: 'CH-02 机务频道',
        text: '涂装连一道擦痕都没有，这趟返航我们连钣金都不用敲了！',
        level: 'ace',
      },
    ],
  },

  daily_start: {
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 联合简报',
        text: '今日战备联合作战简报已锁档：三战区连续突击，特殊气象与战术修正已生效。',
        level: 'ace',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 战备值班',
        text: '每日突击航线已清空，打通全部三处战区将追加 180 点联合行动功勋！',
        level: 'info',
      },
    ],
  },

  boss_rush_start: {
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 斩首频道',
        text: '联队斩首行动正式开始！跳过常规编队，直面全部六大敌方主战旗舰，做好连战准备。',
        level: 'alert',
      },
      {
        sender: '地勤整备',
        channel: 'CH-03 后勤空投',
        text: '每次击毁旗舰后立即投放双倍整备补给，祝你刷新联队最速斩首纪录。',
        level: 'ace',
      },
    ],
  },

  victory: {
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '苍穹霸主确认解体，全部战区制空权夺回！辛苦了王牌，准许返航或继续转入无尽巡航。',
        level: 'ace',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 联队总台',
        text: '全频段确认停火，地海空各部队发来贺电！机场跑道灯已全亮，欢迎凯旋。',
        level: 'ace',
      },
      {
        sender: '地勤整备',
        channel: 'CH-02 塔台归航',
        text: '全部战果与功勋已录入黑匣子。如果需要继续挑战极限波次，高空加油机随时待命。',
        level: 'info',
      },
    ],
  },

  defeat: {
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 搜救频道',
        text: '检测到弹射座椅信号！搜救直升机已从母舰起飞，本次战功与黑匣子数据已安全回传。',
        level: 'warn',
      },
      {
        sender: '地勤整备',
        channel: 'CH-02 机务频道',
        text: '飞行员回收安全。利用刚结算的功勋强化机库航电后，我们马上重新挂弹升空。',
        level: 'info',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 联队总台',
        text: '敌方火网密度超预期，保住飞行员就是最大的胜利。整备完毕后再把这片天空夺回来。',
        level: 'warn',
      },
    ],
  },

  corridor_enter: {
    ace_intercept: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 高危告警',
        text: '已切入高危王牌拦截航道！雷达捕获多支精锐编队，击坠功勋倍率上调至 ×1.8。',
        level: 'alert',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 联队内通',
        text: '前面全是敌方王牌老手，保持横向拉扯和桶滚节拍，拿下这波就能拿顶配模块。',
        level: 'warn',
      },
    ],
    black_market: [
      {
        sender: '加密中继「灰隼」',
        channel: 'CH-88 暗网暗频',
        text: '走私护航航道已标定。清掉押运编队，这批未入列的黑市军工改装件归你挑。',
        level: 'warn',
      },
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '确认进入走私黑市空域。战地采购折扣通道已同步，注意护航炮艇的重火力网。',
        level: 'info',
      },
    ],
    tanker_refuel: [
      {
        sender: '加油机「圣杯一号」',
        channel: 'CH-05 空中加油',
        text: '加油机已稳定在 FL280 航线。清扫尾随骚扰机，波次结束后立即为你补油修甲并满充护盾。',
        level: 'info',
      },
      {
        sender: '地勤整备',
        channel: 'CH-03 后勤空投',
        text: '本航道确认有敌方补给运输机横穿，顺手拦截可额外夺取修复与超载核心。',
        level: 'ace',
      },
    ],
    ecm_storm: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 电子告警',
        text: '进入电子风暴走廊！空域电离过载已为你直充 +50% 超载能量，注意规避雷电预警带。',
        level: 'alert',
      },
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '电子战干扰机正在前方集结，压制雷达期间可依靠近防与外挂反辐射吊舱反打。',
        level: 'warn',
      },
    ],
    standard: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '保持常规拦截航道推进，敌方制式编队正在前方展开，按既定节奏逐批肃清。',
        level: 'info',
      },
    ],
    flagship: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 斩首频道',
        text: '已切入战区核心空域，前方高能信号确认系敌方主战旗舰，全武器解锁准备决战！',
        level: 'alert',
      },
    ],
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '新航道航向锁定，空域态势已更新至座舱战术显控。',
        level: 'info',
      },
    ],
  },

  hvt_spawn: {
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-12 悬赏急报',
        text: '紧急插入！雷达捕获敌方高价值悬赏王牌（HVT）高速掠过空域，限时窗口内将其击坠！',
        level: 'alert',
      },
      {
        sender: '敌方悬赏王牌',
        channel: 'CH-07 敌方明码',
        text: '联队通缉令上的价码还不够高。敢追上我的航速，就来试试看。',
        level: 'enemy',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 情报科',
        text: '悬赏目标正在试图脱离战区雷达网！集火拦截可获得高额功勋与满溢补给！',
        level: 'ace',
      },
    ],
  },

  hvt_killed: {
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '悬赏王牌确认击坠！敌方指挥链出现断层，高额悬赏功勋已即时入账。',
        level: 'ace',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 情报科',
        text: '干得漂亮，通缉名单上又划掉一个硬茬！散落的战术补给抓紧回收。',
        level: 'ace',
      },
      {
        sender: '地勤整备',
        channel: 'CH-02 机务频道',
        text: '黑匣子已记录悬赏斩首战果，返航后给你的机鼻多涂一颗红星。',
        level: 'info',
      },
    ],
  },

  allied_support: {
    default: [
      {
        sender: '友军「苍鹰二中队」',
        channel: 'CH-09 联合支援',
        text: '友军护航编队切入交战空域！已展开跨空域火力压制，为你撕开正面突破口！',
        level: 'ace',
      },
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '联合防空支援抵达空域，友军掩护火力上线，趁势压进收割敌军编队！',
        level: 'info',
      },
      {
        sender: '友军炮艇「铁砧」',
        channel: 'CH-09 联合支援',
        text: '长机，我部已锁定你前方空域，联合压制弹幕投放完毕，尽管放手突击！',
        level: 'ace',
      },
    ],
  },

  style_ace: {
    default: [
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '实时战技评估突破上限——评级 ACE！全频段积分与战功倍率进入巅峰状态！',
        level: 'ace',
      },
      {
        sender: '友军电台',
        channel: 'CH-09 联队内通',
        text: '看那条机动轨迹！在那种弹幕密度里还能稳住 ACE 评级，敌方中队彻底乱阵脚了！',
        level: 'ace',
      },
      {
        sender: '敌方防空指挥',
        channel: 'CH-07 敌方明码',
        text: '各编队注意，敌方王牌已进入全面压制状态，切勿单独接敌，立即收缩阵型！',
        level: 'enemy',
      },
    ],
  },

  apex_awakened: {
    multilock_array: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '满阶武装觉醒「全域相控阵觉醒」在线！扫频速率突破限幅，每次齐射自动追加追击导弹。',
        level: 'synergy',
      },
    ],
    cluster_warhead: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '满阶武装觉醒「集束子母弹觉醒」激活！主导弹引爆后将自动分裂 3 枚寻的子母微弹。',
        level: 'synergy',
      },
    ],
    ciws_laser: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '满阶武装觉醒「双联近防觉醒」上线！CIWS 切入双目标并行拦截并附带高压反伤电弧。',
        level: 'synergy',
      },
    ],
    wingman_squad: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '满阶武装觉醒「蜂群编队觉醒」同步完成！全员僚机已解锁穿透脉冲激光扫射。',
        level: 'synergy',
      },
    ],
    flare_blast: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '满阶武装觉醒「凤凰火环觉醒」激活！桶滚瞬间将展开超大范围清弹火环并延长无敌窗口。',
        level: 'synergy',
      },
    ],
    railgun_pierce: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '满阶武装觉醒「轨道贯穿觉醒」就绪！主炮每第 5 轮自动射出超高速穿透轨炮箭弹。',
        level: 'synergy',
      },
    ],
    shield_overcharge: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '满阶武装觉醒「零延迟相控盾觉醒」在线！护盾回充延迟减半，满盾状态下暴击率大幅提升。',
        level: 'synergy',
      },
    ],
    vulcan_overdrive: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '满阶武装觉醒「狂暴转管觉醒」激活！连续命中将叠加热机射速，正面火力彻底解禁。',
        level: 'synergy',
      },
    ],
    default: [
      {
        sender: '地勤整备',
        channel: 'CH-03 航电协同',
        text: '核心模块达到满阶构型，终极武装觉醒协议已正式解除限幅！',
        level: 'synergy',
      },
      {
        sender: 'AWACS 天眼',
        channel: 'CH-01 战术总频',
        text: '检测到座机主武装能源曲线跃升，满阶觉醒形态已上线，准许全面压制！',
        level: 'synergy',
      },
    ],
  },
};

const FALLBACK_LINE: RadioLine = {
  sender: 'AWACS 天眼',
  channel: 'CH-01 战术总频',
  text: '战术数据链通信正常，保持当前航向继续推进。',
  level: 'info',
};

export function pickRadioLine(category: string, key?: string): RadioLine {
  const bucket = RADIO_CATALOG[category];
  if (!bucket) return FALLBACK_LINE;

  const pool =
    (key && bucket[key] && bucket[key].length > 0 ? bucket[key] : undefined) ??
    (bucket.default && bucket.default.length > 0 ? bucket.default : undefined);

  if (!pool || pool.length === 0) {
    const firstKey = Object.keys(bucket)[0];
    if (!firstKey || bucket[firstKey].length === 0) return FALLBACK_LINE;
    const alt = bucket[firstKey];
    return alt[Math.floor(Math.random() * alt.length)];
  }

  return pool[Math.floor(Math.random() * pool.length)];
}
