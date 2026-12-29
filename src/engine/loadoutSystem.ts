import type {
  CorridorNodeKind,
  DifficultyId,
  EnemyKind,
  FieldShopOffer,
  FlightLogEntry,
  JetId,
  PickupKind,
  PlayerBuildState,
  SaveDataV1,
  UpgradeDef,
} from '../types';
import { JET_SPECS } from '../data/jets';
import { getJetMastery } from '../data/ranks';
import { AIRDROP_UPGRADES } from '../data/upgrades';
import { DIFFICULTY_CONFIGS } from './combatTypes';

export const BASE_SALVO_COOLDOWN = 0.72;

export function computeInitialBuild(
  jetId: JetId,
  save: SaveDataV1,
  difficulty: DifficultyId,
): PlayerBuildState {
  const jet = JET_SPECS[jetId];
  const h = save.hangar;
  const diff = DIFFICULTY_CONFIGS[difficulty] ?? DIFFICULTY_CONFIGS.standard;
  const mastery = getJetMastery(save.jetMasteryXp[jetId] ?? 0);
  const dmgScale = (1 + h.firepower * 0.1) * (1 + mastery.damageBonus);
  const flareScale = Math.max(0.55, 1 - h.flareCooldown * 0.08);

  return {
    maxHull: jet.baseHull + h.armor * 18,
    maxShield: jet.baseShield + h.shield * 16,
    shieldRegenRate: 14 * (1 + h.shield * 0.12) * diff.shieldRegenMult,
    shieldRegenDelay: 3.1 + diff.shieldDelayAdd,
    moveSpeed: jet.speed * (1 + mastery.speedBonus),
    cannonDamage: jet.cannonDamage * dmgScale,
    cannonRate: jet.cannonRate,
    cannonSpread: jet.cannonSpread,
    flankCannons: 0,
    piercingLevel: jet.piercing ? 1 : 0,
    critChance: jet.critChance,
    critMultiplier: 1.65,
    maxLocks: Math.min(12, jet.maxLocks + h.radar + mastery.extraLocks),
    lockSpeed: jet.lockSpeed * (1 + h.radar * 0.14),
    missileDamage: jet.missileDamage * dmgScale,
    missileBlastRadius: jet.heavyRockets ? 66 : 38,
    missileCluster: jet.heavyRockets ? 1 : 0,
    missileSalvoBonus: 0,
    incendiaryLevel: 0,
    flareCooldown: jet.flareCooldown * flareScale,
    flareBlastLevel: 0,
    ciwsLevel: 0,
    wingmanCount: jet.startingWingmen,
    wingmanDamageMult: 1,
    empLevel: 0,
    ewSlowRadius: jet.ewAuraRadius ?? 0,
    ewJamResist: 0,
    grazeRadiusBonus: 0,
    grazeChargeBonus: 0,
    grazeShieldRestore: 0,
    overdriveDuration: (6.5 + h.overdriveDur * 0.6) * (1 + mastery.overdriveBonus),
    overdriveChargeMult: 1 + h.overdriveDur * 0.08,
    nanobotHealPerWave: 0,
    supplyMagnetRadius: 110 + h.supplyLuck * 22,
    supplyDropMult: 1 + h.supplyLuck * 0.12,
    meritMult: 1 + h.meritBoost * 0.1,
    glassCannonStacks: 0,
    stealthDodgeChance: 0,
    executeMarkLevel: 0,
    damageReduction: 0,
    overclockCount: 0,
    spWeaponDamageBonus: 0,
    spWeaponCooldownMult: 1,
    styleGainMult: 1,
    cancelShardMult: 1,
    activeSynergies: [],
    apexUpgrades: [],
  };
}

export function applyDailyBuildModifiers(
  build: PlayerBuildState,
  dailyMods: ReadonlySet<string>,
): { salvoCooldownMax: number } {
  let salvoCooldownMax = BASE_SALVO_COOLDOWN;

  if (dailyMods.has('fast_lock')) {
    build.lockSpeed *= 1.45;
    build.maxLocks = Math.min(12, build.maxLocks + 2);
  }
  if (dailyMods.has('missile_frenzy')) {
    build.missileDamage *= 1.3;
    salvoCooldownMax = BASE_SALVO_COOLDOWN * 0.65;
  }
  if (dailyMods.has('elite_surge')) {
    build.meritMult *= 1.25;
  }
  if (dailyMods.has('graze_overcharge')) {
    build.grazeRadiusBonus += 12;
  }
  if (dailyMods.has('glass_skies')) {
    build.cannonDamage *= 1.45;
    build.missileDamage *= 1.45;
  }
  if (dailyMods.has('double_supply')) {
    build.supplyDropMult *= 1.5;
  }
  if (dailyMods.has('ace_duel')) {
    build.critMultiplier += 0.35;
  }

  return { salvoCooldownMax };
}

export function rollAirdropChoices(params: {
  slotCount: number;
  upgradeCounts: Map<string, number>;
  globalWave: number;
  endlessMode: boolean;
  dailyMods: ReadonlySet<string>;
  rng: () => number;
  excludeIds?: Set<string>;
  corridorCleared?: CorridorNodeKind;
}): UpgradeDef[] {
  const {
    slotCount,
    upgradeCounts,
    globalWave,
    endlessMode,
    dailyMods,
    rng,
    excludeIds,
    corridorCleared,
  } = params;

  const eligible = AIRDROP_UPGRADES.filter((u) => {
    if (u.maxStacks === 0) return true;
    return (upgradeCounts.get(u.id) ?? 0) < u.maxStacks;
  });

  const preferredPool =
    excludeIds && eligible.length > slotCount
      ? eligible.filter((u) => !excludeIds.has(u.id))
      : eligible;
  const pool = preferredPool.length >= slotCount ? preferredPool : eligible;

  const overclockRain = dailyMods.has('overclock_rain');
  const isBlackMarket = corridorCleared === 'black_market';
  const isAceCorridor = corridorCleared === 'ace_intercept';
  const isEcmCorridor = corridorCleared === 'ecm_storm';

  const weighted: Array<{ item: UpgradeDef; weight: number }> = pool.map((u) => {
    let w = 1.0;
    if (u.rarity === 'standard') w = 1.25;
    else if (u.rarity === 'tactical') w = 1.1;
    else if (u.rarity === 'ace') w = isAceCorridor ? 1.85 : 0.85;
    else if (u.rarity === 'blackmarket') {
      w = isBlackMarket ? 2.8 : overclockRain ? 1.5 : 0.65;
    } else if (u.rarity === 'overclock') {
      w = isBlackMarket
        ? 2.2
        : globalWave >= 4 || endlessMode
          ? overclockRain
            ? 2.1
            : 0.95
          : overclockRain
            ? 1.4
            : 0.35;
    }

    if (isEcmCorridor && (u.category === 'ew' || u.category === 'defense')) {
      w *= 1.65;
    }

    if (u.synergyPartners?.some((pid) => (upgradeCounts.get(pid) ?? 0) > 0)) {
      w *= isAceCorridor ? 2.1 : 1.55;
    }
    return { item: u, weight: w };
  });

  const pickFrom = (entries: Array<{ item: UpgradeDef; weight: number }>): UpgradeDef | null => {
    if (entries.length === 0) return null;
    const totalW = entries.reduce((acc, e) => acc + e.weight, 0);
    let roll = rng() * totalW;
    let pickIdx = entries.length - 1;
    for (let i = 0; i < entries.length; i++) {
      roll -= entries[i].weight;
      if (roll <= 0) {
        pickIdx = i;
        break;
      }
    }
    return entries[pickIdx].item;
  };

  const chosen: UpgradeDef[] = [];
  const remaining = [...weighted];

  const takeGuaranteed = (predicate: (u: UpgradeDef) => boolean): void => {
    if (chosen.length >= slotCount) return;
    const candidates = remaining.filter((e) => predicate(e.item));
    const picked = pickFrom(candidates);
    if (!picked) return;
    chosen.push(picked);
    const idx = remaining.findIndex((e) => e.item.id === picked.id);
    if (idx >= 0) remaining.splice(idx, 1);
  };

  if (isAceCorridor) {
    takeGuaranteed(
      (u) =>
        u.rarity === 'ace' ||
        Boolean(u.synergyPartners?.some((pid) => (upgradeCounts.get(pid) ?? 0) > 0)),
    );
  } else if (isBlackMarket) {
    takeGuaranteed((u) => u.rarity === 'blackmarket' || u.rarity === 'overclock');
  } else if (isEcmCorridor) {
    takeGuaranteed(
      (u) => u.category === 'ew' || (u.category === 'defense' && u.rarity !== 'standard'),
    );
  }

  while (chosen.length < slotCount && remaining.length > 0) {
    const picked = pickFrom(remaining);
    if (!picked) break;
    chosen.push(picked);
    const idx = remaining.findIndex((e) => e.item.id === picked.id);
    if (idx >= 0) remaining.splice(idx, 1);
  }

  return chosen;
}

export function createFieldShopOffers(isBlackMarket: boolean): FieldShopOffer[] {
  const discount = isBlackMarket ? 0.75 : 1;
  const price = (base: number) => Math.max(1, Math.round(base * discount));
  return [
    {
      id: 'field_repair',
      name: '战地紧急维修',
      cost: price(25),
      icon: 'repair',
      desc: '立即修复 +35% 机身装甲并回满偏导护盾',
      purchased: false,
    },
    {
      id: 'extra_reroll',
      name: '空投频道刷新 ×2',
      cost: price(20),
      icon: 'reroll',
      desc: '本轮立即获得 +2 次免费空投重掷机会',
      purchased: false,
    },
    {
      id: 'overdrive_boost',
      name: '高能超载电容',
      cost: price(30),
      icon: 'bolt',
      desc: '立即注入 +60% 战术超载充能带入下波交战',
      purchased: false,
    },
    {
      id: 'extra_module',
      name: '额外战术挂架',
      cost: price(45),
      icon: 'shop',
      desc: '本轮空投额外多选 1 项战术模块（选装次数 +1）',
      purchased: false,
    },
  ];
}

const ENEMY_PICKUP_CHANCE: Partial<Record<EnemyKind, number>> = {
  interceptor: 0.08,
  drone_swarm: 0.04,
  bomber: 0.24,
  ace_fox: 0.28,
  gunship: 0.3,
  ew_jammer: 0.32,
  aegis_drone: 0.22,
  stealth_striker: 0.26,
  cruise_missile: 0.14,
};

export function rollDroppedPickupKind(
  enemyKind: EnemyKind,
  supplyDropMult: number,
  hullRatio: number,
): PickupKind | null {
  const chance = (ENEMY_PICKUP_CHANCE[enemyKind] ?? 0.1) * supplyDropMult;
  if (Math.random() > chance) return null;

  const r = Math.random();
  if (hullRatio < 0.55 && r < 0.36) return 'repair';
  if (r < 0.22) return 'repair';
  if (r < 0.44) return 'shield_cell';
  if (r < 0.66) return 'overdrive_core';
  if (r < 0.84) return 'rapid_ammo';
  return 'merit_box';
}

export function computeRunGrade(cleared: boolean, score: number): FlightLogEntry['grade'] {
  if (cleared && score >= 52000) return 'S+';
  if (cleared || score >= 30000) return 'S';
  if (score >= 15000) return 'A';
  if (score >= 6500) return 'B';
  return 'C';
}
