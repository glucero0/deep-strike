import * as THREE from 'three';

export type DifficultyLevel = 'ROOKIE' | 'VETERAN' | 'ACE';

export type CameraMode = 'COCKPIT' | 'CHASE' | 'PADLOCK';

export type WeaponId =
  | 'VULCAN'
  | 'AIM9'
  | 'AIM120'
  | 'AGM65'
  | 'AGM84'
  | 'MK82'
  | 'GBU12';

export type WeaponCategory = 'GUN' | 'A2A' | 'A2G';

export type GuidanceType =
  | 'GUN'
  | 'IR_A2A'
  | 'RADAR_A2A'
  | 'LOCK_A2G'
  | 'STANDOFF_A2G'
  | 'CCIP_BOMB'
  | 'SMART_BOMB';

export interface WeaponSpec {
  id: WeaponId;
  shortName: string;
  hudCode: string;
  fullName: string;
  category: WeaponCategory;
  guidance: GuidanceType;
  description: string;
  hardpointCost: number; // 0 for internal cannon
  defaultQty: number;
  maxQty: number;
  stepQty: number;
  maxRangeM: number; // meters
  minRangeM: number; // meters
  speedMs: number; // muzzle or cruise speed in m/s
  turnRateDeg: number; // max tracking turn rate deg/s
  lockConeDeg: number; // seeker half-angle cone
  lockTimeSec: number; // base time to acquire lock
  damage: number;
  splashRadiusM: number;
  cooldownSec: number;
}

export type LoadoutCounts = Record<WeaponId, number>;

export type GroundUnitType =
  | 'PRIMARY_BUNKER'
  | 'PRIMARY_RADAR'
  | 'PRIMARY_PORT'
  | 'PRIMARY_FORTRESS'
  | 'SAM_SITE'
  | 'AAA_SITE'
  | 'SEC_DEPOT'
  | 'SEC_RADAR'
  | 'SEC_SCUD'
  | 'SEC_FUEL';

export interface GroundTargetSpec {
  id: string;
  name: string;
  code: string;
  type: GroundUnitType;
  isPrimary: boolean;
  primaryIndex?: 1 | 2;
  isOptionalSecondary?: boolean;
  x: number;
  z: number;
  headingDeg?: number;
  maxHp: number;
  minDifficulty?: DifficultyLevel; // optional extra defenses on higher difficulties
}

export interface EnemyAirWaveSpec {
  id: string;
  callsign: string;
  x: number;
  z: number;
  altM: number;
  patrolRadiusM: number;
  minDifficulty: DifficultyLevel;
  scrambleOnPrimaryDestroyed?: boolean;
}

export interface ThreatZoneSpec {
  x: number;
  z: number;
  radiusM: number;
  type: 'SAM' | 'CAP';
  label: string;
  minDifficulty: DifficultyLevel;
}

export interface ScenarioPalette {
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  waterColor: string;
  hasWater: boolean;
  waterLevelM: number;
  sunColor: number;
  ambientColor: number;
  lowColor: [number, number, number];
  midColor: [number, number, number];
  highColor: [number, number, number];
  peakColor: [number, number, number];
  mapBg: string;
  mapContour: string;
}

export interface ScenarioConfig {
  id: 'desert' | 'coastal' | 'mountain';
  title: string;
  codename: string;
  region: string;
  timeOfDay: string;
  briefingSummary: string;
  tacticalNotes: string;
  airbaseName: string;
  airbaseX: number;
  airbaseZ: number;
  runwayHeadingDeg: number; // direction aircraft faces on takeoff (0 = North/-Z, 90 = East/+X)
  runwayLengthM: number;
  runwayWidthM: number;
  radarFloorAgLM: number;
  palette: ScenarioPalette;
  groundUnits: GroundTargetSpec[];
  airWaves: EnemyAirWaveSpec[];
  threatZones: ThreatZoneSpec[];
}

export interface DifficultyProfile {
  id: DifficultyLevel;
  label: string;
  subtitle: string;
  description: string;
  playerLockTimeMult: number;
  playerLockConeMult: number;
  playerDamageTakenMult: number;
  enemyRadarLockTimeSec: number;
  enemyMissileSpeedMs: number;
  enemyMissileTurnDeg: number;
  enemyFireCooldownSec: number;
  chaffSuccessBase: number;
  flareSuccessBase: number;
  requiresTerrainMaskAndHighG: boolean;
  samRangeMult: number;
  aaaAccuracyMult: number;
  scoreMultiplier: number;
}

export type FlightModelMode = 'ARCADE' | 'SIM';

export interface ControlSettings {
  flightModel: FlightModelMode;
  invertPitch: boolean;
  mouseStickEnabled: boolean;
  muted: boolean;
  unlimitedAmmo: boolean;
}

export interface Waypoint {
  id: string;
  label: string;
  shortCode: string;
  x: number;
  z: number;
  altM: number;
  type: 'HOME' | 'PRIMARY_1' | 'PRIMARY_2';
}

export interface SimGroundEntity {
  id: string;
  name: string;
  code: string;
  type: GroundUnitType;
  isPrimary: boolean;
  primaryIndex?: 1 | 2;
  isSecondary: boolean;
  isThreat: boolean; // SAM or AAA
  threatKind?: 'SAM' | 'AAA';
  position: THREE.Vector3;
  headingRad: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  mesh: THREE.Group;
  turretMesh?: THREE.Object3D;
  intactGroup?: THREE.Object3D;
  wreckGroup?: THREE.Object3D;
  radarRangeM: number;
  fireRangeM: number;
  lockTimer: number;
  isPaintingPlayer: boolean;
  isLockingPlayer: boolean;
  fireCooldown: number;
  radarJammedTimer: number;
}

export interface SimEnemyAircraft {
  id: string;
  callsign: string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  speedMs: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  active: boolean; // false until scrambled if scramble wave
  scrambleOnPrimary: boolean;
  patrolCenter: THREE.Vector3;
  patrolAngle: number;
  patrolRadiusM: number;
  mesh: THREE.Group;
  afterburnerMesh?: THREE.Object3D;
  aiState: 'PATROL' | 'INTERCEPT' | 'DOGFIGHT' | 'EVADE';
  evadeTimer: number;
  lockTimer: number;
  isPaintingPlayer: boolean;
  isLockingPlayer: boolean;
  fireCooldown: number;
  gunCooldown: number;
  radarJammedTimer: number;
  smokeTimer: number;
}

export interface SimProjectile {
  id: string;
  isPlayer: boolean;
  weaponId: WeaponId | 'ENEMY_IR' | 'ENEMY_RADAR' | 'ENEMY_SAM' | 'ENEMY_AAA';
  guidance:
    | GuidanceType
    | 'ENEMY_IR'
    | 'ENEMY_RADAR'
    | 'ENEMY_SAM'
    | 'ENEMY_AAA';
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  speedMs: number;
  turnRateRad: number;
  damage: number;
  splashRadiusM: number;
  ageSec: number;
  maxLifeSec: number;
  targetId: string | null;
  targetIsAir: boolean;
  spoofed: boolean;
  decoyTargetPos: THREE.Vector3 | null;
  energyBleed: number; // accumulates when missile pulls hard turns against player high-G breaks
  mesh: THREE.Object3D;
  smokeAcc: number;
  sourceLabel?: string;
}

export interface SimCountermeasure {
  type: 'CHAFF' | 'FLARE';
  isPlayer: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  ageSec: number;
  maxLifeSec: number;
  mesh: THREE.Object3D;
}

export interface RwrThreat {
  id: string;
  code: 'M' | 'S' | 'A'; // MiG, SAM, AAA
  bearingRad: number; // relative to player nose (0 = ahead, +PI/2 = right)
  distanceNorm: number; // 0..1
  status: 'SEARCH' | 'LOCK' | 'LAUNCH';
}

export interface SortieStats {
  scenarioTitle: string;
  difficulty: DifficultyLevel;
  flightTimeSec: number;
  primaryDestroyed: number;
  primaryTotal: number;
  secondaryDestroyed: number;
  secondaryTotal: number;
  airKills: number;
  samKills: number;
  aaaKills: number;
  munitionsFired: Record<WeaponId, number>;
  chaffUsed: number;
  flaresUsed: number;
  shotsHit: number;
  shotsFiredNonGun: number;
  gunRoundsFired: number;
  gunHits: number;
  landedSafely: boolean;
  outcome: 'VICTORY' | 'SHOT_DOWN' | 'CRASHED' | 'ABORTED';
  outcomeReason: string;
  hullRemainingPct: number;
}
