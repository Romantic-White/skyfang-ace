import type {
  DifficultyId,
  EnemyKind,
  FlightLogEntry,
  JetId,
  PickupKind,
  PlayerBuildState,
  SaveDataV1,
  UpgradeDef,
} from '../types';
import { JET_SPECS } from '../data/jets';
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
  const dmgScale = 1 + h.firepower * 0.1;
  const flareScale = Math.max(0.55, 1 - h.flareCooldown * 0.08);

  return {
    maxHull: jet.baseHull + h.armor * 18,
    maxShield: jet.baseShield + h.shield * 16,
    shieldRegenRate: 14 * (1 + h.shield * 0.12) * diff.shieldRegenMult,
    shieldRegenDelay: 3.1 + diff.shieldDelayAdd,
    moveSpeed: jet.speed,
    cannonDamage: jet.cannonDamage * dmgScale,
    cannonRate: jet.cannonRate,
    cannonSpread: jet.cannonSpread,
    flankCannons: 0,
    piercingLevel: jet.piercing ? 1 : 0,
    critChance: jet.critChance,
    critMultiplier: 1.65,
    maxLocks: Math.min(12, jet.maxLocks + h.radar),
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
    overdriveDuration: 6.5 + h.overdriveDur * 0.6,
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
    activeSynergies: [],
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
}): UpgradeDef[] {
  const { slotCount, upgradeCounts, globalWave, endlessMode, dailyMods, rng, excludeIds } = params;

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
  const weighted: Array<{ item: UpgradeDef; weight: number }> = pool.map((u) => {
    let w = 1.0;
    if (u.rarity === 'standard') w = 1.25;
    else if (u.rarity === 'tactical') w = 1.1;
    else if (u.rarity === 'ace') w = 0.85;
    else if (u.rarity === 'blackmarket') w = overclockRain ? 1.5 : 0.65;
    else if (u.rarity === 'overclock') {
      w =
        globalWave >= 4 || endlessMode
          ? overclockRain
            ? 2.1
            : 0.95
          : overclockRain
            ? 1.4
            : 0.35;
    }

    if (u.synergyPartners?.some((pid) => (upgradeCounts.get(pid) ?? 0) > 0)) {
      w *= 1.55;
    }
    return { item: u, weight: w };
  });

  const chosen: UpgradeDef[] = [];
  const remaining = [...weighted];
  while (chosen.length < slotCount && remaining.length > 0) {
    const totalW = remaining.reduce((acc, e) => acc + e.weight, 0);
    let roll = rng() * totalW;
    let pickIdx = remaining.length - 1;
    for (let i = 0; i < remaining.length; i++) {
      roll -= remaining[i].weight;
      if (roll <= 0) {
        pickIdx = i;
        break;
      }
    }
    chosen.push(remaining[pickIdx].item);
    remaining.splice(pickIdx, 1);
  }

  return chosen;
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
