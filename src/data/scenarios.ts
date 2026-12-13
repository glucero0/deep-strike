import { DifficultyLevel, DifficultyProfile, ScenarioConfig } from '../types';

export const WORLD_SIZE_M = 36000;
export const WORLD_HALF_M = WORLD_SIZE_M / 2;

export const DIFFICULTY_PROFILES: Record<DifficultyLevel, DifficultyProfile> = {
  ROOKIE: {
    id: 'ROOKIE',
    label: 'ROOKIE',
    subtitle: 'SPARSE DEFENSES // FORGIVING SEEKERS',
    description:
      'Light enemy CAP patrols and isolated SAM sites. Enemy missiles track weakly—a single Chaff or Flare deployment reliably breaks lock. Generous seeker lock cones and structural armor.',
    playerLockTimeMult: 0.7,
    playerLockConeMult: 1.3,
    playerDamageTakenMult: 0.55,
    enemyRadarLockTimeSec: 4.5,
    enemyMissileSpeedMs: 510,
    enemyMissileTurnDeg: 15,
    enemyFireCooldownSec: 15,
    chaffSuccessBase: 0.96,
    flareSuccessBase: 0.96,
    requiresTerrainMaskAndHighG: false,
    samRangeMult: 0.78,
    aaaAccuracyMult: 0.45,
    scoreMultiplier: 1.0,
  },
  VETERAN: {
    id: 'VETERAN',
    label: 'VETERAN',
    subtitle: 'OVERLAPPING SAMS // COORDINATED CAP',
    description:
      'Moderate enemy fighter patrols and overlapping SAM sectors. Defeating inbound missiles requires timely Chaff/Flare release combined with evasive turns.',
    playerLockTimeMult: 1.0,
    playerLockConeMult: 1.0,
    playerDamageTakenMult: 1.0,
    enemyRadarLockTimeSec: 2.8,
    enemyMissileSpeedMs: 630,
    enemyMissileTurnDeg: 25,
    enemyFireCooldownSec: 10.5,
    chaffSuccessBase: 0.62,
    flareSuccessBase: 0.65,
    requiresTerrainMaskAndHighG: false,
    samRangeMult: 1.0,
    aaaAccuracyMult: 0.85,
    scoreMultiplier: 1.5,
  },
  ACE: {
    id: 'ACE',
    label: 'ACE',
    subtitle: 'MULTI-LAYERED IADS // TERRAIN MASKING REQUIRED',
    description:
      'Dense integrated air defenses and aggressive scrambling interceptors. Countermeasures alone WILL NOT defeat enemy locks—fly low under the radar floor (terrain masking) to avoid early detection and pull high-G beam break turns to bleed missile energy.',
    playerLockTimeMult: 1.1,
    playerLockConeMult: 0.92,
    playerDamageTakenMult: 1.35,
    enemyRadarLockTimeSec: 1.75,
    enemyMissileSpeedMs: 740,
    enemyMissileTurnDeg: 36,
    enemyFireCooldownSec: 7.2,
    chaffSuccessBase: 0.22,
    flareSuccessBase: 0.25,
    requiresTerrainMaskAndHighG: true,
    samRangeMult: 1.18,
    aaaAccuracyMult: 1.25,
    scoreMultiplier: 2.25,
  },
};

export function difficultyRank(d: DifficultyLevel): number {
  if (d === 'ROOKIE') return 0;
  if (d === 'VETERAN') return 1;
  return 2;
}

export const SCENARIOS: ScenarioConfig[] = [
  {
    id: 'desert',
    title: 'DESERT STRIKE',
    codename: 'OPERATION SAND VIPER',
    region: 'AL-KHALIJ ARID BASIN',
    timeOfDay: '1430 LOCAL // HIGH VISIBILITY',
    briefingSummary:
      'Enemy armored divisions have fortified a chemical munitions complex (WP1) and an underground C3 command bunker (WP2) across the northern desert escarpment. Neutralize both primary installations and recover safely at Forward Base Khalid.',
    tacticalNotes:
      'Wadi riverbeds cut below 550 ft AGL through central SAM belts. Stand-off SLAM missiles outrange SA-6 sites around WP2.',
    airbaseName: 'KHALID FORWARD AIRBASE',
    airbaseX: 0,
    airbaseZ: 12800,
    runwayHeadingDeg: 0, // North (-Z)
    runwayLengthM: 2500,
    runwayWidthM: 84,
    radarFloorAgLM: 180, // ~590 ft AGL
    palette: {
      skyTop: '#1d4d8f',
      skyHorizon: '#d9b57c',
      fogColor: '#cfa86e',
      waterColor: '#1f648a',
      hasWater: false,
      waterLevelM: -50,
      sunColor: 0xfff0cc,
      ambientColor: 0x7c6a53,
      lowColor: [188, 152, 96],
      midColor: [212, 171, 108],
      highColor: [164, 118, 74],
      peakColor: [132, 92, 62],
      mapBg: '#1c160d',
      mapContour: '#8c6d3f',
    },
    groundUnits: [
      // PRIMARY TARGETS
      {
        id: 'des-pri-1',
        name: 'ALPHA CHEMICAL BUNKER',
        code: 'PRI-1',
        type: 'PRIMARY_BUNKER',
        isPrimary: true,
        primaryIndex: 1,
        x: -4400,
        z: 1600,
        headingDeg: 35,
        maxHp: 300,
      },
      {
        id: 'des-pri-2',
        name: 'SECTOR NORTH C3 HQ',
        code: 'PRI-2',
        type: 'PRIMARY_FORTRESS',
        isPrimary: true,
        primaryIndex: 2,
        x: 3800,
        z: -8800,
        headingDeg: 0,
        maxHp: 320,
      },
      // OPTIONAL SECONDARY TARGETS
      {
        id: 'des-sec-1',
        name: 'SCUD TEL BATTERY',
        code: 'SEC-1',
        type: 'SEC_SCUD',
        isPrimary: false,
        isOptionalSecondary: true,
        x: -1200,
        z: 4200,
        maxHp: 120,
      },
      {
        id: 'des-sec-2',
        name: 'OASIS FUEL DEPOT',
        code: 'SEC-2',
        type: 'SEC_FUEL',
        isPrimary: false,
        isOptionalSecondary: true,
        x: 3600,
        z: 200,
        maxHp: 110,
      },
      {
        id: 'des-sec-3',
        name: 'EW RADAR ARRAY',
        code: 'SEC-3',
        type: 'SEC_RADAR',
        isPrimary: false,
        isOptionalSecondary: true,
        x: -2200,
        z: -5600,
        maxHp: 130,
      },
      {
        id: 'des-sec-4',
        name: 'ARMOR SUPPLY YARD',
        code: 'SEC-4',
        type: 'SEC_DEPOT',
        isPrimary: false,
        isOptionalSecondary: true,
        x: 6200,
        z: -6200,
        maxHp: 140,
      },
      // SAM & AAA DEFENSES
      {
        id: 'des-sam-1',
        name: 'SA-6 GAINFUL WEST',
        code: 'SAM-1',
        type: 'SAM_SITE',
        isPrimary: false,
        x: -3600,
        z: 2600,
        maxHp: 100,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'des-aaa-1',
        name: 'ZSU-23 BUNKER GUARD',
        code: 'AAA-1',
        type: 'AAA_SITE',
        isPrimary: false,
        x: -5000,
        z: 1100,
        maxHp: 80,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'des-sam-2',
        name: 'SA-10 GRUMBLE NORTH',
        code: 'SAM-2',
        type: 'SAM_SITE',
        isPrimary: false,
        x: 2900,
        z: -7900,
        maxHp: 110,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'des-aaa-2',
        name: 'ZSU-23 HQ PERIMETER',
        code: 'AAA-2',
        type: 'AAA_SITE',
        isPrimary: false,
        x: 4500,
        z: -9300,
        maxHp: 80,
        minDifficulty: 'VETERAN',
      },
      {
        id: 'des-sam-3',
        name: 'SA-6 CENTRAL CORRIDOR',
        code: 'SAM-3',
        type: 'SAM_SITE',
        isPrimary: false,
        x: 500,
        z: -2800,
        maxHp: 100,
        minDifficulty: 'VETERAN',
      },
      {
        id: 'des-sam-4',
        name: 'SA-10 RIDGE BATTERY',
        code: 'SAM-4',
        type: 'SAM_SITE',
        isPrimary: false,
        x: -5600,
        z: -4200,
        maxHp: 110,
        minDifficulty: 'ACE',
      },
      {
        id: 'des-aaa-3',
        name: 'ZSU-23 WADI AMBUSH',
        code: 'AAA-3',
        type: 'AAA_SITE',
        isPrimary: false,
        x: 1600,
        z: -5400,
        maxHp: 80,
        minDifficulty: 'ACE',
      },
    ],
    airWaves: [
      {
        id: 'des-cap-1',
        callsign: 'FULCRUM-1',
        x: -2500,
        z: -1200,
        altM: 1350,
        patrolRadiusM: 3200,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'des-cap-2',
        callsign: 'FULCRUM-2',
        x: 3500,
        z: -7500,
        altM: 1650,
        patrolRadiusM: 3400,
        minDifficulty: 'VETERAN',
      },
      {
        id: 'des-cap-3',
        callsign: 'FLANKER-3',
        x: 5000,
        z: -11500,
        altM: 1800,
        patrolRadiusM: 2800,
        minDifficulty: 'VETERAN',
        scrambleOnPrimaryDestroyed: true,
      },
      {
        id: 'des-cap-4',
        callsign: 'FLANKER-4',
        x: -6400,
        z: -6800,
        altM: 1500,
        patrolRadiusM: 3500,
        minDifficulty: 'ACE',
      },
      {
        id: 'des-cap-5',
        callsign: 'FOXBAT-5',
        x: 0,
        z: -12500,
        altM: 2100,
        patrolRadiusM: 3000,
        minDifficulty: 'ACE',
        scrambleOnPrimaryDestroyed: true,
      },
    ],
    threatZones: [
      { x: -3600, z: 2600, radiusM: 5600, type: 'SAM', label: 'SA-6 WEST', minDifficulty: 'ROOKIE' },
      { x: 2900, z: -7900, radiusM: 6200, type: 'SAM', label: 'SA-10 HQ', minDifficulty: 'ROOKIE' },
      { x: 500, z: -2800, radiusM: 5600, type: 'SAM', label: 'SA-6 RIDGE', minDifficulty: 'VETERAN' },
      { x: -5600, z: -4200, radiusM: 6000, type: 'SAM', label: 'SA-10 NW', minDifficulty: 'ACE' },
      { x: -1000, z: -3800, radiusM: 4800, type: 'CAP', label: 'MIG CAP', minDifficulty: 'ROOKIE' },
    ],
  },

  {
    id: 'coastal',
    title: 'COASTAL INTERDICTION',
    codename: 'OPERATION SEA TALON',
    region: 'KORSAKOV STRAIT & PENINSULA',
    timeOfDay: '1745 LOCAL // MARITIME DUSK',
    briefingSummary:
      'Enemy naval forces are staging fleet resupply operations at Port Korsakov (WP1) under protection of an offshore island Anti-Ship Missile Fortress (WP2). Strike both naval facilities and return to Cape Falcon NAS.',
    tacticalNotes:
      'Over-water approaches offer clear line-of-sight for AGM-84 SLAMs, but leave no terrain cover—wave-top skimming (< 500 ft) evades coastal search radar.',
    airbaseName: 'CAPE FALCON NAVAL AIR STATION',
    airbaseX: -7200,
    airbaseZ: 12400,
    runwayHeadingDeg: 15, // NNE
    runwayLengthM: 2500,
    runwayWidthM: 84,
    radarFloorAgLM: 165, // ~540 ft wave-top radar floor
    palette: {
      skyTop: '#162852',
      skyHorizon: '#d97a54',
      fogColor: '#5c6684',
      waterColor: '#133d69',
      hasWater: true,
      waterLevelM: 28,
      sunColor: 0xffb884,
      ambientColor: 0x556482,
      lowColor: [188, 174, 128], // sandy beach shoreline
      midColor: [74, 124, 72],   // coastal pine/grassland
      highColor: [92, 102, 110], // sea cliffs
      peakColor: [132, 140, 148],
      mapBg: '#0b1626',
      mapContour: '#3b7396',
    },
    groundUnits: [
      {
        id: 'cst-pri-1',
        name: 'PORT KORSAKOV DRYDOCK',
        code: 'PRI-1',
        type: 'PRIMARY_PORT',
        isPrimary: true,
        primaryIndex: 1,
        x: -1400,
        z: -800,
        headingDeg: 90,
        maxHp: 300,
      },
      {
        id: 'cst-pri-2',
        name: 'ISLAND ASM FORTRESS',
        code: 'PRI-2',
        type: 'PRIMARY_FORTRESS',
        isPrimary: true,
        primaryIndex: 2,
        x: 6800,
        z: -8600,
        headingDeg: 210,
        maxHp: 330,
      },
      {
        id: 'cst-sec-1',
        name: 'HARBOR FUEL TANK FARM',
        code: 'SEC-1',
        type: 'SEC_FUEL',
        isPrimary: false,
        isOptionalSecondary: true,
        x: -2600,
        z: 1400,
        maxHp: 110,
      },
      {
        id: 'cst-sec-2',
        name: 'HEADLAND SEA RADAR',
        code: 'SEC-2',
        type: 'SEC_RADAR',
        isPrimary: false,
        isOptionalSecondary: true,
        x: 1800,
        z: -2400,
        maxHp: 125,
      },
      {
        id: 'cst-sec-3',
        name: 'NAVAL ORDNANCE DEPOT',
        code: 'SEC-3',
        type: 'SEC_DEPOT',
        isPrimary: false,
        isOptionalSecondary: true,
        x: -3600,
        z: -4800,
        maxHp: 135,
      },
      {
        id: 'cst-sec-4',
        name: 'STRAIT MISSILE TEL',
        code: 'SEC-4',
        type: 'SEC_SCUD',
        isPrimary: false,
        isOptionalSecondary: true,
        x: 5200,
        z: -6200,
        maxHp: 120,
      },
      // DEFENSES
      {
        id: 'cst-sam-1',
        name: 'HARBOR SA-6 BATTERY',
        code: 'SAM-1',
        type: 'SAM_SITE',
        isPrimary: false,
        x: -600,
        z: -1600,
        maxHp: 100,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'cst-aaa-1',
        name: 'PIER AAA FLAK BATTERY',
        code: 'AAA-1',
        type: 'AAA_SITE',
        isPrimary: false,
        x: -1900,
        z: -300,
        maxHp: 80,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'cst-sam-2',
        name: 'FORTRESS SA-10 CITADEL',
        code: 'SAM-2',
        type: 'SAM_SITE',
        isPrimary: false,
        x: 6100,
        z: -7900,
        maxHp: 115,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'cst-sam-3',
        name: 'CLIFFTOP SA-6 SITE',
        code: 'SAM-3',
        type: 'SAM_SITE',
        isPrimary: false,
        x: 1900,
        z: -3100,
        maxHp: 105,
        minDifficulty: 'VETERAN',
      },
      {
        id: 'cst-aaa-2',
        name: 'ISLAND SHILKA BATTERY',
        code: 'AAA-2',
        type: 'AAA_SITE',
        isPrimary: false,
        x: 7300,
        z: -9100,
        maxHp: 85,
        minDifficulty: 'VETERAN',
      },
      {
        id: 'cst-sam-4',
        name: 'NORTH BAY SA-10',
        code: 'SAM-4',
        type: 'SAM_SITE',
        isPrimary: false,
        x: -2900,
        z: -6800,
        maxHp: 115,
        minDifficulty: 'ACE',
      },
      {
        id: 'cst-aaa-3',
        name: 'HEADLAND FLAK SITE',
        code: 'AAA-3',
        type: 'AAA_SITE',
        isPrimary: false,
        x: 4700,
        z: -6700,
        maxHp: 85,
        minDifficulty: 'ACE',
      },
    ],
    airWaves: [
      {
        id: 'cst-cap-1',
        callsign: 'SUKHOI-1',
        x: 400,
        z: 1800,
        altM: 1200,
        patrolRadiusM: 3400,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'cst-cap-2',
        callsign: 'SUKHOI-2',
        x: 4800,
        z: -6800,
        altM: 1500,
        patrolRadiusM: 3500,
        minDifficulty: 'VETERAN',
      },
      {
        id: 'cst-cap-3',
        callsign: 'FLANKER-3',
        x: 7600,
        z: -11200,
        altM: 1700,
        patrolRadiusM: 3000,
        minDifficulty: 'VETERAN',
        scrambleOnPrimaryDestroyed: true,
      },
      {
        id: 'cst-cap-4',
        callsign: 'FLANKER-4',
        x: -3800,
        z: -5200,
        altM: 1400,
        patrolRadiusM: 3200,
        minDifficulty: 'ACE',
      },
      {
        id: 'cst-cap-5',
        callsign: 'FULCRUM-5',
        x: 2000,
        z: -10500,
        altM: 1950,
        patrolRadiusM: 3000,
        minDifficulty: 'ACE',
        scrambleOnPrimaryDestroyed: true,
      },
    ],
    threatZones: [
      { x: -600, z: -1600, radiusM: 5600, type: 'SAM', label: 'PORT SAM', minDifficulty: 'ROOKIE' },
      { x: 6100, z: -7900, radiusM: 6300, type: 'SAM', label: 'ISLAND SA-10', minDifficulty: 'ROOKIE' },
      { x: 1900, z: -3100, radiusM: 5600, type: 'SAM', label: 'CLIFF SA-6', minDifficulty: 'VETERAN' },
      { x: -2900, z: -6800, radiusM: 6000, type: 'SAM', label: 'BAY SA-10', minDifficulty: 'ACE' },
      { x: 2600, z: -4200, radiusM: 5000, type: 'CAP', label: 'NAVAL CAP', minDifficulty: 'ROOKIE' },
    ],
  },

  {
    id: 'mountain',
    title: 'MOUNTAIN RADAR RAID',
    codename: 'OPERATION IRON GORGE',
    region: 'CAUCASUS HIGHLAND GORGES',
    timeOfDay: '0615 LOCAL // ALPINE DAWN',
    briefingSummary:
      'High-altitude phased-array radar domes on Peak 9 (WP1) blind coalition air operations and shield a deep-canyon Strategic Power & C3 plant (WP2). Thread the river gorges below ridge level, destroy both targets, and recover at Eagle Valley Strip.',
    tacticalNotes:
      'Towering 4,500 ft mountain ridges block enemy SAM line-of-sight completely! Use canyon terrain masking on ingress, pop up to strike, and dive back into the gorge.',
    airbaseName: 'EAGLE VALLEY FORWARD STRIP',
    airbaseX: -5600,
    airbaseZ: 12600,
    runwayHeadingDeg: 20,
    runwayLengthM: 2500,
    runwayWidthM: 84,
    radarFloorAgLM: 200, // ~650 ft AGL + ridge line-of-sight blocking!
    palette: {
      skyTop: '#1b3563',
      skyHorizon: '#8eb2c9',
      fogColor: '#7b99ad',
      waterColor: '#1f5473',
      hasWater: false,
      waterLevelM: -20,
      sunColor: 0xffe7c2,
      ambientColor: 0x5c7080,
      lowColor: [58, 98, 62],    // deep pine valley floor
      midColor: [84, 108, 78],   // alpine timberline
      highColor: [110, 114, 122],// granite ridges
      peakColor: [224, 232, 240],// snow-capped peaks
      mapBg: '#0f1916',
      mapContour: '#4f856d',
    },
    groundUnits: [
      {
        id: 'mtn-pri-1',
        name: 'PEAK 9 PHASED RADAR DOME',
        code: 'PRI-1',
        type: 'PRIMARY_RADAR',
        isPrimary: true,
        primaryIndex: 1,
        x: 4800,
        z: 1200,
        headingDeg: 0,
        maxHp: 290,
      },
      {
        id: 'mtn-pri-2',
        name: 'IRON GORGE STRATEGIC C3',
        code: 'PRI-2',
        type: 'PRIMARY_BUNKER',
        isPrimary: true,
        primaryIndex: 2,
        x: -1600,
        z: -9400,
        headingDeg: 15,
        maxHp: 330,
      },
      {
        id: 'mtn-sec-1',
        name: 'VALLEY RAIL MUNITIONS',
        code: 'SEC-1',
        type: 'SEC_DEPOT',
        isPrimary: false,
        isOptionalSecondary: true,
        x: -800,
        z: 4400,
        maxHp: 120,
      },
      {
        id: 'mtn-sec-2',
        name: 'RIDGE RELAY RADAR',
        code: 'SEC-2',
        type: 'SEC_RADAR',
        isPrimary: false,
        isOptionalSecondary: true,
        x: 2100,
        z: -3600,
        maxHp: 125,
      },
      {
        id: 'mtn-sec-3',
        name: 'GORGE FUEL RESERVOIR',
        code: 'SEC-3',
        type: 'SEC_FUEL',
        isPrimary: false,
        isOptionalSecondary: true,
        x: -5200,
        z: -3200,
        maxHp: 115,
      },
      {
        id: 'mtn-sec-4',
        name: 'HIGHLAND SCUD LAUNCHER',
        code: 'SEC-4',
        type: 'SEC_SCUD',
        isPrimary: false,
        isOptionalSecondary: true,
        x: 3400,
        z: -8200,
        maxHp: 125,
      },
      // DEFENSES
      {
        id: 'mtn-sam-1',
        name: 'PEAK 9 SA-10 GUARD',
        code: 'SAM-1',
        type: 'SAM_SITE',
        isPrimary: false,
        x: 4100,
        z: 2100,
        maxHp: 110,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'mtn-aaa-1',
        name: 'RADAR RIDGE SHILKA',
        code: 'AAA-1',
        type: 'AAA_SITE',
        isPrimary: false,
        x: 5300,
        z: 700,
        maxHp: 85,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'mtn-sam-2',
        name: 'GORGE RIM SA-10',
        code: 'SAM-2',
        type: 'SAM_SITE',
        isPrimary: false,
        x: -2500,
        z: -8500,
        maxHp: 115,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'mtn-sam-3',
        name: 'CENTRAL SADDLE SA-6',
        code: 'SAM-3',
        type: 'SAM_SITE',
        isPrimary: false,
        x: 1600,
        z: -3900,
        maxHp: 105,
        minDifficulty: 'VETERAN',
      },
      {
        id: 'mtn-aaa-2',
        name: 'CANYON MOUTH AAA',
        code: 'AAA-2',
        type: 'AAA_SITE',
        isPrimary: false,
        x: -1000,
        z: -7600,
        maxHp: 85,
        minDifficulty: 'VETERAN',
      },
      {
        id: 'mtn-sam-4',
        name: 'WEST SUMMIT SA-10',
        code: 'SAM-4',
        type: 'SAM_SITE',
        isPrimary: false,
        x: -5800,
        z: -4800,
        maxHp: 115,
        minDifficulty: 'ACE',
      },
      {
        id: 'mtn-aaa-3',
        name: 'GORGE FLOOR ZSU-23',
        code: 'AAA-3',
        type: 'AAA_SITE',
        isPrimary: false,
        x: -1900,
        z: -10100,
        maxHp: 85,
        minDifficulty: 'ACE',
      },
    ],
    airWaves: [
      {
        id: 'mtn-cap-1',
        callsign: 'FULCRUM-1',
        x: 2400,
        z: 2800,
        altM: 1750,
        patrolRadiusM: 3400,
        minDifficulty: 'ROOKIE',
      },
      {
        id: 'mtn-cap-2',
        callsign: 'FLANKER-2',
        x: -1200,
        z: -6600,
        altM: 1850,
        patrolRadiusM: 3500,
        minDifficulty: 'VETERAN',
      },
      {
        id: 'mtn-cap-3',
        callsign: 'FOXHOUND-3',
        x: -2400,
        z: -12400,
        altM: 2100,
        patrolRadiusM: 3200,
        minDifficulty: 'VETERAN',
        scrambleOnPrimaryDestroyed: true,
      },
      {
        id: 'mtn-cap-4',
        callsign: 'FLANKER-4',
        x: 5200,
        z: -5600,
        altM: 1950,
        patrolRadiusM: 3600,
        minDifficulty: 'ACE',
      },
      {
        id: 'mtn-cap-5',
        callsign: 'FOXHOUND-5',
        x: 1600,
        z: -12200,
        altM: 2250,
        patrolRadiusM: 3200,
        minDifficulty: 'ACE',
        scrambleOnPrimaryDestroyed: true,
      },
    ],
    threatZones: [
      { x: 4100, z: 2100, radiusM: 6000, type: 'SAM', label: 'PEAK SA-10', minDifficulty: 'ROOKIE' },
      { x: -2500, z: -8500, radiusM: 6200, type: 'SAM', label: 'GORGE SA-10', minDifficulty: 'ROOKIE' },
      { x: 1600, z: -3900, radiusM: 5600, type: 'SAM', label: 'SADDLE SA-6', minDifficulty: 'VETERAN' },
      { x: -5800, z: -4800, radiusM: 6100, type: 'SAM', label: 'SUMMIT SA-10', minDifficulty: 'ACE' },
      { x: 800, z: -2400, radiusM: 4800, type: 'CAP', label: 'HIGH CAP', minDifficulty: 'ROOKIE' },
    ],
  },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function rawTerrainHeight(scenarioId: ScenarioConfig['id'], x: number, z: number): number {
  if (scenarioId === 'desert') {
    // Rolling dunes + steep desert mesas + central winding wadi canyon
    const dunes =
      Math.sin(x * 0.00042) * Math.cos(z * 0.00037) * 85 +
      Math.sin((x + z) * 0.00095) * 32;
    const mesaField =
      Math.sin(x * 0.00023 + 1.1) * Math.sin(z * 0.00026 - 0.5);
    const mesa = mesaField > 0.25 ? Math.min(1, (mesaField - 0.25) * 3.2) * 340 : 0;
    // Wadi canyon snaking north-south
    const wadiCenter = Math.sin(z * 0.00028) * 2600;
    const distToWadi = Math.abs(x - wadiCenter);
    const wadiCut = (1 - smoothstep(400, 1800, distToWadi)) * 115;
    return Math.max(12, 95 + dunes + mesa - wadiCut);
  }

  if (scenarioId === 'coastal') {
    // West/Southwest peninsula + Port coastline + Open East/North Sea + Fortress Island at (6800, -8600)
    const coastLineX = -1200 - z * 0.28 + Math.sin(z * 0.00045) * 2200;
    const landFactor = smoothstep(coastLineX + 1400, coastLineX - 1600, x);
    const hills =
      (Math.sin(x * 0.00055) * Math.cos(z * 0.00048) * 140 +
        Math.sin(x * 0.0011 - z * 0.0009) * 65 +
        150) *
      landFactor;

    // Offshore Fortress Island around (6800, -8600)
    const dxIsl = x - 6800;
    const dzIsl = z - -8600;
    const distIsl = Math.hypot(dxIsl, dzIsl);
    const island = (1 - smoothstep(900, 2900, distIsl)) * 220;

    // Second smaller radar islet near (5200, -6200)
    const distIsl2 = Math.hypot(x - 5200, z - -6200);
    const island2 = (1 - smoothstep(500, 1700, distIsl2)) * 125;

    return Math.max(5, 10 + hills + island + island2);
  }

  // Mountain Radar Raid: High alpine ridges + deep winding S-curve river gorge
  const ridge1 =
    Math.abs(Math.sin(x * 0.00029 + Math.cos(z * 0.00022) * 1.4)) * 780;
  const ridge2 =
    Math.max(0, Math.cos(x * 0.00044 - z * 0.00038 + 0.6)) * 460;
  const crags = Math.sin(x * 0.0012) * Math.cos(z * 0.0011) * 75;

  // Deep navigable gorge snaking from airbase (-5600, 12600) toward (1200, 0) and (-1600, -9400)
  const gorgeX =
    -1800 + Math.sin(z * 0.00027 + 0.4) * 3400 + (z > 4000 ? -(z - 4000) * 0.35 : 0);
  const distGorge = Math.abs(x - gorgeX);
  const gorgeMask = smoothstep(650, 2800, distGorge);

  // Secondary cross-valley toward Peak 9 (4800, 1200)
  const spurDist = Math.abs(z - 1200 - Math.sin(x * 0.0004) * 900);
  const spurValley = x > -1500 && x < 4200 ? smoothstep(500, 2100, spurDist) : 1;

  const mountainRaw = (ridge1 + ridge2 + crags) * Math.min(gorgeMask, 0.35 + 0.65 * spurValley);
  // Ensure Peak 9 itself at (4800, 1200) stands prominently atop a high plateau!
  const distPeak9 = Math.hypot(x - 4800, z - 1200);
  const peak9Mount = (1 - smoothstep(600, 2800, distPeak9)) * 580;

  return Math.max(45, 75 + mountainRaw + peak9Mount);
}

/**
 * Evaluates terrain height with flat runway grading around the home airbase
 * and smooth local pads around ground installations so structures never float.
 */
export function evaluateScenarioElevation(scenario: ScenarioConfig, x: number, z: number): number {
  let h = rawTerrainHeight(scenario.id, x, z);

  // Smooth flat pad for Home Airbase Runway
  const baseElevation = scenario.id === 'coastal' ? 54 : scenario.id === 'mountain' ? 95 : 105;
  const rad = (scenario.runwayHeadingDeg * Math.PI) / 180;
  const sinH = Math.sin(rad);
  const cosH = Math.cos(rad);
  // Runway forward direction in world XZ: heading 0 = North (0, -1), heading 90 = East (+1, 0)
  const dx = x - scenario.airbaseX;
  const dz = z - scenario.airbaseZ;
  const along = dx * sinH - dz * cosH;
  const across = dx * cosH + dz * sinH;

  const halfL = scenario.runwayLengthM * 0.62;
  const halfW = 360;
  const normAlong = Math.max(0, Math.abs(along) - halfL) / 1500;
  const normAcross = Math.max(0, Math.abs(across) - halfW) / 1400;
  const distAirbaseNorm = Math.hypot(normAlong, normAcross);
  if (distAirbaseNorm < 1) {
    const blend = smoothstep(0, 1, distAirbaseNorm);
    h = baseElevation * (1 - blend) + h * blend;
  }

  // Ensure coastal ground units sit above water level cleanly
  if (scenario.palette.hasWater) {
    for (const u of scenario.groundUnits) {
      const d = Math.hypot(x - u.x, z - u.z);
      if (d < 900) {
        const minPad = scenario.palette.waterLevelM + 18;
        if (h < minPad) {
          const padBlend = 1 - smoothstep(220, 900, d);
          h = h + (minPad - h) * padBlend;
        }
      }
    }
  }

  return h;
}
