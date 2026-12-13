import { LoadoutCounts, WeaponId, WeaponSpec } from '../types';

export const MAX_HARDPOINT_CAPACITY = 16;

export const WEAPON_ORDER: WeaponId[] = [
  'VULCAN',
  'AIM9',
  'AIM120',
  'AGM65',
  'AGM84',
  'MK82',
  'GBU12',
];

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  VULCAN: {
    id: 'VULCAN',
    shortName: '20MM VULCAN',
    hudCode: 'GUN 20MM',
    fullName: 'M61A1 20mm Vulcan Cannon',
    category: 'GUN',
    guidance: 'GUN',
    description: 'Internal 6-barrel rotary cannon. High-velocity rounds for close dogfights and strafing soft ground units.',
    hardpointCost: 0,
    defaultQty: 1200,
    maxQty: 1200,
    stepQty: 0,
    maxRangeM: 1950,
    minRangeM: 50,
    speedMs: 1030,
    turnRateDeg: 0,
    lockConeDeg: 18,
    lockTimeSec: 0,
    damage: 20,
    splashRadiusM: 10,
    cooldownSec: 0.055,
  },
  AIM9: {
    id: 'AIM9',
    shortName: 'AIM-9M IR',
    hudCode: 'SRM AIM-9',
    fullName: 'AIM-9M Sidewinder (Short-Range IR)',
    category: 'A2A',
    guidance: 'IR_A2A',
    description: 'Heat-seeking dogfight missile. Fast IR seeker lock-on and extreme close-in agility.',
    hardpointCost: 1,
    defaultQty: 2,
    maxQty: 6,
    stepQty: 2,
    maxRangeM: 4600,
    minRangeM: 250,
    speedMs: 680,
    turnRateDeg: 44,
    lockConeDeg: 16,
    lockTimeSec: 0.65,
    damage: 110,
    splashRadiusM: 24,
    cooldownSec: 0.6,
  },
  AIM120: {
    id: 'AIM120',
    shortName: 'AIM-120 RDR',
    hudCode: 'LRM AMRAAM',
    fullName: 'AIM-120A AMRAAM (Long-Range Radar)',
    category: 'A2A',
    guidance: 'RADAR_A2A',
    description: 'Beyond-visual-range active radar interceptor missile. High Mach velocity for long-distance kills.',
    hardpointCost: 1,
    defaultQty: 2,
    maxQty: 6,
    stepQty: 2,
    maxRangeM: 11200,
    minRangeM: 600,
    speedMs: 920,
    turnRateDeg: 30,
    lockConeDeg: 22,
    lockTimeSec: 1.15,
    damage: 135,
    splashRadiusM: 28,
    cooldownSec: 0.8,
  },
  AGM65: {
    id: 'AGM65',
    shortName: 'AGM-65 MAV',
    hudCode: 'AGM-SR MAV',
    fullName: 'AGM-65D Maverick (Short-Range AGM)',
    category: 'A2G',
    guidance: 'LOCK_A2G',
    description: 'Electro-optical fire-and-forget tactical missile. Ideal for SEAD SAM suppression and armor.',
    hardpointCost: 1,
    defaultQty: 4,
    maxQty: 8,
    stepQty: 2,
    maxRangeM: 5800,
    minRangeM: 350,
    speedMs: 560,
    turnRateDeg: 28,
    lockConeDeg: 24,
    lockTimeSec: 0.8,
    damage: 160,
    splashRadiusM: 38,
    cooldownSec: 0.7,
  },
  AGM84: {
    id: 'AGM84',
    shortName: 'AGM-84 SLAM',
    hudCode: 'AGM-LR SLAM',
    fullName: 'AGM-84E SLAM (Stand-Off Heavy AGM)',
    category: 'A2G',
    guidance: 'STANDOFF_A2G',
    description: 'Long-range stand-off strike missile. Heavy penetrating warhead destroys hardened targets outside SAM range.',
    hardpointCost: 2,
    defaultQty: 2,
    maxQty: 4,
    stepQty: 1,
    maxRangeM: 13200,
    minRangeM: 1000,
    speedMs: 490,
    turnRateDeg: 20,
    lockConeDeg: 28,
    lockTimeSec: 1.3,
    damage: 340,
    splashRadiusM: 65,
    cooldownSec: 1.1,
  },
  MK82: {
    id: 'MK82',
    shortName: 'MK-82 CCIP',
    hudCode: 'BMB MK-82',
    fullName: 'Mk-82 500lb Unguided Bomb (CCIP)',
    category: 'A2G',
    guidance: 'CCIP_BOMB',
    description: 'Unguided general-purpose free-fall bomb. Aim using the HUD Continuously Computed Impact Point (CCIP) reticle.',
    hardpointCost: 1,
    defaultQty: 2,
    maxQty: 8,
    stepQty: 2,
    maxRangeM: 4500,
    minRangeM: 100,
    speedMs: 0,
    turnRateDeg: 0,
    lockConeDeg: 35,
    lockTimeSec: 0,
    damage: 260,
    splashRadiusM: 75,
    cooldownSec: 0.35,
  },
  GBU12: {
    id: 'GBU12',
    shortName: 'GBU-12 PAVE',
    hudCode: 'GBU SMART',
    fullName: 'GBU-12 Paveway II (Laser/GPS Smart Bomb)',
    category: 'A2G',
    guidance: 'SMART_BOMB',
    description: 'Precision-guided glide bomb. Designate a ground target box and release inside the HUD drop envelope.',
    hardpointCost: 2,
    defaultQty: 1,
    maxQty: 4,
    stepQty: 1,
    maxRangeM: 6800,
    minRangeM: 450,
    speedMs: 0,
    turnRateDeg: 26,
    lockConeDeg: 40,
    lockTimeSec: 0.5,
    damage: 380,
    splashRadiusM: 68,
    cooldownSec: 0.65,
  },
};

// Default Balanced Multi-Role Loadout:
// AIM9: 2*1=2, AIM120: 2*1=2, AGM65: 4*1=4, AGM84: 2*2=4, MK82: 2*1=2, GBU12: 1*2=2 => Total = 16/16 hardpoint pts!
export function getDefaultLoadout(): LoadoutCounts {
  return {
    VULCAN: WEAPON_SPECS.VULCAN.defaultQty,
    AIM9: 2,
    AIM120: 2,
    AGM65: 4,
    AGM84: 2,
    MK82: 2,
    GBU12: 1,
  };
}

export function getPresetLoadout(preset: 'BALANCED' | 'HEAVY_STRIKE' | 'SEAD_CAP'): LoadoutCounts {
  if (preset === 'HEAVY_STRIKE') {
    return {
      VULCAN: 1200,
      AIM9: 2,
      AIM120: 0,
      AGM65: 2,
      AGM84: 3, // 6 pts
      MK82: 2,  // 2 pts
      GBU12: 2, // 4 pts => 2+0+2+6+2+4 = 16
    };
  }
  if (preset === 'SEAD_CAP') {
    return {
      VULCAN: 1200,
      AIM9: 4,   // 4 pts
      AIM120: 4, // 4 pts
      AGM65: 4,  // 4 pts
      AGM84: 1,  // 2 pts
      MK82: 0,
      GBU12: 1,  // 2 pts => 16
    };
  }
  return getDefaultLoadout();
}

export function calculateHardpointUsage(loadout: LoadoutCounts): number {
  let used = 0;
  for (const id of WEAPON_ORDER) {
    const spec = WEAPON_SPECS[id];
    if (spec.hardpointCost > 0) {
      used += (loadout[id] || 0) * spec.hardpointCost;
    }
  }
  return used;
}
