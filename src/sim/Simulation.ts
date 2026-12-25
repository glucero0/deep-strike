import * as THREE from 'three';
import { SoundEngine } from '../audio/SoundEngine';
import { DIFFICULTY_PROFILES, difficultyRank, WORLD_HALF_M } from '../data/scenarios';
import { WEAPON_ORDER, WEAPON_SPECS } from '../data/weapons';
import {
  CameraMode,
  ControlSettings,
  DifficultyLevel,
  DifficultyProfile,
  LoadoutCounts,
  RwrThreat,
  ScenarioConfig,
  SimCountermeasure,
  SimEnemyAircraft,
  SimGroundEntity,
  SimProjectile,
  SortieStats,
  Waypoint,
  WeaponId,
} from '../types';
import { EffectsManager } from '../world/Effects';
import {
  buildAirbaseComplex,
  buildBombMesh,
  buildEnemyInterceptor,
  buildF15StrikeEagle,
  buildGroundUnitMesh,
  buildMissileMesh,
  buildTracerMesh,
  PlayerAircraftRig,
} from '../world/Models';
import { TerrainSystem } from '../world/Terrain';
import { InputManager } from './InputManager';
import { physicsConfig } from '../config';

// Conversion constants
export const MPS_TO_KNOTS = 1.94384;
export const METERS_TO_FEET = 3.28084;
export const TACTICAL_NM_METERS = 1200; // Scaled tactical nautical mile for brisk 5-8 min sorties

export interface DesignatedTargetInfo {
  id: string;
  name: string;
  code: string;
  isAir: boolean;
  isPrimary: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  hp: number;
  maxHp: number;
  distanceM: number;
  closureMs: number;
}

export interface SmartBombCue {
  valid: boolean;
  inRange: boolean;
  rangeRatio: number; // < 1 too close, 1..2 in drop zone, > 2 too far
  minDropM: number;
  maxDropM: number;
  horizDistM: number;
  steeringOffsetRad: number;
}

export interface IlsApproachCue {
  active: boolean;
  distanceM: number;
  localizerErrorNorm: number; // -1..+1
  glideslopeErrorNorm: number; // -1..+1
  headingErrorDeg: number;
  aligned: boolean;
  approachThresholdPos: THREE.Vector3;
  runwayDirVec: THREE.Vector3; // points down runway along landing direction
}

export class FlightSimulation {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly scenario: ScenarioConfig;
  public readonly difficulty: DifficultyLevel;
  public readonly diffProfile: DifficultyProfile;
  public readonly terrain: TerrainSystem;
  public readonly effects: EffectsManager;
  private readonly audio: SoundEngine;

  // Player state
  public readonly playerRig: PlayerAircraftRig;
  public playerPos = new THREE.Vector3();
  public playerVel = new THREE.Vector3();
  public playerQuat = new THREE.Quaternion();
  public speedMs = 0;
  public indicatedAirspeedMs = 0;
  public throttle = 0; // 0..1 (> 0.85 engages Afterburner)
  public enginePower = 0; // 0..1 spooled turbofan output
  public afterburner = false;
  public gearDown = true;
  public airbrakeActive = false;
  public onGround = true;
  public hasTakenOff = false;
  public playerHp = 100;
  public gLoad = 1.0;
  public peakG = 1.0;
  public aoaDeg = 0;
  public sideslipDeg = 0;
  public criticalStallKnots = 135;
  public stallSeverity = 0;
  public isStalling = false;
  public pullUpWarning = false;
  public isTerrainMasked = false;
  public verticalSpeedMs = 0;

  // Smoothed stick axes & rotational inertia rates (rad/s in body frame)
  private smoothPitch = 0;
  private smoothRoll = 0;
  private smoothYaw = 0;
  private pitchRate = 0;
  private rollRate = 0;
  private yawRate = 0;
  private stallBannerCooldown = 0;

  // Weapons & Avionics
  public ammo: LoadoutCounts;
  public readonly initialLoadout: LoadoutCounts;
  public selectedWeaponIndex = 0;
  public chaffCount = 24;
  public flareCount = 24;
  private weaponCooldown = 0;
  private cmCooldown = 0;

  // Target lock & CCIP / Smart cues
  public designatedTargetId: string | null = null;
  public designatedIsAir = false;
  public lockProgress = 0; // 0..1
  public isWeaponLocked = false;
  public ccipImpactPos: THREE.Vector3 | null = null;
  public ccipTimeToImpact = 0;
  public gunLeadPos: THREE.Vector3 | null = null;
  public smartBombCue: SmartBombCue = {
    valid: false,
    inRange: false,
    rangeRatio: 0,
    minDropM: 0,
    maxDropM: 0,
    horizDistM: 0,
    steeringOffsetRad: 0,
  };

  // Navigation & ILS
  public waypoints: Waypoint[] = [];
  public activeWaypointIndex = 1; // Starts pointing at Primary Target 1
  public ilsCue: IlsApproachCue = {
    active: false,
    distanceM: 0,
    localizerErrorNorm: 0,
    glideslopeErrorNorm: 0,
    headingErrorDeg: 0,
    aligned: false,
    approachThresholdPos: new THREE.Vector3(),
    runwayDirVec: new THREE.Vector3(0, 0, -1),
  };

  // World entities
  public groundEntities: SimGroundEntity[] = [];
  public enemyAircraft: SimEnemyAircraft[] = [];
  public projectiles: SimProjectile[] = [];
  public countermeasures: SimCountermeasure[] = [];
  public rwrThreats: RwrThreat[] = [];
  public inboundMissileAlert = false;
  private airbaseRadarBar: THREE.Object3D | null = null;

  // Camera & HUD messages
  public cameraMode: CameraMode = 'COCKPIT';
  private chaseCamPos = new THREE.Vector3();
  public statusBannerText = 'CLEARED FOR TAKEOFF // THROTTLE UP [W] - PULL UP [DOWN ARROW] AT 145 KTS';
  public statusBannerTimer = 9.0;
  public hitFlashTimer = 0;

  // Mission lifecycle
  public flightTimeSec = 0;
  public endingSequence = false;
  private endingTimer = 0;
  private pendingOutcome: SortieStats['outcome'] | null = null;
  private pendingReason = '';
  public isFinished = false;
  public finalStats: SortieStats | null = null;
  public rtbPopupTriggered = false;

  // Telemetry stats
  private munitionsFired: Record<WeaponId, number> = {
    VULCAN: 0,
    AIM9: 0,
    AIM120: 0,
    AGM65: 0,
    AGM84: 0,
    MK82: 0,
    GBU12: 0,
  };
  private shotsHit = 0;
  private shotsFiredNonGun = 0;
  private gunRoundsFired = 0;
  private gunHits = 0;
  private chaffUsed = 0;
  private flaresUsed = 0;
  private uidCounter = 1;

  constructor(
    scenario: ScenarioConfig,
    difficulty: DifficultyLevel,
    loadout: LoadoutCounts,
    audio: SoundEngine
  ) {
    this.scenario = scenario;
    this.difficulty = difficulty;
    this.diffProfile = DIFFICULTY_PROFILES[difficulty];
    this.audio = audio;
    this.initialLoadout = { ...loadout };
    this.ammo = { ...loadout };

    // Select first weapon with ammo (default to AIM-120 or AGM-65 or Vulcan)
    this.selectedWeaponIndex = WEAPON_ORDER.indexOf('AIM120');
    if (this.ammo[WEAPON_ORDER[this.selectedWeaponIndex]] <= 0) {
      this.selectedWeaponIndex = 0;
    }

    // Build Three.js Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(scenario.palette.skyHorizon);
    this.scene.fog = new THREE.FogExp2(scenario.palette.fogColor, 0.000034);

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / Math.max(1, window.innerHeight),
      1.2,
      95000
    );

    // Crisp VGA directional sun & ambient hemisphere light
    const hemi = new THREE.HemisphereLight(
      scenario.palette.sunColor,
      scenario.palette.ambientColor,
      0.88
    );
    this.scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(scenario.palette.sunColor, 1.35);
    sunLight.position.set(16000, 22000, -24000);
    this.scene.add(sunLight);

    // Terrain & Effects
    this.terrain = new TerrainSystem(scenario);
    this.scene.add(this.terrain.group);

    this.effects = new EffectsManager();
    this.scene.add(this.effects.group);

    // Airbase
    const airbaseGroundY = this.terrain.getHeightAt(scenario.airbaseX, scenario.airbaseZ);
    const airbase = buildAirbaseComplex(scenario, airbaseGroundY);
    this.scene.add(airbase.group);
    this.airbaseRadarBar = airbase.radarBar;

    // Player F-15E Strike Eagle
    this.playerRig = buildF15StrikeEagle();
    this.scene.add(this.playerRig.root);
    this.positionPlayerOnRunwayStart(airbaseGroundY);

    // Spawn Ground Targets, SAMs, AAA, and Enemy Air Waves
    this.spawnMissionEntities();
    this.buildWaypoints();

    // Initialize chase camera position behind player
    this.chaseCamPos.copy(this.playerPos).add(new THREE.Vector3(0, 12, 35));
    this.updateCamera(0.016);
  }

  public get selectedWeaponId(): WeaponId {
    return WEAPON_ORDER[this.selectedWeaponIndex];
  }

  public get selectedWeaponSpec() {
    return WEAPON_SPECS[this.selectedWeaponId];
  }

  public get airspeedKnots(): number {
    return this.speedMs * MPS_TO_KNOTS;
  }

  public get altitudeFeet(): number {
    return this.playerPos.y * METERS_TO_FEET;
  }

  public get radarAltFeet(): number {
    const g = this.terrain.getHeightAt(this.playerPos.x, this.playerPos.z);
    return Math.max(0, (this.playerPos.y - g) * METERS_TO_FEET);
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  public destroy(): void {
    this.audio.stopFlightLoop();
    this.effects.clear();
  }

  public setBanner(msg: string, durationSec: number = 4.0): void {
    this.statusBannerText = msg;
    this.statusBannerTimer = durationSec;
  }

  private positionPlayerOnRunwayStart(airbaseGroundY: number): void {
    const hRad = (this.scenario.runwayHeadingDeg * Math.PI) / 180;
    const fwdX = Math.sin(hRad);
    const fwdZ = -Math.cos(hRad);

    // Place near departure threshold pointing down the 2,500m runway
    const startOffset = -this.scenario.runwayLengthM * 0.41;
    const sx = this.scenario.airbaseX + fwdX * startOffset;
    const sz = this.scenario.airbaseZ + fwdZ * startOffset;

    this.playerPos.set(sx, airbaseGroundY + 2.75, sz);
    this.playerQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -hRad);
    this.playerVel.set(0, 0, 0);
    this.speedMs = 0;
    this.indicatedAirspeedMs = 0;
    this.throttle = 0;
    this.enginePower = 0;
    this.afterburner = false;
    this.gearDown = true;
    this.onGround = true;
    this.hasTakenOff = false;
    this.aoaDeg = 0;
    this.sideslipDeg = 0;
    this.stallSeverity = 0;
    this.isStalling = false;
    this.pitchRate = 0;
    this.rollRate = 0;
    this.yawRate = 0;
    this.stallBannerCooldown = 0;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.quaternion.copy(this.playerQuat);
  }

  private spawnMissionEntities(): void {
    const reqRank = difficultyRank(this.difficulty);

    for (const spec of this.scenario.groundUnits) {
      if (spec.minDifficulty && difficultyRank(spec.minDifficulty) > reqRank) {
        continue;
      }

      const gy = this.terrain.getHeightAt(spec.x, spec.z);
      const built = buildGroundUnitMesh(spec.type);
      built.root.position.set(spec.x, gy, spec.z);
      if (spec.headingDeg) {
        built.root.rotation.y = -(spec.headingDeg * Math.PI) / 180;
      }
      this.scene.add(built.root);

      const isSam = spec.type === 'SAM_SITE';
      const isAaa = spec.type === 'AAA_SITE';

      this.groundEntities.push({
        id: spec.id,
        name: spec.name,
        code: spec.code,
        type: spec.type,
        isPrimary: spec.isPrimary,
        primaryIndex: spec.primaryIndex,
        isSecondary: Boolean(spec.isOptionalSecondary),
        isThreat: isSam || isAaa,
        threatKind: isSam ? 'SAM' : isAaa ? 'AAA' : undefined,
        position: new THREE.Vector3(spec.x, gy + 12, spec.z),
        headingRad: ((spec.headingDeg || 0) * Math.PI) / 180,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        destroyed: false,
        mesh: built.root,
        turretMesh: built.turret,
        intactGroup: built.intactGroup,
        wreckGroup: built.wreckGroup,
        radarRangeM: isSam
          ? 8600 * this.diffProfile.samRangeMult
          : isAaa
          ? 3800
          : 0,
        fireRangeM: isSam
          ? 6900 * this.diffProfile.samRangeMult
          : isAaa
          ? 2900
          : 0,
        lockTimer: 0,
        isPaintingPlayer: false,
        isLockingPlayer: false,
        fireCooldown: 2 + Math.random() * 3,
        radarJammedTimer: 0,
      });
    }

    for (const wave of this.scenario.airWaves) {
      if (difficultyRank(wave.minDifficulty) > reqRank) {
        continue;
      }

      const built = buildEnemyInterceptor();
      const gy = this.terrain.getHeightAt(wave.x, wave.z);
      const startY = Math.max(gy + 550, wave.altM);
      const pos = new THREE.Vector3(wave.x, startY, wave.z);
      const active = !wave.scrambleOnPrimaryDestroyed;
      built.root.position.copy(pos);
      built.root.visible = active;
      this.scene.add(built.root);

      const initAngle = Math.random() * Math.PI * 2;
      const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), initAngle);

      this.enemyAircraft.push({
        id: wave.id,
        callsign: wave.callsign,
        position: pos,
        velocity: new THREE.Vector3(0, 0, -210).applyQuaternion(quat),
        quaternion: quat,
        speedMs: 215,
        hp: 100,
        maxHp: 100,
        destroyed: false,
        active,
        scrambleOnPrimary: Boolean(wave.scrambleOnPrimaryDestroyed),
        patrolCenter: new THREE.Vector3(wave.x, startY, wave.z),
        patrolAngle: initAngle,
        patrolRadiusM: wave.patrolRadiusM,
        mesh: built.root,
        afterburnerMesh: built.afterburner,
        aiState: 'PATROL',
        evadeTimer: 0,
        lockTimer: 0,
        isPaintingPlayer: false,
        isLockingPlayer: false,
        fireCooldown: 4 + Math.random() * 4,
        gunCooldown: 0,
        radarJammedTimer: 0,
        smokeTimer: 0,
      });
    }
  }

  private buildWaypoints(): void {
    const pri1 = this.groundEntities.find((g) => g.primaryIndex === 1);
    const pri2 = this.groundEntities.find((g) => g.primaryIndex === 2);
    const baseAlt = this.terrain.getHeightAt(this.scenario.airbaseX, this.scenario.airbaseZ);

    this.waypoints = [
      {
        id: 'wp-home',
        label: this.scenario.airbaseName,
        shortCode: 'WP0 RTB',
        x: this.scenario.airbaseX,
        z: this.scenario.airbaseZ,
        altM: baseAlt + 20,
        type: 'HOME',
      },
    ];

    if (pri1) {
      this.waypoints.push({
        id: 'wp-pri1',
        label: pri1.name,
        shortCode: 'WP1 PRI-1',
        x: pri1.position.x,
        z: pri1.position.z,
        altM: pri1.position.y,
        type: 'PRIMARY_1',
      });
    }
    if (pri2) {
      this.waypoints.push({
        id: 'wp-pri2',
        label: pri2.name,
        shortCode: 'WP2 PRI-2',
        x: pri2.position.x,
        z: pri2.position.z,
        altM: pri2.position.y,
        type: 'PRIMARY_2',
      });
    }

    this.activeWaypointIndex = this.waypoints.length > 1 ? 1 : 0;
  }

  public getPrimaryObjectivesState(): { pri1Destroyed: boolean; pri2Destroyed: boolean; allPrimaryDone: boolean } {
    const p1 = this.groundEntities.find((g) => g.primaryIndex === 1);
    const p2 = this.groundEntities.find((g) => g.primaryIndex === 2);
    const pri1Destroyed = p1 ? p1.destroyed : true;
    const pri2Destroyed = p2 ? p2.destroyed : true;
    return {
      pri1Destroyed,
      pri2Destroyed,
      allPrimaryDone: pri1Destroyed && pri2Destroyed,
    };
  }

  public cycleWeapon(step: number = 1): void {
    const len = WEAPON_ORDER.length;
    this.selectedWeaponIndex = (this.selectedWeaponIndex + step + len) % len;
    this.lockProgress = 0;
    this.isWeaponLocked = false;
    this.audio.playUiClick(true);

    // Auto-switch target category if current target doesn't match A2A vs A2G weapon
    const cat = this.selectedWeaponSpec.category;
    if (cat === 'A2A' && this.designatedTargetId && !this.designatedIsAir) {
      this.designateBoresightOrNearestTarget();
    } else if (cat === 'A2G' && this.designatedTargetId && this.designatedIsAir) {
      this.designateBoresightOrNearestTarget();
    }
  }

  public selectWeaponDirect(index: number): void {
    if (index >= 0 && index < WEAPON_ORDER.length) {
      this.selectedWeaponIndex = index;
      this.lockProgress = 0;
      this.isWeaponLocked = false;
      this.audio.playUiClick(true);
    }
  }

  public cycleCameraMode(): void {
    if (this.cameraMode === 'COCKPIT') {
      this.cameraMode = 'CHASE';
    } else if (this.cameraMode === 'CHASE') {
      this.cameraMode = this.designatedTargetId ? 'PADLOCK' : 'COCKPIT';
    } else {
      this.cameraMode = 'COCKPIT';
    }
    this.audio.playUiClick(false);
    this.setBanner(
      this.cameraMode === 'COCKPIT'
        ? 'CAMERA: COCKPIT HUD VIEW'
        : this.cameraMode === 'CHASE'
        ? 'CAMERA: EXTERNAL CHASE VIEW'
        : 'CAMERA: TARGET PADLOCK VIEW',
      2.0
    );
  }

  public setCameraMode(mode: CameraMode): void {
    if (mode === 'PADLOCK' && !this.designatedTargetId) {
      this.setBanner('NO TARGET DESIGNATED FOR PADLOCK VIEW', 2.0);
      return;
    }
    this.cameraMode = mode;
    this.audio.playUiClick(false);
  }

  public cycleWaypoint(): void {
    if (this.waypoints.length === 0) return;
    this.activeWaypointIndex = (this.activeWaypointIndex + 1) % this.waypoints.length;
    const wp = this.waypoints[this.activeWaypointIndex];
    this.audio.playUiClick(true);
    this.setBanner(`NAV STEERING: ${wp.shortCode} // ${wp.label}`, 2.6);
  }

  public toggleGear(): void {
    if (this.onGround && this.speedMs < 65) {
      this.setBanner('CANNOT RETRACT LANDING GEAR ON RUNWAY', 2.0);
      return;
    }
    this.gearDown = !this.gearDown;
    this.audio.playGearToggle(this.gearDown);
    this.setBanner(this.gearDown ? 'LANDING GEAR DOWN & LOCKED' : 'LANDING GEAR RETRACTED', 2.2);
  }

  /**
   * Locks target closest to HUD boresight matching current weapon mode (or any valid target).
   */
  public designateBoresightOrNearestTarget(): void {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const cat = this.selectedWeaponSpec.category;
    const preferAir = cat === 'A2A';
    const preferGround = cat === 'A2G';

    let bestId: string | null = null;
    let bestIsAir = false;
    let bestScore = Infinity;

    const consider = (id: string, pos: THREE.Vector3, isAir: boolean, priorityBonus: number) => {
      const toTgt = pos.clone().sub(this.playerPos);
      const dist = toTgt.length();
      if (dist > 18000 || dist < 20) return;
      toTgt.divideScalar(dist);
      const cosAng = forward.dot(toTgt);
      const angleRad = Math.acos(Math.max(-1, Math.min(1, cosAng)));

      // Prefer targets inside 35 deg forward cone; otherwise allow 360 nearest acquisition
      const inConePenalty = angleRad < 0.62 ? angleRad * 3500 : 4000 + angleRad * 5000;
      const score = inConePenalty + dist * 0.45 - priorityBonus;
      if (score < bestScore) {
        bestScore = score;
        bestId = id;
        bestIsAir = isAir;
      }
    };

    if (!preferGround) {
      for (const air of this.enemyAircraft) {
        if (!air.destroyed && air.active) {
          consider(air.id, air.position, true, preferAir ? 4500 : 800);
        }
      }
    }

    if (!preferAir) {
      for (const g of this.groundEntities) {
        if (!g.destroyed) {
          const bonus =
            (preferGround ? 3500 : 0) + (g.isPrimary ? 900 : g.isThreat ? 750 : 300);
          consider(g.id, g.position, false, bonus);
        }
      }
    }

    // Fallback if preferred pool was empty
    if (!bestId) {
      for (const air of this.enemyAircraft) {
        if (!air.destroyed && air.active) consider(air.id, air.position, true, 0);
      }
      for (const g of this.groundEntities) {
        if (!g.destroyed) consider(g.id, g.position, false, 0);
      }
    }

    this.designatedTargetId = bestId;
    this.designatedIsAir = bestIsAir;
    this.lockProgress = 0;
    this.isWeaponLocked = false;
    if (bestId) {
      this.audio.playUiClick(true);
    }
  }

  public cycleNextTarget(): void {
    const cat = this.selectedWeaponSpec.category;
    const pool: { id: string; isAir: boolean; dist: number }[] = [];

    const addAir = () => {
      for (const a of this.enemyAircraft) {
        if (!a.destroyed && a.active) {
          pool.push({ id: a.id, isAir: true, dist: a.position.distanceTo(this.playerPos) });
        }
      }
    };
    const addGround = () => {
      for (const g of this.groundEntities) {
        if (!g.destroyed) {
          pool.push({ id: g.id, isAir: false, dist: g.position.distanceTo(this.playerPos) });
        }
      }
    };

    if (cat === 'A2A') {
      addAir();
      if (pool.length === 0) addGround();
    } else if (cat === 'A2G') {
      addGround();
      if (pool.length === 0) addAir();
    } else {
      addAir();
      addGround();
    }

    pool.sort((a, b) => a.dist - b.dist);
    if (pool.length === 0) {
      this.designatedTargetId = null;
      return;
    }

    const curIdx = pool.findIndex((p) => p.id === this.designatedTargetId);
    const next = pool[(curIdx + 1) % pool.length];
    this.designatedTargetId = next.id;
    this.designatedIsAir = next.isAir;
    this.lockProgress = 0;
    this.isWeaponLocked = false;
    this.audio.playUiClick(true);
  }

  public getDesignatedTargetInfo(): DesignatedTargetInfo | null {
    if (!this.designatedTargetId) return null;

    if (this.designatedIsAir) {
      const air = this.enemyAircraft.find((a) => a.id === this.designatedTargetId && !a.destroyed && a.active);
      if (!air) return null;
      const relPos = air.position.clone().sub(this.playerPos);
      const dist = Math.max(1, relPos.length());
      const relVel = this.playerVel.clone().sub(air.velocity);
      const closure = relVel.dot(relPos.divideScalar(dist));
      return {
        id: air.id,
        name: `${air.callsign} MIG-29`,
        code: air.callsign,
        isAir: true,
        isPrimary: false,
        position: air.position,
        velocity: air.velocity,
        hp: air.hp,
        maxHp: air.maxHp,
        distanceM: dist,
        closureMs: closure,
      };
    }

    const g = this.groundEntities.find((e) => e.id === this.designatedTargetId && !e.destroyed);
    if (!g) return null;
    const relPos = g.position.clone().sub(this.playerPos);
    const dist = Math.max(1, relPos.length());
    const closure = this.playerVel.dot(relPos.divideScalar(dist));
    return {
      id: g.id,
      name: g.name,
      code: g.code,
      isAir: false,
      isPrimary: g.isPrimary,
      position: g.position,
      velocity: new THREE.Vector3(),
      hp: g.hp,
      maxHp: g.maxHp,
      distanceM: dist,
      closureMs: closure,
    };
  }

  public update(dtRaw: number, input: InputManager, settings: ControlSettings): void {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));

    if (this.airbaseRadarBar) {
      this.airbaseRadarBar.rotation.y += dt * 1.8;
    }

    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer = Math.max(0, this.statusBannerTimer - dt);
    }
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    }

    if (this.endingSequence) {
      this.effects.update(dt);
      this.endingTimer -= dt;
      this.camera.position.y += dt * 14;
      this.camera.lookAt(this.playerPos);
      if (this.endingTimer <= 0 && !this.isFinished) {
        this.finalizeSortie(this.pendingOutcome || 'CRASHED', this.pendingReason);
      }
      return;
    }

    this.flightTimeSec += dt;

    // Handle discrete cockpit hotkeys
    this.handleDiscreteInputs(input, settings);

    // Sample continuous axes & update F-15E flight dynamics
    const axes = input.sampleAxes(settings);
    this.updatePlayerFlightModel(dt, axes, settings);

    // Update terrain masking status
    const groundY = this.terrain.getHeightAt(this.playerPos.x, this.playerPos.z);
    const aglM = this.playerPos.y - groundY;
    this.isTerrainMasked = !this.onGround && aglM < this.scenario.radarFloorAgLM;

    // Update avionics, target lock, CCIP, Smart Bomb cue, and ILS
    this.updateAvionicsAndLock(dt);
    this.updateIlsApproachCue();

    // Handle weapon firing
    this.weaponCooldown = Math.max(0, this.weaponCooldown - dt);
    this.cmCooldown = Math.max(0, this.cmCooldown - dt);
    const isVulcan = this.selectedWeaponId === 'VULCAN';
    let gunFiringNow = false;

    if (isVulcan) {
      if (axes.fireHeld && (this.ammo.VULCAN > 0 || settings.unlimitedAmmo) && !this.onGround) {
        gunFiringNow = true;
        if (this.weaponCooldown <= 0) {
          this.fireSelectedWeapon(settings);
        }
      }
    } else if (
      input.consumePress('Space') ||
      input.consumePress('Enter') ||
      input.consumePress('MouseFire') ||
      input.consumePress('GamepadFire')
    ) {
      this.fireSelectedWeapon(settings);
    }

    // Update countermeasures, projectiles, enemy AI, and RWR
    this.updateCountermeasures(dt);
    this.updateProjectiles(dt);
    this.updateGroundDefenses(dt);
    this.updateEnemyAircraft(dt);
    this.compileRwrThreats();
    this.effects.update(dt);

    // Update camera & continuous cockpit audio
    this.updateCamera(dt);
    this.syncAudio(dt, gunFiringNow);
  }

  private handleDiscreteInputs(input: InputManager, settings: ControlSettings): void {
    if (input.consumePress('KeyC')) this.cycleWeapon(1);
    if (input.consumePress('Digit1')) this.selectWeaponDirect(0);
    if (input.consumePress('Digit2')) this.selectWeaponDirect(1);
    if (input.consumePress('Digit3')) this.selectWeaponDirect(2);
    if (input.consumePress('Digit4')) this.selectWeaponDirect(3);
    if (input.consumePress('Digit5')) this.selectWeaponDirect(4);
    if (input.consumePress('Digit6')) this.selectWeaponDirect(5);
    if (input.consumePress('Digit7')) this.selectWeaponDirect(6);

    if (input.consumePress('KeyV')) this.cycleCameraMode();
    if (input.consumePress('F1') || input.consumePress('Digit8')) this.setCameraMode('COCKPIT');
    if (input.consumePress('F2') || input.consumePress('Digit9')) this.setCameraMode('CHASE');
    if (input.consumePress('F3') || input.consumePress('Digit0')) this.setCameraMode('PADLOCK');

    if (input.consumePress('KeyT') || input.consumePress('KeyX')) this.designateBoresightOrNearestTarget();
    if (input.consumePress('Tab') || input.consumePress('KeyY')) this.cycleNextTarget();
    if (input.consumePress('KeyN')) this.cycleWaypoint();
    if (input.consumePress('KeyG')) this.toggleGear();

    if (input.consumePress('KeyE')) this.deployCountermeasure('CHAFF', settings);
    if (input.consumePress('KeyF')) this.deployCountermeasure('FLARE', settings);
    if (input.consumePress('KeyQ')) {
      this.deployCountermeasure('CHAFF', settings);
      this.deployCountermeasure('FLARE', settings);
    }
  }

  private computeAircraftMassAndStores(): { massKg: number; storesDrag: number } {
    // Loaded F-15E Strike Eagle base combat weight (airframe + internal fuel + crew)
    let massKg = 19800;
    let storesDrag = 0;
    for (const id of WEAPON_ORDER) {
      const spec = WEAPON_SPECS[id];
      const qty = this.ammo[id] || 0;
      if (spec.hardpointCost > 0 && qty > 0) {
        const pts = qty * spec.hardpointCost;
        massKg += pts * 265;
        storesDrag += pts * 0.00045;
      } else if (id === 'VULCAN' && qty > 0) {
        massKg += qty * 0.26;
      }
    }
    return { massKg, storesDrag };
  }

  /**
   * Evaluates aerodynamic lift (CL) and drag (CD) coefficients directly from
   * Angle of Attack, sideslip, Mach number, configuration (gear/flaps/airbrake), and stall state.
   */
  private evaluateAerodynamics(
    aoaDeg: number,
    betaRad: number,
    mach: number,
    storesDrag: number,
    stallSeverity: number
  ): { cl: number; cd: number; critAoaDeg: number; zeroLiftAoaDeg: number } {
    const zeroLiftAoaDeg = this.gearDown ? -3.6 : -1.2;
    const critAoaDeg = this.gearDown ? 18.0 : 16.5;
    const negCritAoaDeg = -13.0;

    const posSpan = critAoaDeg - zeroLiftAoaDeg;
    const clMax = 0.095 * posSpan * 0.82; // ~1.38 clean, ~1.68 gear/flaps down
    const effAoa = aoaDeg - zeroLiftAoaDeg;

    let cl = 0;
    if (aoaDeg <= critAoaDeg && aoaDeg >= negCritAoaDeg) {
      if (effAoa >= 0) {
        const u = Math.min(1, effAoa / posSpan);
        cl = 0.095 * effAoa * (1 - 0.18 * u * u);
      } else {
        const negSpan = Math.max(1, zeroLiftAoaDeg - negCritAoaDeg);
        const u = Math.min(1, -effAoa / negSpan);
        cl = 0.082 * effAoa * (1 - 0.2 * u * u);
      }
    } else if (aoaDeg > critAoaDeg) {
      // Post-stall wing flow separation: sharp drop from peak CL into separated flat-plate regime
      const excess = aoaDeg - critAoaDeg;
      const attachedRemain = Math.max(0.28, Math.exp(-excess / 7.0));
      const aoaRadClamped = (Math.min(85, Math.max(0, aoaDeg)) * Math.PI) / 180;
      const flatPlate = 0.58 * Math.sin(2 * aoaRadClamped);
      cl = clMax * attachedRemain * 0.65 + flatPlate * 0.35;
    } else {
      const excess = negCritAoaDeg - aoaDeg;
      const negPeak = -0.082 * (zeroLiftAoaDeg - negCritAoaDeg) * 0.8;
      cl = negPeak * Math.max(0.3, Math.exp(-excess / 7.0));
    }

    // Enforced stall flow detachment degrades lift until pilot unloads AOA & recovers airspeed
    if (stallSeverity > 0) {
      cl *= 1 - 0.52 * stallSeverity;
    }

    // Parasitic + Configuration + Wave + AOA-Induced + Post-Stall Pressure Drag
    let cd = 0.052 + storesDrag;
    if (this.gearDown) cd += 0.052;
    if (this.airbrakeActive) cd += 0.115;

    if (mach > 0.88) {
      const dm = mach - 0.88;
      cd += dm * dm * 0.28;
    }

    const aoaRad = (aoaDeg * Math.PI) / 180;
    // Induced vortex drag (~CL^2 / (pi * AR * e)) + high-alpha pressure drag
    cd += 0.22 * cl * cl + 0.68 * aoaRad * aoaRad;
    cd += 0.38 * betaRad * betaRad;

    if (aoaDeg > critAoaDeg) {
      const overRad = ((Math.min(75, aoaDeg) - critAoaDeg) * Math.PI) / 180;
      cd += 1.35 * Math.sin(overRad) * Math.sin(overRad) + 0.24 * Math.min(1, (aoaDeg - critAoaDeg) / 10);
    } else if (aoaDeg < negCritAoaDeg) {
      const underRad = ((negCritAoaDeg - Math.max(-75, aoaDeg)) * Math.PI) / 180;
      cd += 1.15 * Math.sin(underRad) * Math.sin(underRad);
    }

    if (stallSeverity > 0) {
      cd += 0.18 * stallSeverity;
    }

    return { cl, cd, critAoaDeg, zeroLiftAoaDeg };
  }

  private updatePlayerFlightModel(
    dt: number,
    axes: {
      pitch: number;
      roll: number;
      yaw: number;
      throttleDelta: number;
      airbrake: boolean;
    },
    settings: ControlSettings
  ): void {
    const SEA_LEVEL_RHO = 1.225;
    const WING_AREA_M2 = 56.5;
    const GRAVITY = 9.81;

    if (this.stallBannerCooldown > 0) {
      this.stallBannerCooldown = Math.max(0, this.stallBannerCooldown - dt);
    }

    // Throttle command & realistic twin-turbofan spool lag
    this.throttle = Math.max(0, Math.min(1, this.throttle + axes.throttleDelta * 0.58 * dt));
    const spoolRate = this.throttle > this.enginePower ? 2.1 : 2.9;
    this.enginePower += (this.throttle - this.enginePower) * Math.min(1, spoolRate * dt);
    this.afterburner = this.throttle > 0.85 && this.enginePower > 0.8;
    this.airbrakeActive = axes.airbrake;

    // Smooth control surface deflection (weighty hydraulic actuator feel)
    const resp = settings.flightModel === 'ARCADE' ? 20 * dt : 8.5 * dt;
    this.smoothPitch += (axes.pitch - this.smoothPitch) * Math.min(1, resp);
    this.smoothRoll += (axes.roll - this.smoothRoll) * Math.min(1, resp * 1.15);
    this.smoothYaw += (axes.yaw - this.smoothYaw) * Math.min(1, resp);

    // Visual control surfaces & rig parts
    this.playerRig.gearGroup.visible = this.gearDown;
    this.playerRig.afterburnerGroup.visible = this.afterburner && !this.endingSequence;
    if (this.afterburner) {
      const flicker = 0.92 + Math.random() * 0.22;
      this.playerRig.afterburnerGroup.scale.set(1, 1, flicker);
    }
    this.playerRig.airbrakeMesh.rotation.x = this.airbrakeActive ? 0.72 : 0;
    this.playerRig.leftElevon.rotation.x = -Math.PI / 2 + this.smoothPitch * 0.25 - this.smoothRoll * 0.15;
    this.playerRig.rightElevon.rotation.x = -Math.PI / 2 + this.smoothPitch * 0.25 + this.smoothRoll * 0.15;
    this.playerRig.root.visible = this.cameraMode === 'CHASE';

    if (this.cameraMode === 'CHASE' && this.speedMs > 40 && !this.endingSequence) {
      // Wingtip contrails
      const leftWingtip = this.playerPos.clone().add(new THREE.Vector3(-8.6, 0.25, 4.0).applyQuaternion(this.playerQuat));
      const rightWingtip = this.playerPos.clone().add(new THREE.Vector3(8.6, 0.25, 4.0).applyQuaternion(this.playerQuat));
      this.effects.spawnContrail(leftWingtip);
      this.effects.spawnContrail(rightWingtip);

      // Engine exhausts
      const leftExhaust = this.playerPos.clone().add(new THREE.Vector3(-0.9, 0.02, 7.5).applyQuaternion(this.playerQuat));
      const rightExhaust = this.playerPos.clone().add(new THREE.Vector3(0.9, 0.02, 7.5).applyQuaternion(this.playerQuat));
      this.effects.spawnExhaust(leftExhaust);
      this.effects.spawnExhaust(rightExhaust);
    }

    // Mass, stores drag, atmosphere & engine thrust
    const { massKg, storesDrag } = this.computeAircraftMassAndStores();
    const weightN = massKg * GRAVITY;
    const inertiaScale = settings.flightModel === 'ARCADE' ? 1.0 : 22000 / massKg;

    const rhoRatio = Math.max(0.28, Math.exp(-Math.max(0, this.playerPos.y) / 9200));
    const airDensity = SEA_LEVEL_RHO * rhoRatio;
    const sqrtRho = Math.sqrt(rhoRatio);

    const dryFrac = Math.min(1, this.enginePower / 0.85);
    const abFrac = this.afterburner ? Math.max(0, (this.enginePower - 0.85) / 0.15) : 0;
    const thrustAltitudeFactor = Math.pow(rhoRatio, 0.82);
    const thrustN = (dryFrac * 155000 + abFrac * 68000) * thrustAltitudeFactor;

    if (this.onGround) {
      // ================= HEAVY RUNWAY GROUND ROLL PHYSICS =================
      this.pitchRate = 0;
      this.rollRate = 0;
      this.yawRate = 0;
      this.isStalling = false;
      this.stallSeverity = 0;
      this.sideslipDeg = 0;
      this.pullUpWarning = false;

      // Nosewheel steering on runway (effective at taxi/roll speeds, tapers at high speed)
      const steerInput = this.smoothYaw + this.smoothRoll * 0.45;
      const steerAuthority = Math.min(1, this.speedMs / 16) * Math.max(0.35, 1 - this.speedMs / 140);
      const steerRate = steerInput * steerAuthority * 0.82;
      const yawQ = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        -steerRate * dt
      );
      this.playerQuat.premultiply(yawQ).normalize();

      // Stabilator nosewheel rotation above ~122 kts (63 m/s), capped at 12.5 deg main-gear attitude
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
      const flatFwd = new THREE.Vector3(forward.x, 0, forward.z).normalize();
      const curPitchRad = Math.asin(Math.max(-1, Math.min(1, forward.y)));

      if (this.speedMs > 62 && this.smoothPitch > 0.1) {
        const rotAuthority = Math.min(1, (this.speedMs - 62) / 18);
        const maxGroundPitchRad = (12.5 * Math.PI) / 180;
        const desiredDelta =
          curPitchRad < maxGroundPitchRad
            ? this.smoothPitch * 0.78 * rotAuthority * dt
            : 0;
        if (desiredDelta > 0) {
          const pitchUpQ = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0),
            desiredDelta
          );
          this.playerQuat.multiply(pitchUpQ).normalize();
        }
      } else {
        // Settle nosewheel smoothly back onto runway tarmac
        const targetQ = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 0, -1),
          flatFwd
        );
        this.playerQuat.slerp(targetQ, Math.min(1, 5.5 * dt));
      }

      const newFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
      const newFlatFwd = new THREE.Vector3(newFwd.x, 0, newFwd.z).normalize();
      const runwayPitchDeg = Math.max(
        0,
        Math.asin(Math.max(-1, Math.min(1, newFwd.y))) * (180 / Math.PI)
      );

      // True dynamic pressure, wing lift & aerodynamic drag on the runway
      this.indicatedAirspeedMs = this.speedMs * sqrtRho;
      const q = 0.5 * airDensity * this.speedMs * this.speedMs;
      const mach = this.speedMs / 340.3;
      const aero = this.evaluateAerodynamics(runwayPitchDeg, 0, mach, storesDrag, 0);
      const liftN = q * WING_AREA_M2 * aero.cl;
      const aeroDragN = q * WING_AREA_M2 * aero.cd;

      // Rolling tire resistance decreases as wings unload weight; wheel brakes engage with [B]
      const weightOnWheelsN = Math.max(0, weightN - liftN);
      const configFric = physicsConfig?.['Landing Difficulty & Physics']?.['Surface Friction Coefficient'] ?? 0.7;
      const brakeFrictionCoeff = this.airbrakeActive ? configFric : 0;
      const wheelDragN =
        weightOnWheelsN * (0.022 + brakeFrictionCoeff) + (this.airbrakeActive ? 26000 : 0);

      const netForceN = thrustN * Math.cos((runwayPitchDeg * Math.PI) / 180) - aeroDragN - wheelDragN;
      this.speedMs = Math.max(0, this.speedMs + (netForceN / massKg) * dt);
      this.indicatedAirspeedMs = this.speedMs * sqrtRho;

      const baseCritEasMs = (this.gearDown ? 63.5 : 68.5) * Math.sqrt(massKg / 22500);
      this.criticalStallKnots = (baseCritEasMs / sqrtRho) * MPS_TO_KNOTS;

      // Ground velocity runs horizontally along the runway surface so AOA is preserved seamlessly at liftoff!
      this.playerVel.copy(newFlatFwd).multiplyScalar(this.speedMs);
      this.playerPos.addScaledVector(this.playerVel, dt);

      const newGroundY = this.terrain.getHeightAt(this.playerPos.x, this.playerPos.z);
      this.playerPos.y = newGroundY + 2.75;
      this.verticalSpeedMs = 0;
      this.gLoad = 1.0;
      this.aoaDeg = runwayPitchDeg;

      // Liftoff condition: true aerodynamic wing lift + vertical thrust exceeds aircraft weight!
      const verticalLiftTotalN = liftN + thrustN * Math.max(0, newFwd.y);
      if (verticalLiftTotalN > weightN * 1.015 && (newFwd.y > 0.055 || this.speedMs > 92)) {
        this.onGround = false;
        this.playerPos.y += 0.35;
        this.playerVel.y = Math.max(0.8, ((verticalLiftTotalN - weightN) / massKg) * 0.25);
        this.speedMs = this.playerVel.length();
        if (!this.hasTakenOff) {
          this.hasTakenOff = true;
          this.setBanner('AIRBORNE // RETRACT GEAR [G] & BUILD AIRSPEED BEFORE CLIMBING', 4.8);
        }
      }

      // Check if player taxied off runway at high speed into rough terrain
      if (this.speedMs > 55 && !this.isWithinRunwayEnvelope(1.45)) {
        this.triggerPlayerDestruction('CRASHED', 'VEERED OFF RUNWAY AT HIGH SPEED');
      }

      // Check end-of-mission or rearm stop condition on runway
      if (this.hasTakenOff && this.speedMs < 4.5 && this.isWithinRunwayEnvelope(1.15)) {
        const obj = this.getPrimaryObjectivesState();
        if (obj.allPrimaryDone) {
          this.finalizeSortie('VICTORY', 'PRIMARY TARGETS DESTROYED & RECOVERED AT BASE');
          return;
        } else if (this.playerHp < 99 || this.chaffCount < 24 || this.flareCount < 24) {
          this.ammo = { ...this.initialLoadout };
          this.chaffCount = 24;
          this.flareCount = 24;
          this.playerHp = 100;
          this.audio.playLockAcquired();
          this.setBanner('GROUND CREW: AIRCRAFT REARMED & REPAIRED // THROTTLE UP TO RE-LAUNCH', 5.0);
        }
      }

      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.quaternion.copy(this.playerQuat);
      return;
    }

    // ================= AIRBORNE AERODYNAMIC & ENERGY FLIGHT MODEL =================
    const preNoseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const preRightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);
    const preUpVec = new THREE.Vector3(0, 1, 0).applyQuaternion(this.playerQuat);

    const curSpeed = this.playerVel.length();
    const velDir =
      curSpeed > 0.5 ? this.playerVel.clone().divideScalar(curSpeed) : preNoseFwd.clone();

    // True Angle of Attack (alpha) & Sideslip (beta) from body axes vs 3D velocity vector
    const vFwd = this.playerVel.dot(preNoseFwd);
    const vUp = this.playerVel.dot(preUpVec);
    const vRight = this.playerVel.dot(preRightVec);

    const preAoaRad = Math.atan2(-vUp, Math.max(8, vFwd));
    const preAoaDeg = (preAoaRad * 180) / Math.PI;
    const preBetaRad = Math.asin(Math.max(-1, Math.min(1, vRight / Math.max(12, curSpeed))));

    const preQ = 0.5 * airDensity * curSpeed * curSpeed;
    this.indicatedAirspeedMs = curSpeed * sqrtRho;

    // Critical stall threshold scales with weight, altitude density, and steep climb angle!
    const configStallAoA = physicsConfig?.['Aerodynamic Stall Parameters & Thresholds']?.['Critical Angle of Attack (AoA)'] ?? 16.5;
    const configStallRecoveryAoA = physicsConfig?.['Aerodynamic Stall Parameters & Thresholds']?.['Stall Recovery AoA'] ?? 12.0;
    const configCleanStallKnots = physicsConfig?.['Aerodynamic Stall Parameters & Thresholds']?.['Clean Configuration Stall Speed'] ?? 135;
    const configApproachStallKnots = physicsConfig?.['Aerodynamic Stall Parameters & Thresholds']?.['Landing Approach Stall Speed'] ?? 110;
    const configSpinEntryAoA = physicsConfig?.['Aerodynamic Stall Parameters & Thresholds']?.['Spin Entry Threshold'] ?? 22;

    const critAoaDeg = this.gearDown ? configStallAoA + 1.5 : configStallAoA;
    const negCritAoaDeg = -13.0;
    const zeroLiftAoaDeg = this.gearDown ? -3.6 : -1.2;

    const cleanStallMps = configCleanStallKnots / MPS_TO_KNOTS;
    const approachStallMps = configApproachStallKnots / MPS_TO_KNOTS;
    const baseCritEasMs = (this.gearDown ? approachStallMps : cleanStallMps) * Math.sqrt(massKg / 22500);
    const climbFactor = Math.max(0, Math.max(preNoseFwd.y, velDir.y));
    const steepClimbPenaltyMs = Math.max(0, climbFactor - 0.34) * 26.5;
    const critTasMs = (baseCritEasMs + steepClimbPenaltyMs) / sqrtRho;
    this.criticalStallKnots = critTasMs * MPS_TO_KNOTS;

    // Spin Entry Threshold: 22 degrees AoA with greater than 70% rudder deflection at sub-stall airspeed
    const rudderDeflectionPercent = Math.abs(this.smoothYaw);
    const subStall = curSpeed < critTasMs;
    const entersSpin = preAoaDeg > configSpinEntryAoA && rudderDeflectionPercent > 0.7 && subStall;

    // Stall state enforcement with realistic aerodynamic hysteresis (must unload AOA & regain speed to recover)
    if (!this.isStalling) {
      const belowCritSpeed = curSpeed < critTasMs;
      const overCritAoa = preAoaDeg > critAoaDeg || preAoaDeg < negCritAoaDeg;
      if (belowCritSpeed || overCritAoa || entersSpin) {
        this.isStalling = true;
        if (this.stallBannerCooldown <= 0) {
          this.setBanner(
            entersSpin
              ? 'SPIN ENTERED! // RUDDER NEUTRAL & PITCH DOWN'
              : climbFactor > 0.45 && belowCritSpeed
                ? 'STALL! CRITICAL SPEED IN STEEP CLIMB // PITCH DOWN TO RECOVER AIRSPEED'
                : 'AERODYNAMIC STALL! // UNLOAD PITCH & DIVE TO REGAIN ENERGY',
            3.4
          );
          this.stallBannerCooldown = 6.5;
        }
      }
    } else {
      const stallWarningMarginKnots = physicsConfig?.['Aerodynamic Stall Parameters & Thresholds']?.['Stall Warning Margin'] ?? 10;
      const recoverTasMs = (baseCritEasMs + steepClimbPenaltyMs * 0.55 + (stallWarningMarginKnots / MPS_TO_KNOTS)) / sqrtRho;
      const speedRecovered = curSpeed >= recoverTasMs;
      const aoaUnloaded = preAoaDeg <= configStallRecoveryAoA && preAoaDeg >= negCritAoaDeg + 3.0;
      const pitchManageOk = preNoseFwd.y < 0.48 || curSpeed >= recoverTasMs + 16;
      if (speedRecovered && aoaUnloaded && pitchManageOk && !entersSpin) {
        this.isStalling = false;
      }
    }

    if (this.isStalling) {
      const speedDeficit = Math.max(0, (critTasMs - curSpeed) / 20);
      const aoaExcess = Math.max(0, (preAoaDeg - (critAoaDeg - 2.5)) / 8.5);
      const targetSev = Math.min(1.0, 0.48 + Math.max(speedDeficit, aoaExcess) * 0.65);
      this.stallSeverity += (targetSev - this.stallSeverity) * Math.min(1, 7.5 * dt);
    } else {
      this.stallSeverity = Math.max(0, this.stallSeverity - 3.2 * dt);
    }

    if (settings.flightModel === 'ARCADE' && this.indicatedAirspeedMs >= 49) {
      this.isStalling = false;
      this.stallSeverity = 0;
    }

    // Dynamic-pressure control authority & heavy airframe rotational inertia
    const qControl = Math.max(0.18, Math.min(1.12, Math.sqrt(preQ / 11000)));
    const highSpeedStiff = settings.flightModel === 'ARCADE'
      ? Math.max(0.85, 1 - Math.max(0, this.indicatedAirspeedMs - 225) / 800)
      : Math.max(0.7, 1 - Math.max(0, this.indicatedAirspeedMs - 225) / 420);

    // Pre-compute current aerodynamic lift & flight-path rotation rate in the pitch plane (omega_path)
    const preMach = curSpeed / 340.3;
    const preAero = this.evaluateAerodynamics(
      preAoaDeg,
      preBetaRad,
      preMach,
      storesDrag,
      this.stallSeverity
    );
    const preLiftN = preQ * WING_AREA_M2 * preAero.cl;
    const preLiftDir = new THREE.Vector3().crossVectors(preRightVec, velDir);
    if (preLiftDir.lengthSq() > 0.0001) {
      preLiftDir.normalize();
    } else {
      preLiftDir.copy(preUpVec);
    }

    // Angular rate at which the 3D velocity vector is curving in the aircraft's pitch plane
    const normalNetForceN =
      preLiftN + thrustN * Math.sin(preAoaRad) - weightN * preLiftDir.y;
    const omegaPathRad = normalNetForceN / (massKg * Math.max(40, curSpeed));

    // 1. Short-Period Pitch Dynamics:
    // Aerodynamic stall buffet & uncommanded wing-rock
    const buffetPitch =
      this.stallSeverity > 0.04
        ? this.stallSeverity *
          (Math.sin(this.flightTimeSec * 28.4) * 0.13 + Math.cos(this.flightTimeSec * 17.7) * 0.08)
        : 0;
    const buffetRoll =
      this.stallSeverity > 0.04
        ? this.stallSeverity *
          (Math.sin(this.flightTimeSec * 19.3) * 0.26 + Math.sin(this.flightTimeSec * 6.9) * 0.22)
        : 0;

    if (settings.flightModel === 'ARCADE') {
      const configTurnRate = physicsConfig?.['Flight Physics & Mechanics']?.['Turn Rate'] ?? 45;
      const maxPitchRate = (configTurnRate * Math.PI) / 180;
      const targetPitchRate = this.smoothPitch * maxPitchRate;
      this.pitchRate += (targetPitchRate - this.pitchRate) * Math.min(1, 16 * dt);
    } else {
      // Stick commands target Angle of Attack within CAS G-limit (or overshoots into stall if pulled hard at low speed)
      const maxPosGAlphaDeg = Math.min(
        critAoaDeg + 5.5,
        zeroLiftAoaDeg + (8.8 * weightN) / Math.max(1, preQ * WING_AREA_M2 * 0.088)
      );
      const maxNegGAlphaDeg = Math.max(
        negCritAoaDeg - 3.5,
        zeroLiftAoaDeg - (2.8 * weightN) / Math.max(1, preQ * WING_AREA_M2 * 0.08)
      );

      // 1G trim AOA for hands-off stability
      const normalGravShare = Math.max(0.15, Math.min(1.0, preUpVec.y));
      const reqClTrim = (weightN * normalGravShare) / Math.max(85000, preQ * WING_AREA_M2);
      const trimAoaDeg = Math.max(
        -1.0,
        Math.min(critAoaDeg - 2.6, zeroLiftAoaDeg + reqClTrim / 0.092)
      );

      let aoaCmdDeg = trimAoaDeg;
      if (this.smoothPitch >= 0) {
        // Below ~165 kts EAS, dynamic pressure / CAS alpha-limiting weakens so aggressive full aft stick can exceed critAoaDeg
        const lowSpeedOverAlpha =
          Math.max(0, 1 - Math.max(0, this.indicatedAirspeedMs - 66) / 22) * 5.2;
        const posAoaLimit = Math.min(critAoaDeg - 1.3 + lowSpeedOverAlpha, maxPosGAlphaDeg);
        aoaCmdDeg = trimAoaDeg + this.smoothPitch * Math.max(1.5, posAoaLimit - trimAoaDeg);
      } else {
        const negAoaLimit = Math.max(negCritAoaDeg + 1.8, maxNegGAlphaDeg);
        aoaCmdDeg = trimAoaDeg + -this.smoothPitch * (negAoaLimit - trimAoaDeg);
      }

      if (this.isStalling) {
        // Stalled horizontal stabilators cannot sustain high AOA; forward stick still commands negative AOA for recovery
        aoaCmdDeg = Math.min(aoaCmdDeg, 5.0 * (1 - this.stallSeverity * 0.6));
      }

      const aoaErrorRad = ((aoaCmdDeg - preAoaDeg) * Math.PI) / 180;
      const shortPeriodStiffness =
        (this.isStalling && this.smoothPitch >= 0 ? 1.4 : 3.6) *
        Math.max(0.32, qControl) *
        inertiaScale;
      const maxAoaRate = 1.05 * Math.max(0.35, qControl) * inertiaScale;
      const desiredAoaRate = Math.max(
        -maxAoaRate,
        Math.min(maxAoaRate, aoaErrorRad * shortPeriodStiffness)
      );
      const pathFollowWeight = 1 - 0.65 * this.stallSeverity;

      let targetPitchRate = omegaPathRad * pathFollowWeight + desiredAoaRate + buffetPitch;
      
      if (this.isStalling) {
        const dropRateDeg = physicsConfig?.['Aerodynamic Stall Parameters & Thresholds']?.['Post-Stall Pitch Drop Rate'] ?? 25;
        const stallDropRad = (dropRateDeg * Math.PI / 180) * this.stallSeverity;
        // Natural nose-down pitching moment upon entering full aerodynamic stall
        targetPitchRate -= stallDropRad;
      }

      this.pitchRate += (targetPitchRate - this.pitchRate) * Math.min(1, 6.2 * inertiaScale * dt);
    }

    // 2. Roll rate: Heavy wing/store roll inertia + stall aileron degradation
    if (settings.flightModel === 'ARCADE') {
      const maxRollRate = 3.6 * qControl * highSpeedStiff * inertiaScale;
      const targetRollRate = -this.smoothRoll * maxRollRate;
      this.rollRate += (targetRollRate - this.rollRate) * Math.min(1, 16 * dt);
    } else {
      const rollStallScale = 1 - 0.56 * this.stallSeverity;
      const maxRollRate = 1.92 * qControl * highSpeedStiff * inertiaScale * rollStallScale;
      const targetRollRate = -this.smoothRoll * maxRollRate + buffetRoll;
      this.rollRate += (targetRollRate - this.rollRate) * Math.min(1, 5.6 * inertiaScale * dt);
    }

    // 3. Yaw rate: Rudder + twin-tail directional weathercocking + kinematic bank/stability-axis turn coordination
    const rudderYaw = -this.smoothYaw * 0.48 * qControl * inertiaScale;
    const weathercockMult = settings.flightModel === 'ARCADE' ? -1.1 : -2.65;
    const weathercockYaw = weathercockMult * Math.max(0.32, qControl) * preBetaRad;
    const bankCoordYaw =
      preUpVec.y > -0.25 && curSpeed > 45 ? (GRAVITY * preRightVec.y) / Math.max(65, curSpeed) : 0;
    const stabilityRollYaw = -this.rollRate * Math.sin(Math.max(-0.35, Math.min(0.35, preAoaRad)));
    const targetYawRate = rudderYaw + weathercockYaw + bankCoordYaw + stabilityRollYaw;
    this.yawRate += (targetYawRate - this.yawRate) * Math.min(1, 7.2 * dt);

    // Integrate body angular velocities onto aircraft orientation
    const qRot = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(this.pitchRate * dt, this.yawRate * dt, this.rollRate * dt, 'YXZ')
    );
    this.playerQuat.multiply(qRot).normalize();

    // Enforced stall nose-drop pitching moment toward earth/horizon so stalled climbs pitch over into recovery dive
    if (this.stallSeverity > 0.02) {
      const midFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
      const midRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);
      const climbBoost = 1 + Math.max(0, midFwd.y) * 1.25;
      const aboveRecoveryDive = Math.max(0, Math.min(1, (midFwd.y + 0.36) / 0.52));
      const stallDropAngle = this.stallSeverity * 0.76 * climbBoost * aboveRecoveryDive * dt;
      if (stallDropAngle > 0.00001) {
        const worldHorizAxis = new THREE.Vector3(0, 1, 0).cross(midFwd);
        if (worldHorizAxis.lengthSq() > 0.001) {
          worldHorizAxis.normalize();
        } else {
          worldHorizAxis.copy(midRight);
        }
        const dropQ = new THREE.Quaternion().setFromAxisAngle(worldHorizAxis, stallDropAngle);
        this.playerQuat.premultiply(dropQ).normalize();
      }
    }

    // Re-evaluate post-rotation body axes and true AOA / Sideslip for 3D aerodynamic force vectors
    const noseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);
    const upVec = new THREE.Vector3(0, 1, 0).applyQuaternion(this.playerQuat);

    const vFwdPost = this.playerVel.dot(noseFwd);
    const vUpPost = this.playerVel.dot(upVec);
    const vRightPost = this.playerVel.dot(rightVec);

    const aoaRad = Math.atan2(-vUpPost, Math.max(8, vFwdPost));
    this.aoaDeg = Math.max(-45, Math.min(60, (aoaRad * 180) / Math.PI));
    const betaRad = Math.asin(Math.max(-1, Math.min(1, vRightPost / Math.max(12, curSpeed))));
    this.sideslipDeg = (betaRad * 180) / Math.PI;

    const q = 0.5 * airDensity * curSpeed * curSpeed;
    const mach = curSpeed / 340.3;
    const aero = this.evaluateAerodynamics(
      this.aoaDeg,
      betaRad,
      mach,
      storesDrag,
      this.stallSeverity
    );

    const liftForceN = q * WING_AREA_M2 * aero.cl;
    const dragForceN = q * WING_AREA_M2 * aero.cd;
    const configCrosswind = physicsConfig?.['Landing Difficulty & Physics']?.['Crosswind Sensitivity Multiplier'] ?? 1.2;
    const sideForceN = -q * WING_AREA_M2 * 0.85 * betaRad * configCrosswind;

    // Exact orthogonal aerodynamic force basis:
    // Drag opposes velocity (-velDir); Lift is perpendicular to velDir in the wing symmetry plane (rightVec x velDir),
    // ensuring Lift does ZERO work on kinetic energy (true potential <-> kinetic energy conservation!).
    const liftDir = new THREE.Vector3().crossVectors(rightVec, velDir);
    if (liftDir.lengthSq() > 0.0001) {
      liftDir.normalize();
    } else {
      liftDir.copy(upVec);
    }
    const sideDir = new THREE.Vector3().crossVectors(velDir, liftDir).normalize();

    const nonGravForce = new THREE.Vector3()
      .addScaledVector(noseFwd, thrustN)
      .addScaledVector(velDir, -dragForceN)
      .addScaledVector(liftDir, liftForceN)
      .addScaledVector(sideDir, sideForceN);

    const nonGravAccel = nonGravForce.divideScalar(massKg);

    // Felt cockpit G-load (specific normal force along aircraft dorsal axis)
    const rawG = Math.max(-3.2, Math.min(9.4, nonGravAccel.dot(upVec) / GRAVITY));
    this.gLoad += (rawG - this.gLoad) * Math.min(1, 10 * dt);
    if (this.gLoad > this.peakG) this.peakG = this.gLoad;

    // Integrate 3D velocity with aerodynamic + thrust acceleration and Earth gravity (-9.81 m/s^2)
    this.playerVel.addScaledVector(nonGravAccel, dt);
    this.playerVel.y -= GRAVITY * dt;

    const climbRateFt = physicsConfig?.['Flight Physics & Mechanics']?.['Climb Rate'] ?? 50;
    const descentRateFt = physicsConfig?.['Flight Physics & Mechanics']?.['Descent Rate'] ?? 65;
    this.playerVel.y = Math.min(climbRateFt * 0.3048, Math.max(-descentRateFt * 0.3048, this.playerVel.y));

    let newSpeed = this.playerVel.length();
    const configTopSpeedKnots = physicsConfig?.['Flight Physics & Mechanics']?.['Top Speed'] ?? 450;
    const topSpeedMs = configTopSpeedKnots / MPS_TO_KNOTS;
    if (newSpeed > topSpeedMs) {
      this.playerVel.multiplyScalar(topSpeedMs / newSpeed);
      newSpeed = topSpeedMs;
    }
    this.speedMs = newSpeed;
    this.indicatedAirspeedMs = newSpeed * sqrtRho;

    this.playerPos.addScaledVector(this.playerVel, dt);
    this.verticalSpeedMs = this.playerVel.y;

    // Keep player inside outer operational theater boundary softly (rotating both attitude and 3D velocity)
    const maxBound = WORLD_HALF_M - 800;
    if (Math.abs(this.playerPos.x) > maxBound || Math.abs(this.playerPos.z) > maxBound) {
      const toCenter = new THREE.Vector3(-this.playerPos.x, 0, -this.playerPos.z).normalize();
      this.playerPos.x = Math.max(-maxBound, Math.min(maxBound, this.playerPos.x));
      this.playerPos.z = Math.max(-maxBound, Math.min(maxBound, this.playerPos.z));
      const flatNose = new THREE.Vector3(noseFwd.x, 0, noseFwd.z);
      if (flatNose.lengthSq() > 0.01) {
        flatNose.normalize();
        const turnBackQ = new THREE.Quaternion().setFromUnitVectors(flatNose, toCenter);
        this.playerQuat.premultiply(turnBackQ).normalize();
        this.playerVel.applyQuaternion(turnBackQ);
      }
      this.setBanner('THEATER BOUNDARY // RETURNING TO COMBAT SECTOR', 2.5);
    }

    // High-G wingtip contrail puffs
    if (this.gLoad > 5.2 && Math.random() < 0.48) {
      for (const side of [-1, 1]) {
        const tipOffset = new THREE.Vector3(side * 8.4, 0.2, 2.5).applyQuaternion(this.playerQuat);
        this.effects.spawnSmokePuff(this.playerPos.clone().add(tipOffset), 1.4, 0xeef6ff);
      }
    }

    const configMaxSinkFt = physicsConfig?.['Landing Difficulty & Physics']?.['Max Safe Touchdown Vertical Speed'] ?? 10;
    const maxSinkMs = -(configMaxSinkFt * 0.3048);

    // Ground proximity "PULL UP" warning
    const newGroundY = this.terrain.getHeightAt(this.playerPos.x, this.playerPos.z);
    const agl = this.playerPos.y - newGroundY;
    this.pullUpWarning =
      !this.gearDown && agl < 165 && this.verticalSpeedMs < maxSinkMs;

    // Touchdown or Terrain Impact check
    if (this.playerPos.y <= newGroundY + 2.85) {
      const configBounceFt = physicsConfig?.['Landing Difficulty & Physics']?.['Bounce Recovery Threshold'] ?? 5;
      const bounceMs = -(configBounceFt * 0.3048);
      if (this.verticalSpeedMs < bounceMs && this.verticalSpeedMs >= maxSinkMs && this.gearDown && this.isWithinRunwayEnvelope(1.12)) {
         this.playerVel.y = -this.verticalSpeedMs * 0.35; // bounce up slightly
         this.playerPos.y = newGroundY + 2.85 + 0.1;
         this.audio.playTouchdown();
      } else {
        const onRunway = this.isWithinRunwayEnvelope(1.12);
        const bankCos = upVec.y; // 1 = wings level
        const safeSink = this.verticalSpeedMs >= maxSinkMs; // dynamically driven by config
        const safeSpeed = this.airspeedKnots < 245;
        const safeAttitude = bankCos > 0.82 && noseFwd.y > -0.22;

        if (onRunway && this.gearDown && safeSink && safeSpeed && safeAttitude) {
          // Successful landing touchdown!
          this.onGround = true;
          this.playerPos.y = newGroundY + 2.75;
          this.pitchRate = 0;
          this.rollRate = 0;
          this.yawRate = 0;
          this.isStalling = false;
          this.stallSeverity = 0;
          this.audio.playTouchdown();
          const obj = this.getPrimaryObjectivesState();
          if (obj.allPrimaryDone) {
            this.setBanner('TOUCHDOWN! HOLD BRAKES [B] & THROTTLE IDLE [S] TO COMPLETE MISSION', 5.0);
          } else {
            this.setBanner('TOUCHDOWN! BRAKE TO A STOP [B] FOR REARM & REPAIR', 4.5);
          }
        } else {
          let reason = 'CONTROLLED FLIGHT INTO TERRAIN (CFIT)';
          if (onRunway && !this.gearDown) reason = 'CRASHED ON RUNWAY (LANDING GEAR RETRACTED)';
          else if (onRunway && !safeSink) reason = 'HARD LANDING STRUCTURAL FAILURE';
          else if (onRunway && !safeSpeed) reason = 'OVERRAN TOUCHDOWN SPEED (> 245 KTS)';
          else if (this.scenario.palette.hasWater && newGroundY <= this.scenario.palette.waterLevelM + 0.5) {
            reason = 'IMPACTED OCEAN SURFACE';
          }
          this.triggerPlayerDestruction('CRASHED', reason);
        }
      }
    }

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.quaternion.copy(this.playerQuat);
  }

  public isWithinRunwayEnvelope(marginMult: number = 1.0): boolean {
    const hRad = (this.scenario.runwayHeadingDeg * Math.PI) / 180;
    const sinH = Math.sin(hRad);
    const cosH = Math.cos(hRad);
    const dx = this.playerPos.x - this.scenario.airbaseX;
    const dz = this.playerPos.z - this.scenario.airbaseZ;
    const along = dx * sinH - dz * cosH;
    const across = dx * cosH + dz * sinH;

    return (
      Math.abs(along) <= this.scenario.runwayLengthM * 0.52 * marginMult &&
      Math.abs(across) <= this.scenario.runwayWidthM * 0.65 * marginMult
    );
  }

  private updateAvionicsAndLock(dt: number): void {
    const spec = this.selectedWeaponSpec;
    const tgt = this.getDesignatedTargetInfo();

    // Clear stale destroyed target
    if (this.designatedTargetId && !tgt) {
      this.designatedTargetId = null;
      this.lockProgress = 0;
      this.isWeaponLocked = false;
    }

    this.ccipImpactPos = null;
    this.gunLeadPos = null;
    this.smartBombCue.valid = false;

    // 1. CCIP Ballistic Bomb Impact Computation (Mk-82)
    if (spec.guidance === 'CCIP_BOMB' && !this.onGround) {
      const simPos = this.playerPos.clone();
      const simVel = this.playerVel.clone();
      const step = 0.12;
      let t = 0;
      for (let i = 0; i < 240; i++) {
        simVel.y -= 9.81 * step;
        simPos.addScaledVector(simVel, step);
        t += step;
        const gy = this.terrain.getHeightAt(simPos.x, simPos.z);
        if (simPos.y <= gy) {
          simPos.y = gy;
          this.ccipImpactPos = simPos;
          this.ccipTimeToImpact = t;
          break;
        }
      }
    }

    // 2. 20mm Vulcan Gun Lead Pipper
    if (spec.guidance === 'GUN' && tgt && tgt.distanceM < 2800) {
      const tof = tgt.distanceM / (spec.speedMs + this.speedMs * 0.5);
      this.gunLeadPos = tgt.position.clone().addScaledVector(tgt.velocity, tof);
    }

    // 3. Smart Bomb (GBU-12 Paveway) Glide Envelope
    if (spec.guidance === 'SMART_BOMB' && tgt && !tgt.isAir && !this.onGround) {
      const dx = tgt.position.x - this.playerPos.x;
      const dz = tgt.position.z - this.playerPos.z;
      const horizDist = Math.hypot(dx, dz);
      const altAboveTgt = Math.max(40, this.playerPos.y - tgt.position.y);

      const minDrop = Math.max(420, altAboveTgt * 0.45);
      const maxDrop = Math.min(spec.maxRangeM, Math.max(1800, altAboveTgt * 3.6 + this.speedMs * 6.5));

      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
      const fwdHeading = Math.atan2(fwd.x, -fwd.z);
      const tgtBearing = Math.atan2(dx, -dz);
      let diff = tgtBearing - fwdHeading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      const inRange = horizDist >= minDrop && horizDist <= maxDrop && Math.abs(diff) < 0.48;
      this.smartBombCue = {
        valid: true,
        inRange,
        rangeRatio: horizDist / Math.max(1, maxDrop),
        minDropM: minDrop,
        maxDropM: maxDrop,
        horizDistM: horizDist,
        steeringOffsetRad: diff,
      };
      this.isWeaponLocked = inRange;
      this.lockProgress = inRange ? 1 : Math.max(0, Math.min(0.95, 1 - Math.abs(horizDist - (minDrop + maxDrop) * 0.5) / maxDrop));
      return;
    }

    // 4. Guided Missile Lock-On (AIM-9, AIM-120, AGM-65, AGM-84)
    if (
      spec.guidance === 'IR_A2A' ||
      spec.guidance === 'RADAR_A2A' ||
      spec.guidance === 'LOCK_A2G' ||
      spec.guidance === 'STANDOFF_A2G'
    ) {
      const needAir = spec.category === 'A2A';
      if (!tgt || tgt.isAir !== needAir || this.ammo[spec.id] <= 0) {
        this.lockProgress = Math.max(0, this.lockProgress - dt * 2.0);
        this.isWeaponLocked = false;
        return;
      }

      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
      const toTgt = tgt.position.clone().sub(this.playerPos).normalize();
      const angleDeg = Math.acos(Math.max(-1, Math.min(1, fwd.dot(toTgt)))) * (180 / Math.PI);
      const allowedCone = spec.lockConeDeg * this.diffProfile.playerLockConeMult;
      const inRange = tgt.distanceM <= spec.maxRangeM && tgt.distanceM >= spec.minRangeM;

      if (inRange && angleDeg <= allowedCone) {
        const lockReq = Math.max(0.25, spec.lockTimeSec * this.diffProfile.playerLockTimeMult);
        const wasLocked = this.isWeaponLocked;
        this.lockProgress = Math.min(1, this.lockProgress + dt / lockReq);
        this.isWeaponLocked = this.lockProgress >= 0.999;
        if (!wasLocked && this.isWeaponLocked) {
          this.audio.playLockAcquired();
        }
      } else {
        this.lockProgress = Math.max(0, this.lockProgress - dt * 1.4);
        this.isWeaponLocked = false;
      }
    } else {
      this.lockProgress = 0;
      this.isWeaponLocked = false;
    }
  }

  private updateIlsApproachCue(): void {
    const wp = this.waypoints[this.activeWaypointIndex];
    const obj = this.getPrimaryObjectivesState();
    const distToBase = Math.hypot(
      this.playerPos.x - this.scenario.airbaseX,
      this.playerPos.z - this.scenario.airbaseZ
    );

    const showIls =
      !this.onGround &&
      this.hasTakenOff &&
      ((wp && wp.type === 'HOME') || obj.allPrimaryDone || distToBase < 7500) &&
      distToBase < 16000;

    if (!showIls) {
      this.ilsCue.active = false;
      return;
    }

    const hRad = (this.scenario.runwayHeadingDeg * Math.PI) / 180;
    const rwyFwd = new THREE.Vector3(Math.sin(hRad), 0, -Math.cos(hRad)); // South -> North along
    const rwyRight = new THREE.Vector3(Math.cos(hRad), 0, Math.sin(hRad));

    const dx = this.playerPos.x - this.scenario.airbaseX;
    const dz = this.playerPos.z - this.scenario.airbaseZ;
    const along = dx * rwyFwd.x + dz * rwyFwd.z;
    const across = dx * rwyRight.x + dz * rwyRight.z;

    // Guide player to whichever threshold faces their incoming side!
    // If along > 0 (player is North of airbase returning South), approach North threshold heading -rwyFwd.
    // If along <= 0 (player is South of airbase flying North), approach South threshold heading +rwyFwd.
    const fromNorth = along > 0;
    const landingDir = fromNorth ? rwyFwd.clone().negate() : rwyFwd.clone();
    const baseElev = this.terrain.getHeightAt(this.scenario.airbaseX, this.scenario.airbaseZ);
    const threshOffset = (fromNorth ? 1 : -1) * (this.scenario.runwayLengthM * 0.42);
    const threshPos = new THREE.Vector3(
      this.scenario.airbaseX + rwyFwd.x * threshOffset,
      baseElev + 2.0,
      this.scenario.airbaseZ + rwyFwd.z * threshOffset
    );

    const distToThresh = Math.max(
      1,
      Math.hypot(this.playerPos.x - threshPos.x, this.playerPos.z - threshPos.z)
    );
    const signedAcross = fromNorth ? -across : across;
    const locAngleRad = Math.atan2(signedAcross, distToThresh);

    // Desired glideslope
    const configGlideSlope = physicsConfig?.['Landing Difficulty & Physics']?.['Glide Slope Angle'] ?? 3.0;
    const desiredAlt = baseElev + Math.tan((configGlideSlope * Math.PI) / 180) * distToThresh;
    const altErrorM = this.playerPos.y - desiredAlt;
    const gsErrorNorm = Math.max(-1, Math.min(1, altErrorM / Math.max(35, distToThresh * 0.04)));
    const locErrorNorm = Math.max(-1, Math.min(1, locAngleRad / 0.16));

    const noseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const flatNose = new THREE.Vector3(noseFwd.x, 0, noseFwd.z).normalize();
    const hdgDot = Math.max(-1, Math.min(1, flatNose.dot(landingDir)));
    const hdgErrDeg = Math.acos(hdgDot) * (180 / Math.PI);

    const configAlignTol = physicsConfig?.['Landing Difficulty & Physics']?.['Alignment Tolerance'] ?? 15;

    this.ilsCue = {
      active: true,
      distanceM: distToThresh,
      localizerErrorNorm: locErrorNorm,
      glideslopeErrorNorm: gsErrorNorm,
      headingErrorDeg: hdgErrDeg,
      aligned: Math.abs(locErrorNorm) < 0.35 && Math.abs(gsErrorNorm) < 0.45 && hdgErrDeg < configAlignTol,
      approachThresholdPos: threshPos,
      runwayDirVec: landingDir,
    };
  }

  private fireSelectedWeapon(settings: ControlSettings): void {
    if (this.onGround || this.weaponCooldown > 0) return;

    const spec = this.selectedWeaponSpec;
    const count = this.ammo[spec.id];
    if (count <= 0 && !settings.unlimitedAmmo) {
      this.audio.playUiClick(false);
      this.setBanner(`${spec.shortName} EXPENDED // PRESS [C] TO CYCLE WEAPON`, 2.0);
      return;
    }

    if (!settings.unlimitedAmmo) {
      this.ammo[spec.id]--;
    }
    this.munitionsFired[spec.id]++;
    this.weaponCooldown = spec.cooldownSec;

    const noseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);
    const downVec = new THREE.Vector3(0, -1, 0).applyQuaternion(this.playerQuat);

    if (spec.id === 'VULCAN') {
      this.gunRoundsFired++;
      const spread = 0.006;
      const dir = noseFwd
        .clone()
        .add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread))
        .normalize();

      const spawnPos = this.playerPos
        .clone()
        .addScaledVector(noseFwd, 9)
        .addScaledVector(rightVec, 1.3);
      const mesh = buildTracerMesh(false);
      mesh.position.copy(spawnPos);
      mesh.quaternion.copy(this.playerQuat);
      this.scene.add(mesh);

      this.projectiles.push({
        id: `p-${this.uidCounter++}`,
        isPlayer: true,
        weaponId: 'VULCAN',
        guidance: 'GUN',
        position: spawnPos,
        velocity: dir.multiplyScalar(spec.speedMs + this.speedMs),
        quaternion: this.playerQuat.clone(),
        speedMs: spec.speedMs + this.speedMs,
        turnRateRad: 0,
        damage: spec.damage,
        splashRadiusM: spec.splashRadiusM,
        ageSec: 0,
        maxLifeSec: 2.1,
        targetId: null,
        targetIsAir: false,
        spoofed: false,
        decoyTargetPos: null,
        energyBleed: 0,
        mesh,
        smokeAcc: 0,
      });
      return;
    }

    // Non-gun ordnance
    this.shotsFiredNonGun++;
    const sideSign = this.shotsFiredNonGun % 2 === 0 ? 1 : -1;
    const pylonPos = this.playerPos
      .clone()
      .addScaledVector(rightVec, sideSign * 3.8)
      .addScaledVector(downVec, 1.2);

    const isBomb = spec.guidance === 'CCIP_BOMB' || spec.guidance === 'SMART_BOMB';
    const mesh = isBomb
      ? buildBombMesh(spec.guidance === 'SMART_BOMB')
      : buildMissileMesh(false, spec.id === 'AGM84');
    mesh.position.copy(pylonPos);
    mesh.quaternion.copy(this.playerQuat);
    this.scene.add(mesh);

    let lockedTargetId: string | null = null;
    let lockedIsAir = false;

    if (spec.guidance === 'SMART_BOMB') {
      if (this.designatedTargetId && !this.designatedIsAir && (this.smartBombCue.inRange || this.smartBombCue.horizDistM < spec.maxRangeM * 1.15)) {
        lockedTargetId = this.designatedTargetId;
      }
      this.audio.playBombRelease();
    } else if (spec.guidance === 'CCIP_BOMB') {
      this.audio.playBombRelease();
    } else {
      if (this.isWeaponLocked && this.designatedTargetId) {
        lockedTargetId = this.designatedTargetId;
        lockedIsAir = this.designatedIsAir;
      }
      this.audio.playMissileLaunch();
    }

    const launchSpeed = isBomb ? this.speedMs : Math.max(spec.speedMs, this.speedMs + 160);
    const launchVel = isBomb
      ? this.playerVel.clone().addScaledVector(downVec, 4)
      : noseFwd.clone().multiplyScalar(launchSpeed);

    this.projectiles.push({
      id: `p-${this.uidCounter++}`,
      isPlayer: true,
      weaponId: spec.id,
      guidance: spec.guidance,
      position: pylonPos,
      velocity: launchVel,
      quaternion: this.playerQuat.clone(),
      speedMs: launchSpeed,
      turnRateRad: (spec.turnRateDeg * Math.PI) / 180,
      damage: spec.damage,
      splashRadiusM: spec.splashRadiusM,
      ageSec: 0,
      maxLifeSec: isBomb ? 35 : 26,
      targetId: lockedTargetId,
      targetIsAir: lockedIsAir,
      spoofed: false,
      decoyTargetPos: null,
      energyBleed: 0,
      mesh,
      smokeAcc: 0,
    });
  }

  public deployCountermeasure(type: 'CHAFF' | 'FLARE', settings: ControlSettings): void {
    if (this.onGround) return;

    if (type === 'CHAFF') {
      if (this.chaffCount <= 0 && !settings.unlimitedAmmo) {
        this.setBanner('CHAFF DISPENSER EMPTY!', 1.8);
        return;
      }
      if (!settings.unlimitedAmmo) this.chaffCount--;
      this.chaffUsed++;
    } else {
      if (this.flareCount <= 0 && !settings.unlimitedAmmo) {
        this.setBanner('FLARE DISPENSER EMPTY!', 1.8);
        return;
      }
      if (!settings.unlimitedAmmo) this.flareCount--;
      this.flaresUsed++;
    }

    this.audio.playCountermeasure(type);

    // Spawn visual decoy
    const aftVec = new THREE.Vector3(0, 0, 1).applyQuaternion(this.playerQuat);
    const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);
    const spawnPos = this.playerPos.clone().addScaledVector(aftVec, 8);

    let mesh: THREE.Object3D;
    if (type === 'FLARE') {
      const g = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(2.2, 0),
        new THREE.MeshBasicMaterial({ color: 0xffffaa })
      );
      const halo = new THREE.Mesh(
        new THREE.OctahedronGeometry(3.8, 0),
        new THREE.MeshBasicMaterial({ color: 0xff7711, transparent: true, opacity: 0.7 })
      );
      g.add(core, halo);
      mesh = g;
    } else {
      mesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(3.5, 0),
        new THREE.MeshBasicMaterial({ color: 0xc8d8e8, wireframe: true })
      );
    }

    mesh.position.copy(spawnPos);
    this.scene.add(mesh);

    const ejectVel = this.playerVel
      .clone()
      .multiplyScalar(0.55)
      .addScaledVector(rightVec, (Math.random() - 0.5) * 38)
      .add(new THREE.Vector3(0, -18, 0));

    this.countermeasures.push({
      type,
      isPlayer: true,
      position: spawnPos,
      velocity: ejectVel,
      ageSec: 0,
      maxLifeSec: 4.5,
      mesh,
    });

    // Evaluate Countermeasure Effectiveness vs Enemy Radar Locks & Inbound Missiles!
    if (type === 'CHAFF') {
      // Disrupt enemy radar locks in progress
      for (const g of this.groundEntities) {
        if (!g.destroyed && g.isLockingPlayer) {
          if (!this.diffProfile.requiresTerrainMaskAndHighG || this.gLoad > 4.2) {
            g.radarJammedTimer = this.difficulty === 'ROOKIE' ? 4.0 : 1.8;
            g.lockTimer = Math.max(0, g.lockTimer - (this.difficulty === 'ROOKIE' ? 4 : 1.5));
          }
        }
      }
      for (const a of this.enemyAircraft) {
        if (!a.destroyed && a.active && a.isLockingPlayer) {
          if (!this.diffProfile.requiresTerrainMaskAndHighG || this.gLoad > 4.2) {
            a.radarJammedTimer = this.difficulty === 'ROOKIE' ? 4.0 : 1.8;
            a.lockTimer = Math.max(0, a.lockTimer - (this.difficulty === 'ROOKIE' ? 4 : 1.5));
          }
        }
      }

      // Test inbound radar-guided missiles (SAM + Enemy Radar AAM)
      for (const m of this.projectiles) {
        if (
          !m.isPlayer &&
          !m.spoofed &&
          (m.guidance === 'ENEMY_SAM' || m.guidance === 'ENEMY_RADAR')
        ) {
          let chance = this.diffProfile.chaffSuccessBase;
          // Calculate beam aspect & G-pull bonus!
          const toPlayer = this.playerPos.clone().sub(m.position).normalize();
          const noseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
          const beamFactor = 1 - Math.abs(toPlayer.dot(noseFwd)); // 1.0 when beaming 90 deg!
          const gBonus = Math.max(0, (this.gLoad - 3.0) * 0.13);

          if (this.diffProfile.requiresTerrainMaskAndHighG) {
            // ACE: Chaff alone has low chance; combining with high-G beam break turn defeats radar seeker!
            if (this.gLoad >= 4.8 && beamFactor > 0.45) {
              chance = 0.84;
            } else if (this.gLoad < 3.2) {
              chance = 0.08;
            } else {
              chance += gBonus + beamFactor * 0.25;
            }
          } else {
            chance += gBonus + beamFactor * 0.22;
          }

          if (Math.random() < chance) {
            m.spoofed = true;
            m.decoyTargetPos = spawnPos.clone();
            this.setBanner('CHAFF EFFECTIVE // RADAR MISSILE SPOOFED!', 2.2);
          }
        }
      }
    } else {
      // FLARE: Test inbound IR heat-seeking missiles
      for (const m of this.projectiles) {
        if (!m.isPlayer && !m.spoofed && m.guidance === 'ENEMY_IR') {
          let chance = this.diffProfile.flareSuccessBase;
          const abPenalty = this.afterburner ? (this.difficulty === 'ROOKIE' ? 0.05 : 0.35) : 0;
          const gBonus = Math.max(0, (this.gLoad - 2.8) * 0.14);

          if (this.diffProfile.requiresTerrainMaskAndHighG) {
            // ACE: Must cut afterburner and pull hard G break with flare!
            if (!this.afterburner && this.gLoad >= 4.6) {
              chance = 0.86;
            } else {
              chance = Math.max(0.06, chance + gBonus - abPenalty);
            }
          } else {
            chance = Math.max(0.15, chance + gBonus - abPenalty * 0.5);
          }

          if (Math.random() < chance) {
            m.spoofed = true;
            m.decoyTargetPos = spawnPos; // tracks falling flare!
            this.setBanner('FLARE EFFECTIVE // IR SEEKER DECOYED!', 2.2);
          }
        }
      }
    }
  }

  private updateCountermeasures(dt: number): void {
    for (let i = this.countermeasures.length - 1; i >= 0; i--) {
      const cm = this.countermeasures[i];
      cm.ageSec += dt;
      if (cm.ageSec >= cm.maxLifeSec) {
        this.scene.remove(cm.mesh);
        this.countermeasures.splice(i, 1);
        continue;
      }

      if (cm.type === 'FLARE') {
        cm.velocity.y -= 12 * dt;
        cm.velocity.multiplyScalar(1 - 0.25 * dt);
        if (Math.random() < 0.45) {
          this.effects.spawnSmokePuff(cm.position, 1.5, 0xfff0cc);
        }
      } else {
        cm.velocity.multiplyScalar(1 - 1.6 * dt);
        cm.mesh.scale.addScalar(dt * 1.6);
      }

      cm.position.addScaledVector(cm.velocity, dt);
      cm.mesh.position.copy(cm.position);
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.ageSec += dt;
      if (p.ageSec >= p.maxLifeSec) {
        this.removeProjectile(i);
        continue;
      }

      const prevPos = p.position.clone();

      // Guidance / Ballistics update
      if (p.guidance === 'CCIP_BOMB') {
        p.velocity.y -= 9.81 * dt;
      } else if (p.guidance === 'SMART_BOMB') {
        p.velocity.y -= 9.81 * dt;
        // Laser/GPS Paveway glide steering onto designated ground box
        if (p.targetId) {
          const gTgt = this.groundEntities.find((g) => g.id === p.targetId && !g.destroyed);
          if (gTgt) {
            const desiredDir = gTgt.position.clone().sub(p.position).normalize();
            const curSpd = Math.max(120, p.velocity.length());
            const curDir = p.velocity.clone().normalize();
            curDir.lerp(desiredDir, Math.min(1, p.turnRateRad * 2.4 * dt)).normalize();
            p.velocity.copy(curDir).multiplyScalar(curSpd);
          }
        }
      } else if (p.guidance === 'GUN' || p.guidance === 'ENEMY_AAA') {
        p.velocity.y -= 3.5 * dt;
      } else {
        // Guided Missiles (Player & Enemy)
        this.steerGuidedMissile(p, dt);
      }

      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      if (p.velocity.lengthSq() > 1) {
        const dir = p.velocity.clone().normalize();
        p.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
        p.mesh.quaternion.copy(p.quaternion);
      }

      // Smoke trail for missiles and bullets
      if (
        p.guidance !== 'CCIP_BOMB' &&
        p.guidance !== 'SMART_BOMB'
      ) {
        p.smokeAcc += dt;
        if (p.smokeAcc >= 0.045) {
          p.smokeAcc = 0;
          this.effects.spawnSmokePuff(
            p.position,
            p.weaponId === 'AGM84' || p.guidance === 'ENEMY_SAM' ? 3.2 : (p.guidance === 'GUN' || p.guidance === 'ENEMY_AAA' ? 0.8 : 2.1),
            p.isPlayer ? 0xe8eef5 : 0xd6cfc8
          );
        }
      }

      // Collision checks
      if (p.isPlayer) {
        if (this.checkPlayerProjectileHits(p, prevPos)) {
          this.removeProjectile(i);
          continue;
        }
      } else {
        if (this.checkEnemyProjectileHitsPlayer(p, prevPos)) {
          this.removeProjectile(i);
          continue;
        }
      }

      // Terrain impact check
      const gy = this.terrain.getHeightAt(p.position.x, p.position.z);
      if (p.position.y <= gy) {
        p.position.y = gy;
        if (p.isPlayer && p.splashRadiusM >= 25) {
          this.applyPlayerGroundSplashDamage(p);
        } else if (p.guidance !== 'GUN' && p.guidance !== 'ENEMY_AAA') {
          this.effects.spawnExplosion(p.position, Math.max(12, p.splashRadiusM * 0.5), false);
        }
        this.removeProjectile(i);
      }
    }
  }

  private steerGuidedMissile(p: SimProjectile, dt: number): void {
    let targetPos: THREE.Vector3 | null = null;
    let targetVel = new THREE.Vector3();

    if (p.spoofed) {
      targetPos = p.decoyTargetPos;
    } else if (p.isPlayer && p.targetId) {
      if (p.targetIsAir) {
        const air = this.enemyAircraft.find((a) => a.id === p.targetId && !a.destroyed);
        if (air) {
          targetPos = air.position;
          targetVel = air.velocity;
        }
      } else {
        const g = this.groundEntities.find((e) => e.id === p.targetId && !e.destroyed);
        if (g) {
          // AGM-84 SLAM cruises at mid-altitude until terminal dive 2,600m out!
          if (p.weaponId === 'AGM84') {
            const hDist = Math.hypot(g.position.x - p.position.x, g.position.z - p.position.z);
            if (hDist > 2600) {
              const terrainBelow = this.terrain.getHeightAt(p.position.x, p.position.z);
              targetPos = new THREE.Vector3(g.position.x, Math.max(terrainBelow + 240, g.position.y + 320), g.position.z);
            } else {
              targetPos = g.position;
            }
          } else {
            targetPos = g.position;
          }
        }
      }
    } else if (!p.isPlayer) {
      // Enemy missile tracking player!
      // Check if SAM/Radar missile lost line-of-sight due to player diving behind a mountain ridge!
      if (p.guidance === 'ENEMY_SAM' && this.isTerrainMasked && p.ageSec > 1.8) {
        // Radar ground-clutter degrades tracking slightly when player hugs canyon floor
        p.energyBleed += dt * 0.28;
      }
      targetPos = this.playerPos;
      targetVel = this.playerVel;
    }

    if (!targetPos) return;

    const toTgt = targetPos.clone().sub(p.position);
    const dist = Math.max(1, toTgt.length());

    // Lead pursuit intercept point
    const leadTime = Math.min(2.2, dist / Math.max(180, p.speedMs));
    const interceptPos = targetPos.clone().addScaledVector(targetVel, leadTime * 0.68);
    const desiredDir = interceptPos.sub(p.position).normalize();
    const curDir = p.velocity.clone().normalize();

    // Calculate turn angle for kinetic energy bleed (crucial for Ace high-G break turns!)
    const cosAngle = Math.max(-1, Math.min(1, curDir.dot(desiredDir)));
    const angleNeeded = Math.acos(cosAngle);

    if (!p.isPlayer && !p.spoofed) {
      // When player pulls hard Gs (> 5.5G) at close range (< 1600m), missile must pull extreme lead angle and bleeds speed/turn capacity!
      if (dist < 1650 && this.gLoad > 5.2 && angleNeeded > 0.25) {
        p.energyBleed += dt * (this.gLoad * 0.16);
      }
      // If missile overshoots past player nose/tail by > 95 deg at close range, it loses lock!
      if (angleNeeded > 1.65 && p.ageSec > 1.5) {
        p.spoofed = true;
        p.decoyTargetPos = null;
        this.setBanner('MISSILE DEFEATED // HIGH-G KINEMATIC OVERSHOOT!', 2.2);
        return;
      }
    }

    const effectiveTurnRate = Math.max(
      0.08,
      p.turnRateRad * Math.max(0.25, 1 - p.energyBleed * 0.35)
    );
    const maxStepRad = effectiveTurnRate * dt;

    if (angleNeeded > 0.0005) {
      const t = Math.min(1, maxStepRad / angleNeeded);
      curDir.lerp(desiredDir, t).normalize();
    }

    const effectiveSpeed = Math.max(220, p.speedMs * Math.max(0.58, 1 - p.energyBleed * 0.14));
    p.velocity.copy(curDir).multiplyScalar(effectiveSpeed);
  }

  private checkPlayerProjectileHits(p: SimProjectile, prevPos: THREE.Vector3): boolean {
    // Check vs Enemy Aircraft
    if (p.guidance === 'GUN' || p.guidance === 'IR_A2A' || p.guidance === 'RADAR_A2A') {
      const hitRadius = p.guidance === 'GUN' ? 24 : 34;
      for (const air of this.enemyAircraft) {
        if (air.destroyed || !air.active) continue;
        if (this.segmentSphereDist(prevPos, p.position, air.position) <= hitRadius) {
          if (p.guidance === 'GUN') this.gunHits++;
          else this.shotsHit++;
          this.damageEnemyAircraft(air, p.damage);
          return true;
        }
      }
    }

    // Check vs Ground Units (direct hit / proximity fuse)
    if (p.guidance !== 'IR_A2A' && p.guidance !== 'RADAR_A2A') {
      const hitRadius = p.guidance === 'GUN' ? 28 : 36;
      for (const g of this.groundEntities) {
        if (g.destroyed) continue;
        if (this.segmentSphereDist(prevPos, p.position, g.position) <= hitRadius) {
          if (p.guidance === 'GUN') {
            this.gunHits++;
            this.damageGroundEntity(g, p.damage);
            this.effects.spawnSmokePuff(p.position, 2.5, 0xffaa33);
          } else {
            this.applyPlayerGroundSplashDamage(p, g);
          }
          return true;
        }
      }
    }

    return false;
  }

  private applyPlayerGroundSplashDamage(p: SimProjectile, directEntity?: SimGroundEntity): void {
    this.effects.spawnExplosion(p.position, p.splashRadiusM, false);
    const distToPlayer = p.position.distanceTo(this.playerPos);
    this.audio.playExplosion(Math.max(0.35, 1.3 - distToPlayer / 7500));

    let hitAny = false;
    for (const g of this.groundEntities) {
      if (g.destroyed) continue;
      const d = Math.hypot(g.position.x - p.position.x, g.position.z - p.position.z);
      if (g === directEntity || d <= p.splashRadiusM * 1.25) {
        const falloff = g === directEntity ? 1.0 : Math.max(0.35, 1 - d / (p.splashRadiusM * 1.45));
        this.damageGroundEntity(g, p.damage * falloff);
        hitAny = true;
      }
    }
    if (hitAny && p.guidance !== 'GUN') {
      this.shotsHit++;
    }
  }

  private damageGroundEntity(g: SimGroundEntity, dmg: number): void {
    if (g.destroyed) return;
    g.hp -= dmg;
    if (g.hp <= 0) {
      g.hp = 0;
      g.destroyed = true;
      if (g.intactGroup) g.intactGroup.visible = false;
      if (g.wreckGroup) g.wreckGroup.visible = true;

      this.effects.spawnExplosion(g.position, g.isPrimary ? 85 : 48, false);
      this.audio.playExplosion(g.isPrimary ? 1.45 : 1.0);

      if (g.isPrimary) {
        this.onPrimaryTargetDestroyed(g);
      } else {
        this.setBanner(`TARGET DESTROYED // ${g.name}`, 3.2);
      }
    }
  }

  private onPrimaryTargetDestroyed(g: SimGroundEntity): void {
    // Scramble reserve enemy interceptors if configured
    for (const air of this.enemyAircraft) {
      if (!air.active && air.scrambleOnPrimary && !air.destroyed) {
        air.active = true;
        air.mesh.visible = true;
        air.aiState = 'INTERCEPT';
      }
    }

    const obj = this.getPrimaryObjectivesState();
    if (obj.allPrimaryDone) {
      this.activeWaypointIndex = 0; // Auto-select WP0 RTB Home Airbase!
      this.setBanner(
        'ALL PRIMARY OBJECTIVES DESTROYED! // RTB & LAND ON HOME RUNWAY (WP0)',
        6.5
      );
    } else {
      // Advance waypoint to remaining primary target
      const nextPriIndex = g.primaryIndex === 1 ? 2 : 1;
      const wpIdx = this.waypoints.findIndex(
        (w) => w.type === (nextPriIndex === 1 ? 'PRIMARY_1' : 'PRIMARY_2')
      );
      if (wpIdx >= 0) this.activeWaypointIndex = wpIdx;
      this.setBanner(
        `PRIMARY TARGET ${g.primaryIndex} DESTROYED! // PROCEEDING TO NEXT OBJECTIVE`,
        5.0
      );
    }
  }

  private damageEnemyAircraft(air: SimEnemyAircraft, dmg: number): void {
    if (air.destroyed) return;
    air.hp -= dmg;
    this.effects.spawnExplosion(air.position, air.hp <= 0 ? 38 : 14, true);
    if (air.hp <= 0) {
      air.hp = 0;
      air.destroyed = true;
      air.mesh.visible = false;
      this.audio.playExplosion(1.1);
      this.setBanner(`SPLASH ONE BANDIT! // ${air.callsign} DOWN`, 3.5);
    } else {
      air.aiState = 'EVADE';
      air.evadeTimer = 3.5;
    }
  }

  private checkEnemyProjectileHitsPlayer(p: SimProjectile, prevPos: THREE.Vector3): boolean {
    if (p.spoofed) return false;
    const hitRadius = p.guidance === 'ENEMY_AAA' ? 16 : 24;
    const dist = this.segmentSphereDist(prevPos, p.position, this.playerPos);

    if (p.guidance === 'ENEMY_AAA' && dist < 85 && Math.random() < 0.14) {
      this.effects.spawnFlakBurst(p.position);
    }

    if (dist <= hitRadius) {
      const dmg = p.damage * this.diffProfile.playerDamageTakenMult;
      this.playerHp = Math.max(0, this.playerHp - dmg);
      this.hitFlashTimer = 0.45;
      this.effects.spawnExplosion(this.playerPos, p.guidance === 'ENEMY_AAA' ? 14 : 28, true);
      this.audio.playExplosion(0.95);

      if (this.playerHp <= 0) {
        const killer =
          p.guidance === 'ENEMY_SAM'
            ? 'SHOT DOWN BY SURFACE-TO-AIR MISSILE (SAM)'
            : p.guidance === 'ENEMY_AAA'
            ? 'SHOT DOWN BY ANTI-AIRCRAFT ARTILLERY (AAA)'
            : 'SHOT DOWN BY ENEMY INTERCEPTOR MISSILE';
        this.triggerPlayerDestruction('SHOT_DOWN', killer);
      } else {
        this.setBanner(
          `WARNING: AIRCRAFT HIT! HULL INTEGRITY ${Math.ceil(this.playerHp)}%`,
          3.0
        );
      }
      return true;
    }
    return false;
  }

  private hasRadarLineOfSight(emitterPos: THREE.Vector3, targetPos: THREE.Vector3, distM: number): boolean {
    // 1. Low-altitude radar floor terrain masking (beyond close optical burn-through 1,550m)
    if (this.isTerrainMasked && distM > 1550) {
      return false;
    }

    // 2. True 3D terrain ridge occlusion sampling
    const samples = 10;
    for (let s = 1; s < samples; s++) {
      const t = s / samples;
      const sx = emitterPos.x + (targetPos.x - emitterPos.x) * t;
      const sy = emitterPos.y + (targetPos.y - emitterPos.y) * t;
      const sz = emitterPos.z + (targetPos.z - emitterPos.z) * t;
      const terrainH = this.terrain.getHeightAt(sx, sz);
      if (terrainH > sy - 5) {
        return false;
      }
    }
    return true;
  }

  private updateGroundDefenses(dt: number): void {
    for (const g of this.groundEntities) {
      if (g.destroyed) continue;

      // Rotate early-warning secondary radar dishes slowly
      if (g.type === 'SEC_RADAR' && g.turretMesh) {
        g.turretMesh.rotation.y += dt * 1.1;
      }

      if (!g.isThreat || this.onGround) {
        g.isPaintingPlayer = false;
        g.isLockingPlayer = false;
        continue;
      }

      g.fireCooldown = Math.max(0, g.fireCooldown - dt);
      g.radarJammedTimer = Math.max(0, g.radarJammedTimer - dt);

      const dist = g.position.distanceTo(this.playerPos);
      if (dist > g.radarRangeM || g.radarJammedTimer > 0) {
        g.isPaintingPlayer = false;
        g.isLockingPlayer = false;
        g.lockTimer = Math.max(0, g.lockTimer - dt * 1.5);
        continue;
      }

      // Check radar line-of-sight & terrain masking!
      const hasLos = this.hasRadarLineOfSight(
        g.position.clone().add(new THREE.Vector3(0, 18, 0)),
        this.playerPos,
        dist
      );

      if (!hasLos) {
        g.isPaintingPlayer = false;
        g.isLockingPlayer = false;
        g.lockTimer = Math.max(0, g.lockTimer - dt * 2.0);
        continue;
      }

      g.isPaintingPlayer = true;

      // Rotate SAM launcher / Shilka turret toward player
      if (g.turretMesh) {
        const dx = this.playerPos.x - g.position.x;
        const dz = this.playerPos.z - g.position.z;
        const worldBearing = Math.atan2(dx, -dz);
        g.turretMesh.rotation.y = -(worldBearing - g.headingRad);
      }

      if (dist <= g.fireRangeM) {
        g.isLockingPlayer = true;
        g.lockTimer += dt;

        if (g.threatKind === 'SAM') {
          if (g.lockTimer >= this.diffProfile.enemyRadarLockTimeSec && g.fireCooldown <= 0) {
            this.fireEnemySam(g);
            g.fireCooldown = this.diffProfile.enemyFireCooldownSec;
            g.lockTimer = this.diffProfile.enemyRadarLockTimeSec * 0.4;
          }
        } else if (g.threatKind === 'AAA') {
          // Rapid Shilka radar-directed AAA bursts
          if (g.lockTimer >= 0.8 && g.fireCooldown <= 0) {
            this.fireEnemyAaa(g, dist);
            g.fireCooldown = 0.28 + Math.random() * 0.18;
          }
        }
      } else {
        g.isLockingPlayer = false;
        g.lockTimer = Math.max(0, g.lockTimer - dt);
      }
    }
  }

  private fireEnemySam(sam: SimGroundEntity): void {
    const launchPos = sam.position.clone().add(new THREE.Vector3(0, 14, 0));
    const dir = this.playerPos
      .clone()
      .sub(launchPos)
      .add(new THREE.Vector3(0, 80, 0))
      .normalize();

    const mesh = buildMissileMesh(true, true);
    mesh.position.copy(launchPos);
    this.scene.add(mesh);
    this.effects.spawnSmokePuff(launchPos, 6, 0xd8d2c8);

    const spd = this.diffProfile.enemyMissileSpeedMs;
    this.projectiles.push({
      id: `sam-${this.uidCounter++}`,
      isPlayer: false,
      weaponId: 'ENEMY_SAM',
      guidance: 'ENEMY_SAM',
      position: launchPos,
      velocity: dir.multiplyScalar(spd),
      quaternion: new THREE.Quaternion(),
      speedMs: spd,
      turnRateRad: (this.diffProfile.enemyMissileTurnDeg * Math.PI) / 180,
      damage: 46,
      splashRadiusM: 28,
      ageSec: 0,
      maxLifeSec: 17,
      targetId: 'PLAYER',
      targetIsAir: true,
      spoofed: false,
      decoyTargetPos: null,
      energyBleed: 0,
      mesh,
      smokeAcc: 0,
      sourceLabel: sam.name,
    });

    this.setBanner(`SAM LAUNCH DETECTED! // DEPLOY CHAFF [E] & BREAK!`, 3.2);
  }

  private fireEnemyAaa(aaa: SimGroundEntity, dist: number): void {
    const muzzle = aaa.position.clone().add(new THREE.Vector3(0, 10, 0));
    const shellSpeed = 920;
    const tof = dist / shellSpeed;
    const aimPoint = this.playerPos.clone().addScaledVector(this.playerVel, tof * 0.88);

    const inaccuracy = (1.45 - this.diffProfile.aaaAccuracyMult * 0.7) * 0.055;
    const dir = aimPoint
      .sub(muzzle)
      .normalize()
      .add(
        new THREE.Vector3(
          (Math.random() - 0.5) * inaccuracy,
          (Math.random() - 0.5) * inaccuracy,
          (Math.random() - 0.5) * inaccuracy
        )
      )
      .normalize();

    const mesh = buildTracerMesh(true);
    mesh.position.copy(muzzle);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    mesh.quaternion.copy(q);
    this.scene.add(mesh);

    this.projectiles.push({
      id: `aaa-${this.uidCounter++}`,
      isPlayer: false,
      weaponId: 'ENEMY_AAA',
      guidance: 'ENEMY_AAA',
      position: muzzle,
      velocity: dir.multiplyScalar(shellSpeed),
      quaternion: q,
      speedMs: shellSpeed,
      turnRateRad: 0,
      damage: 11,
      splashRadiusM: 12,
      ageSec: 0,
      maxLifeSec: 3.6,
      targetId: null,
      targetIsAir: true,
      spoofed: false,
      decoyTargetPos: null,
      energyBleed: 0,
      mesh,
      smokeAcc: 0,
    });
  }

  private updateEnemyAircraft(dt: number): void {
    const detectRange =
      this.difficulty === 'ROOKIE' ? 8800 : this.difficulty === 'VETERAN' ? 12500 : 15800;

    for (const air of this.enemyAircraft) {
      if (air.destroyed || !air.active) continue;

      air.fireCooldown = Math.max(0, air.fireCooldown - dt);
      air.gunCooldown = Math.max(0, air.gunCooldown - dt);
      air.radarJammedTimer = Math.max(0, air.radarJammedTimer - dt);
      if (air.evadeTimer > 0) air.evadeTimer -= dt;

      // Damaged bandit trails smoke
      if (air.hp < 65) {
        air.smokeTimer += dt;
        if (air.smokeTimer > 0.08) {
          air.smokeTimer = 0;
          this.effects.spawnSmokePuff(air.position, 2.6, 0x333333);
        }
      }

      const distToPlayer = air.position.distanceTo(this.playerPos);
      const canSeePlayer =
        !this.onGround &&
        distToPlayer < detectRange &&
        (!this.isTerrainMasked || distToPlayer < 3200);

      if (air.evadeTimer > 0) {
        air.aiState = 'EVADE';
      } else if (canSeePlayer) {
        air.aiState = distToPlayer < 3800 ? 'DOGFIGHT' : 'INTERCEPT';
      } else {
        air.aiState = 'PATROL';
      }

      // Compute desired target point for AI steering
      let desiredPoint: THREE.Vector3;
      let targetSpeed = 215;

      if (air.aiState === 'PATROL') {
        air.patrolAngle += dt * 0.075;
        desiredPoint = new THREE.Vector3(
          air.patrolCenter.x + Math.cos(air.patrolAngle) * air.patrolRadiusM,
          air.patrolCenter.y,
          air.patrolCenter.z + Math.sin(air.patrolAngle) * air.patrolRadiusM
        );
        targetSpeed = 205;
      } else if (air.aiState === 'EVADE') {
        // Break turn perpendicular + climb/weave
        const away = air.position.clone().sub(this.playerPos).normalize();
        const side = new THREE.Vector3(-away.z, 0.35, away.x).normalize();
        desiredPoint = air.position.clone().addScaledVector(side, 2000);
        targetSpeed = 265;
      } else {
        // INTERCEPT or DOGFIGHT
        if (distToPlayer < 520) {
          // Avoid mid-air ramming: extend past and re-turn
          const away = air.position.clone().sub(this.playerPos).normalize();
          desiredPoint = air.position.clone().addScaledVector(away, 1500).add(new THREE.Vector3(0, 220, 0));
        } else {
          desiredPoint = this.playerPos.clone().addScaledVector(this.playerVel, 0.8);
        }
        targetSpeed = this.difficulty === 'ACE' ? 275 : this.difficulty === 'VETERAN' ? 245 : 215;
      }

      // Terrain floor safety for AI aircraft
      const gy = this.terrain.getHeightAt(air.position.x, air.position.z);
      if (desiredPoint.y < gy + 260) {
        desiredPoint.y = gy + 320;
      }
      if (air.position.y < gy + 190) {
        desiredPoint.y = gy + 500;
      }

      const desiredDir = desiredPoint.sub(air.position).normalize();
      const curFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(air.quaternion);
      const aiTurnRate =
        (this.difficulty === 'ACE' ? 0.95 : this.difficulty === 'VETERAN' ? 0.72 : 0.48) * dt;
      curFwd.lerp(desiredDir, Math.min(1, aiTurnRate)).normalize();

      // Bank visual roll into turn
      const worldUp = new THREE.Vector3(0, 1, 0);
      const crossTurn = new THREE.Vector3().crossVectors(
        new THREE.Vector3(0, 0, -1).applyQuaternion(air.quaternion),
        desiredDir
      );
      const bankAngle = Math.max(-1.05, Math.min(1.05, -crossTurn.y * 2.4));

      const lookMat = new THREE.Matrix4().lookAt(new THREE.Vector3(), curFwd, worldUp);
      const targetQ = new THREE.Quaternion().setFromRotationMatrix(lookMat);
      const rollQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), bankAngle);
      targetQ.multiply(rollQ);
      air.quaternion.slerp(targetQ, Math.min(1, 3.8 * dt));

      air.speedMs += (targetSpeed - air.speedMs) * Math.min(1, 1.5 * dt);
      const finalFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(air.quaternion);
      air.velocity.copy(finalFwd).multiplyScalar(air.speedMs);
      air.position.addScaledVector(air.velocity, dt);
      air.position.y = Math.max(gy + 120, air.position.y);

      air.mesh.position.copy(air.position);
      air.mesh.quaternion.copy(air.quaternion);

      if (air.speedMs > 40) {
        // Wingtip contrails
        const leftWingtip = air.position.clone().add(new THREE.Vector3(-11.0, 0.25, 4.0).applyQuaternion(air.quaternion));
        const rightWingtip = air.position.clone().add(new THREE.Vector3(11.0, 0.25, 4.0).applyQuaternion(air.quaternion));
        this.effects.spawnContrail(leftWingtip);
        this.effects.spawnContrail(rightWingtip);

        // Engine exhaust
        const exhaust = air.position.clone().add(new THREE.Vector3(0, 0.02, 10.0).applyQuaternion(air.quaternion));
        this.effects.spawnExhaust(exhaust);
      }

      // Enemy Interceptor Radar & Weapons Logic
      air.isPaintingPlayer = false;
      air.isLockingPlayer = false;

      if (canSeePlayer && air.radarJammedTimer <= 0) {
        const toPlayer = this.playerPos.clone().sub(air.position).normalize();
        const noseDot = finalFwd.dot(toPlayer);
        if (noseDot > 0.45) {
          air.isPaintingPlayer = true;
        }

        const maxEngageDist = this.difficulty === 'ROOKIE' ? 5200 : 7800;
        
        if (noseDot > 0.88 && distToPlayer < 1800 && air.gunCooldown <= 0) {
          this.fireEnemyAirGun(air, distToPlayer);
          air.gunCooldown = 0.12;
        }

        if (noseDot > 0.82 && distToPlayer < maxEngageDist && distToPlayer > 420) {
          air.isLockingPlayer = true;
          air.lockTimer += dt;

          if (air.lockTimer >= this.diffProfile.enemyRadarLockTimeSec && air.fireCooldown <= 0) {
            const useIr = distToPlayer < 3600;
            this.fireEnemyAirMissile(air, useIr);
            air.fireCooldown = this.diffProfile.enemyFireCooldownSec * 1.1;
            air.lockTimer = 0;
          }
        } else {
          air.lockTimer = Math.max(0, air.lockTimer - dt);
        }
      } else {
        air.lockTimer = Math.max(0, air.lockTimer - dt * 1.5);
      }
    }
  }

  private fireEnemyAirMissile(air: SimEnemyAircraft, isIr: boolean): void {
    const launchPos = air.position.clone().add(new THREE.Vector3(0, -2, 0));
    const dir = this.playerPos.clone().sub(launchPos).normalize();
    const mesh = buildMissileMesh(true, false);
    mesh.position.copy(launchPos);
    this.scene.add(mesh);

    const spd = this.diffProfile.enemyMissileSpeedMs + (isIr ? 25 : 65);
    this.projectiles.push({
      id: `aam-${this.uidCounter++}`,
      isPlayer: false,
      weaponId: isIr ? 'ENEMY_IR' : 'ENEMY_RADAR',
      guidance: isIr ? 'ENEMY_IR' : 'ENEMY_RADAR',
      position: launchPos,
      velocity: dir.multiplyScalar(spd),
      quaternion: air.quaternion.clone(),
      speedMs: spd,
      turnRateRad: ((this.diffProfile.enemyMissileTurnDeg + (isIr ? 5 : 0)) * Math.PI) / 180,
      damage: 42,
      splashRadiusM: 22,
      ageSec: 0,
      maxLifeSec: 15,
      targetId: 'PLAYER',
      targetIsAir: true,
      spoofed: false,
      decoyTargetPos: null,
      energyBleed: 0,
      mesh,
      smokeAcc: 0,
      sourceLabel: air.callsign,
    });

    this.setBanner(
      isIr
        ? `BANDIT FOX-2 (IR MISSILE)! // CUT AFTERBURNER & DEPLOY FLARES [F]!`
        : `BANDIT FOX-1 (RADAR MISSILE)! // DEPLOY CHAFF [E] & BREAK!`,
      3.4
    );
  }

  private fireEnemyAirGun(air: SimEnemyAircraft, dist: number): void {
    const muzzle = air.position.clone().addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(air.quaternion), 5);
    const shellSpeed = 950;
    const tof = dist / shellSpeed;
    const aimPoint = this.playerPos.clone().addScaledVector(this.playerVel, tof * 0.9);

    const inaccuracy = (1.2 - this.diffProfile.aaaAccuracyMult * 0.5) * 0.04;
    const dir = aimPoint
      .sub(muzzle)
      .normalize()
      .add(
        new THREE.Vector3(
          (Math.random() - 0.5) * inaccuracy,
          (Math.random() - 0.5) * inaccuracy,
          (Math.random() - 0.5) * inaccuracy
        )
      )
      .normalize();

    const mesh = buildTracerMesh(true);
    mesh.position.copy(muzzle);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    mesh.quaternion.copy(q);
    this.scene.add(mesh);

    this.projectiles.push({
      id: `gun-${this.uidCounter++}`,
      isPlayer: false,
      weaponId: 'ENEMY_AAA',
      guidance: 'ENEMY_AAA',
      position: muzzle,
      velocity: dir.multiplyScalar(shellSpeed + air.speedMs),
      quaternion: q,
      speedMs: shellSpeed + air.speedMs,
      turnRateRad: 0,
      damage: 10,
      splashRadiusM: 10,
      ageSec: 0,
      maxLifeSec: 3.0,
      targetId: null,
      targetIsAir: true,
      spoofed: false,
      decoyTargetPos: null,
      energyBleed: 0,
      mesh,
      smokeAcc: 0,
    });
  }

  private compileRwrThreats(): void {
    this.rwrThreats = [];
    this.inboundMissileAlert = false;

    const noseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const playerHdg = Math.atan2(noseFwd.x, -noseFwd.z);

    const calcBearing = (pos: THREE.Vector3): number => {
      const dx = pos.x - this.playerPos.x;
      const dz = pos.z - this.playerPos.z;
      let rel = Math.atan2(dx, -dz) - playerHdg;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      return rel;
    };

    // Active inbound missiles
    for (const m of this.projectiles) {
      if (!m.isPlayer && !m.spoofed && m.guidance !== 'ENEMY_AAA') {
        this.inboundMissileAlert = true;
        const dist = m.position.distanceTo(this.playerPos);
        this.rwrThreats.push({
          id: m.id,
          code: m.guidance === 'ENEMY_SAM' ? 'S' : 'M',
          bearingRad: calcBearing(m.position),
          distanceNorm: Math.max(0.15, Math.min(0.95, dist / 8000)),
          status: 'LAUNCH',
        });
      }
    }

    // Ground SAM / AAA emitters
    for (const g of this.groundEntities) {
      if (!g.destroyed && g.isPaintingPlayer) {
        const dist = g.position.distanceTo(this.playerPos);
        this.rwrThreats.push({
          id: g.id,
          code: g.threatKind === 'SAM' ? 'S' : 'A',
          bearingRad: calcBearing(g.position),
          distanceNorm: Math.max(0.22, Math.min(0.95, dist / 9500)),
          status: g.isLockingPlayer ? 'LOCK' : 'SEARCH',
        });
      }
    }

    // Enemy aircraft radars
    for (const a of this.enemyAircraft) {
      if (!a.destroyed && a.active && a.isPaintingPlayer) {
        const dist = a.position.distanceTo(this.playerPos);
        this.rwrThreats.push({
          id: a.id,
          code: 'M',
          bearingRad: calcBearing(a.position),
          distanceNorm: Math.max(0.22, Math.min(0.95, dist / 11000)),
          status: a.isLockingPlayer ? 'LOCK' : 'SEARCH',
        });
      }
    }
  }

  private updateCamera(dt: number): void {
    const noseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const upVec = new THREE.Vector3(0, 1, 0).applyQuaternion(this.playerQuat);

    const targetFov = (this.afterburner || this.airspeedKnots > 420) ? 72 : 62;
    const fovDelta = targetFov - this.camera.fov;
    if (Math.abs(fovDelta) > 0.05) {
      this.camera.fov += fovDelta * Math.min(1, 4.5 * dt);
      if (Math.abs(this.camera.fov - targetFov) <= 0.05) {
        this.camera.fov = targetFov;
      }
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraMode === 'COCKPIT') {
      const eyeOffset = new THREE.Vector3(0, 1.35, -6.1).applyQuaternion(this.playerQuat);
      this.camera.position.copy(this.playerPos).add(eyeOffset);
      this.camera.quaternion.copy(this.playerQuat);
    } else if (this.cameraMode === 'CHASE') {
      const desiredOffset = new THREE.Vector3(0, 7.2, 28.5).applyQuaternion(this.playerQuat);
      const desiredPos = this.playerPos.clone().add(desiredOffset);
      const gy = this.terrain.getHeightAt(desiredPos.x, desiredPos.z);
      desiredPos.y = Math.max(gy + 3.5, desiredPos.y);

      this.chaseCamPos.lerp(desiredPos, Math.min(1, 4.5 * dt));
      this.camera.position.copy(this.chaseCamPos);

      const lookTarget = this.playerPos.clone().addScaledVector(noseFwd, 36);
      this.camera.up.copy(upVec).lerp(new THREE.Vector3(0, 1, 0), 0.35).normalize();
      this.camera.lookAt(lookTarget);
    } else {
      // PADLOCK / TARGET VIEW: canopy camera slewed directly onto designated target!
      const tgt = this.getDesignatedTargetInfo();
      if (tgt) {
        const eyeOffset = new THREE.Vector3(0, 1.55, -5.8).applyQuaternion(this.playerQuat);
        this.camera.position.copy(this.playerPos).add(eyeOffset);
        this.camera.up.set(0, 1, 0);
        this.camera.lookAt(tgt.position);
      } else {
        // Target lost or destroyed while in padlock
        this.cameraMode = 'CHASE';
        this.setBanner('TARGET LOST - REVERTING TO CHASE CAM', 2.0);
      }
    }
  }

  private syncAudio(dt: number, gunFiring: boolean): void {
    const spec = this.selectedWeaponSpec;
    let irGrowlMode: 'OFF' | 'SEARCH' | 'LOCKED' = 'OFF';
    let radarLockMode: 'OFF' | 'LOCKING' | 'LOCKED' = 'OFF';

    if (spec.guidance === 'IR_A2A' && this.ammo.AIM9 > 0 && !this.onGround) {
      irGrowlMode = this.isWeaponLocked ? 'LOCKED' : 'SEARCH';
    } else if (this.isWeaponLocked) {
      radarLockMode = 'LOCKED';
    }

    let rwrState: 'NONE' | 'SEARCH' | 'LOCK' | 'LAUNCH' = 'NONE';
    if (this.inboundMissileAlert) rwrState = 'LAUNCH';
    else if (this.rwrThreats.some((t) => t.status === 'LOCK')) rwrState = 'LOCK';
    else if (this.rwrThreats.length > 0) rwrState = 'SEARCH';

    this.audio.updateFlightAudio(dt, {
      throttle: this.enginePower,
      afterburner: this.afterburner,
      speedKnots: this.airspeedKnots,
      gunFiring,
      irGrowlMode,
      radarLockMode,
      rwrState,
      stalling: this.isStalling && !this.onGround,
      pullUpWarning: this.pullUpWarning,
    });
  }

  private triggerPlayerDestruction(outcome: 'SHOT_DOWN' | 'CRASHED', reason: string): void {
    if (this.endingSequence || this.isFinished) return;
    this.endingSequence = true;
    this.endingTimer = 2.1;
    this.pendingOutcome = outcome;
    this.pendingReason = reason;
    this.playerHp = 0;

    this.audio.stopFlightLoop();
    this.audio.playExplosion(1.6);
    this.effects.spawnExplosion(this.playerPos, 55, !this.onGround);

    this.playerRig.root.visible = false;
    this.cameraMode = 'CHASE';
    this.camera.position.copy(this.playerPos).add(new THREE.Vector3(38, 26, 42));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.playerPos);
    this.setBanner(`MAYDAY! MAYDAY! // ${reason}`, 3.0);
  }

  public abortSortie(): void {
    this.finalizeSortie('ABORTED', 'MISSION ABORTED BY PILOT');
  }

  private finalizeSortie(outcome: SortieStats['outcome'], reason: string): void {
    if (this.isFinished) return;
    this.isFinished = true;
    this.audio.stopFlightLoop();

    const primaries = this.groundEntities.filter((g) => g.isPrimary);
    const secondaries = this.groundEntities.filter((g) => g.isSecondary);
    const sams = this.groundEntities.filter((g) => g.threatKind === 'SAM');
    const aaas = this.groundEntities.filter((g) => g.threatKind === 'AAA');

    this.finalStats = {
      scenarioTitle: `${this.scenario.title} (${this.scenario.codename})`,
      difficulty: this.difficulty,
      flightTimeSec: this.flightTimeSec,
      primaryDestroyed: primaries.filter((p) => p.destroyed).length,
      primaryTotal: primaries.length,
      secondaryDestroyed: secondaries.filter((s) => s.destroyed).length,
      secondaryTotal: secondaries.length,
      airKills: this.enemyAircraft.filter((a) => a.destroyed).length,
      samKills: sams.filter((s) => s.destroyed).length,
      aaaKills: aaas.filter((a) => a.destroyed).length,
      munitionsFired: { ...this.munitionsFired },
      chaffUsed: this.chaffUsed,
      flaresUsed: this.flaresUsed,
      shotsHit: this.shotsHit,
      shotsFiredNonGun: this.shotsFiredNonGun,
      gunRoundsFired: this.gunRoundsFired,
      gunHits: this.gunHits,
      landedSafely: outcome === 'VICTORY',
      outcome,
      outcomeReason: reason,
      hullRemainingPct: Math.max(0, Math.round(this.playerHp)),
    };
  }

  private removeProjectile(idx: number): void {
    const p = this.projectiles[idx];
    this.scene.remove(p.mesh);
    this.projectiles.splice(idx, 1);
  }

  private segmentSphereDist(a: THREE.Vector3, b: THREE.Vector3, center: THREE.Vector3): number {
    const ab = b.clone().sub(a);
    const lenSq = ab.lengthSq();
    if (lenSq < 0.0001) return a.distanceTo(center);
    const t = Math.max(0, Math.min(1, center.clone().sub(a).dot(ab) / lenSq));
    const closest = a.clone().addScaledVector(ab, t);
    return closest.distanceTo(center);
  }
}
