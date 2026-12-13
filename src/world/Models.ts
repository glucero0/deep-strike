import * as THREE from 'three';
import { GroundUnitType, ScenarioConfig } from '../types';

export interface PlayerAircraftRig {
  root: THREE.Group;
  gearGroup: THREE.Group;
  afterburnerGroup: THREE.Group;
  airbrakeMesh: THREE.Mesh;
  leftElevon: THREE.Mesh;
  rightElevon: THREE.Mesh;
}

function flatMat(color: number, emissive: number = 0x000000): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    color,
    emissive,
    flatShading: true,
  });
}

function createExtrudedTriPrism(
  pts2D: [number, number][],
  depth: number,
  mat: THREE.Material
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(pts2D[0][0], pts2D[0][1]);
  for (let i = 1; i < pts2D.length; i++) {
    shape.lineTo(pts2D[i][0], pts2D[i][1]);
  }
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
  });
  geom.translate(0, 0, -depth / 2);
  geom.computeVertexNormals();
  return new THREE.Mesh(geom, mat);
}

/**
 * Builds the player's twin-engine F-15E Strike Eagle in crisp flat-shaded low-poly style.
 * Forward direction is -Z, Right is +X, Up is +Y.
 */
export function buildF15StrikeEagle(): PlayerAircraftRig {
  const root = new THREE.Group();

  const gunshipGrey = flatMat(0x6d7785);
  const darkSlate = flatMat(0x4a5360);
  const radomeMat = flatMat(0x2d333b);
  const canopyMat = new THREE.MeshPhongMaterial({
    color: 0x3aa4c8,
    emissive: 0x0d2836,
    shininess: 85,
    flatShading: true,
  });
  const nozzleMat = flatMat(0x282b30);
  const ordnanceWhite = flatMat(0xdce2e8);
  const ordnanceOlive = flatMat(0x4c5d3f);

  // Central fuselage spine
  const spineGeom = new THREE.BoxGeometry(2.1, 1.35, 11.5);
  const spine = new THREE.Mesh(spineGeom, gunshipGrey);
  spine.position.set(0, 0.1, 0.4);
  root.add(spine);

  // Forward cockpit fuselage
  const fwdGeom = new THREE.BoxGeometry(1.55, 1.25, 4.8);
  const fwd = new THREE.Mesh(fwdGeom, gunshipGrey);
  fwd.position.set(0, 0.05, -6.5);
  root.add(fwd);

  // Nose radome cone (-Z forward)
  const noseGeom = new THREE.ConeGeometry(0.86, 4.2, 6);
  noseGeom.rotateX(-Math.PI / 2);
  const nose = new THREE.Mesh(noseGeom, radomeMat);
  nose.position.set(0, -0.04, -10.8);
  root.add(nose);

  // Bubble canopy (tandem 2-seat Strike Eagle canopy)
  const canopyGeom = new THREE.ConeGeometry(0.76, 4.6, 6);
  canopyGeom.rotateX(Math.PI / 2);
  canopyGeom.scale(0.95, 0.72, 1.0);
  const canopy = new THREE.Mesh(canopyGeom, canopyMat);
  canopy.position.set(0, 0.86, -5.6);
  root.add(canopy);

  const canopyFwdGeom = new THREE.ConeGeometry(0.72, 2.5, 6);
  canopyFwdGeom.rotateX(-Math.PI / 2);
  canopyFwdGeom.scale(0.92, 0.68, 1.0);
  const canopyFwd = new THREE.Mesh(canopyFwdGeom, canopyMat);
  canopyFwd.position.set(0, 0.83, -8.1);
  root.add(canopyFwd);

  // Twin rectangular shoulder intakes & Conformal Fuel Tanks (CFTs)
  for (const side of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.2, 9.6), darkSlate);
    intake.position.set(side * 1.55, -0.02, 1.0);
    root.add(intake);

    // Angled intake ramp opening
    const intakeLip = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 1.4), radomeMat);
    intakeLip.position.set(side * 1.52, -0.05, -4.1);
    intakeLip.rotation.x = 0.24;
    root.add(intakeLip);

    // Twin engine exhaust nozzles (+Z aft)
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.68, 1.8, 8), nozzleMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(side * 0.9, 0.02, 6.7);
    root.add(nozzle);
  }

  // Swept cropped-delta main wings (XZ plane)
  const wingShapePts: [number, number][] = [
    [1.8, 3.6],   // root leading (-Z is -Y in 2D before rotateX)
    [8.6, -1.5],  // wingtip leading
    [8.6, -3.4],  // wingtip trailing
    [1.8, -4.6],  // root trailing
  ];

  const rightWing = createExtrudedTriPrism(wingShapePts, 0.24, gunshipGrey);
  rightWing.rotation.x = -Math.PI / 2;
  rightWing.position.set(0, 0.25, 0.6);
  root.add(rightWing);

  const leftWingPts: [number, number][] = wingShapePts.map(([px, py]) => [-px, py]);
  leftWingPts.reverse();
  const leftWing = createExtrudedTriPrism(leftWingPts, 0.24, gunshipGrey);
  leftWing.rotation.x = -Math.PI / 2;
  leftWing.position.set(0, 0.25, 0.6);
  root.add(leftWing);

  // Horizontal all-moving stabilators (aft)
  const stabPtsR: [number, number][] = [
    [1.4, -3.6],
    [4.9, -6.2],
    [4.9, -7.4],
    [1.4, -7.2],
  ];
  const rightElevon = createExtrudedTriPrism(stabPtsR, 0.18, darkSlate);
  rightElevon.rotation.x = -Math.PI / 2;
  rightElevon.position.set(0, 0.05, 0.6);
  root.add(rightElevon);

  const stabPtsL: [number, number][] = stabPtsR.map(([px, py]) => [-px, py]);
  stabPtsL.reverse();
  const leftElevon = createExtrudedTriPrism(stabPtsL, 0.18, darkSlate);
  leftElevon.rotation.x = -Math.PI / 2;
  leftElevon.position.set(0, 0.05, 0.6);
  root.add(leftElevon);

  // Iconic F-15 twin vertical tails
  const tailProfile: [number, number][] = [
    [0, 0],
    [-2.4, 3.5],
    [-3.8, 3.5],
    [-4.1, 0],
  ];
  for (const side of [-1, 1]) {
    const vTail = createExtrudedTriPrism(tailProfile, 0.2, gunshipGrey);
    vTail.rotation.y = Math.PI / 2;
    vTail.position.set(side * 1.48, 0.6, 2.7);
    vTail.rotation.z = -side * 0.04;
    root.add(vTail);

    // Tail tip pod
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 1.8), radomeMat);
    pod.position.set(side * 1.62, 4.1, 5.7);
    root.add(pod);
  }

  // Dorsal Speedbrake (deploys upward when braking)
  const airbrakeGeom = new THREE.BoxGeometry(1.5, 0.14, 2.9);
  airbrakeGeom.translate(0, 0, 1.35);
  const airbrakeMesh = new THREE.Mesh(airbrakeGeom, darkSlate);
  airbrakeMesh.position.set(0, 0.8, -1.2);
  root.add(airbrakeMesh);

  // Underwing Weapon Pylons & Visual Stores
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 2.6), darkSlate);
    pylon.position.set(side * 4.1, -0.1, 0.8);
    root.add(pylon);

    // Wingrail AIM-9 / AIM-120 missiles
    const aam = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.9, 6), ordnanceWhite);
    aam.rotation.x = Math.PI / 2;
    aam.position.set(side * 4.45, -0.05, 0.6);
    root.add(aam);

    // Under-pylon Strike Bomb / AGM
    const agm = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 3.2, 6), ordnanceOlive);
    agm.rotation.x = Math.PI / 2;
    agm.position.set(side * 4.1, -0.45, 0.8);
    root.add(agm);
  }

  // Twin Afterburner Flame Cones
  const afterburnerGroup = new THREE.Group();
  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xff7722,
    transparent: true,
    opacity: 0.88,
  });
  const coreFlameMat = new THREE.MeshBasicMaterial({
    color: 0xfff2aa,
  });

  for (const side of [-1, 1]) {
    const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.52, 4.4, 7), outerFlameMat);
    flameOuter.rotation.x = Math.PI / 2;
    flameOuter.position.set(side * 0.9, 0.02, 9.6);
    afterburnerGroup.add(flameOuter);

    const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.5, 6), coreFlameMat);
    flameCore.rotation.x = Math.PI / 2;
    flameCore.position.set(side * 0.9, 0.02, 8.6);
    afterburnerGroup.add(flameCore);
  }
  afterburnerGroup.visible = false;
  root.add(afterburnerGroup);

  // Retractable Tricycle Landing Gear
  const gearGroup = new THREE.Group();
  const strutMat = flatMat(0xd5dce4);
  const tireMat = flatMat(0x1b1e22);

  // Nose strut & wheel
  const noseStrut = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.5, 0.2), strutMat);
  noseStrut.position.set(0, -1.25, -6.8);
  gearGroup.add(noseStrut);

  const noseWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 10), tireMat);
  noseWheel.rotation.z = Math.PI / 2;
  noseWheel.position.set(0, -1.95, -6.8);
  gearGroup.add(noseWheel);

  // Main landing gear struts & wheels
  for (const side of [-1, 1]) {
    const mainStrut = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, 0.24), strutMat);
    mainStrut.position.set(side * 2.15, -1.22, 1.4);
    gearGroup.add(mainStrut);

    const mainWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.36, 10), tireMat);
    mainWheel.rotation.z = Math.PI / 2;
    mainWheel.position.set(side * 2.25, -1.86, 1.4);
    gearGroup.add(mainWheel);
  }
  root.add(gearGroup);

  return {
    root,
    gearGroup,
    afterburnerGroup,
    airbrakeMesh,
    leftElevon,
    rightElevon,
  };
}

/**
 * Builds an angular low-poly enemy MiG-29 / Su-27 aggressor interceptor.
 */
export function buildEnemyInterceptor(): { root: THREE.Group; afterburner: THREE.Mesh } {
  const root = new THREE.Group();
  const bodyMat = flatMat(0x4b5c6b);
  const camoAccent = flatMat(0x7a3434); // Red aggressor squadron markings
  const canopyMat = flatMat(0xd99b26);
  const darkMat = flatMat(0x23282e);

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.15, 10.5), bodyMat);
  root.add(body);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.82, 4.4, 5), darkMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0, -7.4);
  root.add(nose);

  const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.65, 3.2, 5), canopyMat);
  canopy.rotation.x = Math.PI / 2;
  canopy.position.set(0, 0.72, -3.5);
  root.add(canopy);

  const wingR: [number, number][] = [
    [1.0, 2.8],
    [8.2, -2.0],
    [8.2, -3.5],
    [1.0, -4.2],
  ];
  const rw = createExtrudedTriPrism(wingR, 0.22, bodyMat);
  rw.rotation.x = -Math.PI / 2;
  rw.position.set(0, 0.1, 0.4);
  root.add(rw);

  const wingL: [number, number][] = wingR.map(([x, y]) => [-x, y]);
  wingL.reverse();
  const lw = createExtrudedTriPrism(wingL, 0.22, bodyMat);
  lw.rotation.x = -Math.PI / 2;
  lw.position.set(0, 0.1, 0.4);
  root.add(lw);

  // Twin canted crimson aggressor tails
  const tailPts: [number, number][] = [
    [0, 0],
    [-2.0, 3.0],
    [-3.3, 3.0],
    [-3.6, 0],
  ];
  for (const side of [-1, 1]) {
    const vt = createExtrudedTriPrism(tailPts, 0.2, camoAccent);
    vt.rotation.y = Math.PI / 2;
    vt.rotation.z = -side * 0.14;
    vt.position.set(side * 1.3, 0.5, 2.2);
    root.add(vt);
  }

  const abMat = new THREE.MeshBasicMaterial({ color: 0xff5522 });
  const afterburner = new THREE.Mesh(new THREE.ConeGeometry(0.75, 3.6, 6), abMat);
  afterburner.rotation.x = Math.PI / 2;
  afterburner.position.set(0, 0, 7.0);
  root.add(afterburner);

  // Scale slightly larger (1.35x) so dogfight silhouettes read crisply at 1-2 NM
  root.scale.setScalar(1.35);

  return { root, afterburner };
}

/**
 * Builds the home airbase runway, threshold markings, edge/approach lights, tower, and hangars.
 */
export function buildAirbaseComplex(
  scenario: ScenarioConfig,
  groundY: number
): { group: THREE.Group; radarBar: THREE.Object3D } {
  const group = new THREE.Group();
  group.position.set(scenario.airbaseX, groundY, scenario.airbaseZ);
  // Runway heading: 0 deg = -Z, 90 deg = +X => Three.js Y rotation = -headingRad
  group.rotation.y = -(scenario.runwayHeadingDeg * Math.PI) / 180;

  const rwLen = scenario.runwayLengthM;
  const rwWid = scenario.runwayWidthM;

  // Graded concrete apron & taxiway parallel to runway
  const apronMat = flatMat(0x3a3f47);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(rwWid + 170, 0.6, rwLen + 220), apronMat);
  apron.position.set(85, 0.1, 0);
  group.add(apron);

  // Paved asphalt runway surface (-Z is takeoff direction)
  const asphaltMat = flatMat(0x23272e);
  const runway = new THREE.Mesh(new THREE.BoxGeometry(rwWid, 0.9, rwLen), asphaltMat);
  runway.position.set(0, 0.35, 0);
  group.add(runway);

  // Crisp white centerline dashes & threshold piano-key markings
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xeef4fa });
  for (let z = -rwLen / 2 + 160; z <= rwLen / 2 - 160; z += 110) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 52), stripeMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.86, z);
    group.add(dash);
  }

  for (const endSign of [-1, 1]) {
    for (let x = -rwWid / 2 + 10; x <= rwWid / 2 - 10; x += 9) {
      const key = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 48), stripeMat);
      key.rotation.x = -Math.PI / 2;
      key.position.set(x, 0.87, endSign * (rwLen / 2 - 55));
      group.add(key);
    }

    // Touchdown aiming blocks
    for (const side of [-1, 1]) {
      const block = new THREE.Mesh(new THREE.PlaneGeometry(11, 75), stripeMat);
      block.rotation.x = -Math.PI / 2;
      block.position.set(side * (rwWid * 0.24), 0.87, endSign * (rwLen / 2 - 280));
      group.add(block);
    }
  }

  // Runway Edge Lights & Approach Rabbit Strobe Posts
  const edgeLightMat = new THREE.MeshBasicMaterial({ color: 0xffdd77 });
  const greenThreshMat = new THREE.MeshBasicMaterial({ color: 0x33ff66 });
  const redEndMat = new THREE.MeshBasicMaterial({ color: 0xff3333 });

  for (let z = -rwLen / 2; z <= rwLen / 2; z += 125) {
    for (const side of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 2.4), edgeLightMat);
      l.position.set(side * (rwWid / 2 + 3), 1.8, z);
      group.add(l);
    }
  }

  for (let x = -rwWid / 2; x <= rwWid / 2; x += 10) {
    const southGreen = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.8, 2.8), greenThreshMat);
    southGreen.position.set(x, 1.9, rwLen / 2 + 4);
    group.add(southGreen);

    const northRed = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.8, 2.8), redEndMat);
    northRed.position.set(x, 1.9, -rwLen / 2 - 4);
    group.add(northRed);
  }

  // Extended Approach Lead-In Light Towers (both ends so approaches from either side look great)
  for (const endSign of [-1, 1]) {
    for (let d = 140; d <= 980; d += 140) {
      const beacon = new THREE.Mesh(new THREE.BoxGeometry(4.0, 4.0, 4.0), greenThreshMat);
      beacon.position.set(0, 2.4, endSign * (rwLen / 2 + d));
      group.add(beacon);
    }
  }

  // Control Tower (+X side of runway)
  const towerConcrete = flatMat(0xa5adb8);
  const towerGlass = new THREE.MeshBasicMaterial({ color: 0x55eeff });
  const towerShaft = new THREE.Mesh(new THREE.BoxGeometry(20, 48, 20), towerConcrete);
  towerShaft.position.set(145, 24, -180);
  group.add(towerShaft);

  const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(16, 13, 12, 8), towerGlass);
  towerCab.position.set(145, 54, -180);
  group.add(towerCab);

  const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(18, 7, 8), flatMat(0x525a66));
  towerRoof.position.set(145, 63, -180);
  group.add(towerRoof);

  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(18, 3.2, 2.2), flatMat(0xee5522));
  radarBar.position.set(145, 69, -180);
  group.add(radarBar);

  // Hardened Aircraft Shelters (Hangars)
  const hangarMat = flatMat(0x6c7368);
  const doorMat = flatMat(0x282c32);
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    const hz = i * 240;
    const hangar = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 56, 6, 1, false, 0, Math.PI), hangarMat);
    hangar.rotation.z = Math.PI / 2;
    hangar.rotation.y = Math.PI / 2;
    hangar.position.set(165, 1, hz);
    group.add(hangar);

    const door = new THREE.Mesh(new THREE.BoxGeometry(4, 22, 38), doorMat);
    door.position.set(136, 11, hz);
    group.add(door);
  }

  return { group, radarBar };
}

/**
 * Builds crisp, recognizable low-poly 3D ground targets and defenses,
 * complete with intact and destroyed wreckage meshes.
 */
export function buildGroundUnitMesh(type: GroundUnitType): {
  root: THREE.Group;
  intactGroup: THREE.Group;
  wreckGroup: THREE.Group;
  turret?: THREE.Object3D;
} {
  const root = new THREE.Group();
  const intactGroup = new THREE.Group();
  const wreckGroup = new THREE.Group();
  wreckGroup.visible = false;

  const concrete = flatMat(0x8c8f88);
  const bunkerDark = flatMat(0x565b54);
  const olive = flatMat(0x4b5c3b);
  const sandCamo = flatMat(0x9c8860);
  const redWarn = flatMat(0xcc3322, 0x330800);
  const radomeWhite = flatMat(0xdce4ec);
  const steelMat = flatMat(0x5c6875);

  let turret: THREE.Object3D | undefined;

  // Base pad
  const padSize =
    type.startsWith('PRIMARY') ? 130 : type === 'SAM_SITE' || type === 'AAA_SITE' ? 54 : 80;
  const pad = new THREE.Mesh(new THREE.BoxGeometry(padSize, 3, padSize), bunkerDark);
  pad.position.y = 1.2;
  intactGroup.add(pad);

  if (type === 'PRIMARY_BUNKER') {
    // Hardened trapezoidal command/chemical bunkers + blast doors + comms mast
    const mainBunker = new THREE.Mesh(new THREE.CylinderGeometry(34, 52, 26, 6), concrete);
    mainBunker.position.set(0, 14, 0);
    intactGroup.add(mainBunker);

    for (const side of [-1, 1]) {
      const sub = new THREE.Mesh(new THREE.BoxGeometry(32, 16, 44), olive);
      sub.position.set(side * 42, 9, 10);
      intactGroup.add(sub);
    }

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.5, 46, 5), redWarn);
    mast.position.set(0, 44, -18);
    intactGroup.add(mast);
  } else if (type === 'PRIMARY_RADAR') {
    // Giant geodesic low-poly Phased Array Radome + control hall
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(28, 34, 24, 8), concrete);
    ped.position.set(0, 13, 0);
    intactGroup.add(ped);

    const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(28, 1), radomeWhite);
    dome.position.set(0, 38, 0);
    intactGroup.add(dome);

    const hall = new THREE.Mesh(new THREE.BoxGeometry(58, 16, 30), steelMat);
    hall.position.set(0, 9, 38);
    intactGroup.add(hall);
  } else if (type === 'PRIMARY_PORT') {
    // Drydock basin walls, cargo warehouse, and towering orange harbor gantry cranes
    const warehouse = new THREE.Mesh(new THREE.BoxGeometry(72, 22, 38), steelMat);
    warehouse.position.set(-15, 12, -20);
    intactGroup.add(warehouse);

    for (const cx of [-28, 28]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(8, 52, 12), redWarn);
      leg.position.set(cx, 27, 22);
      intactGroup.add(leg);

      const boom = new THREE.Mesh(new THREE.BoxGeometry(10, 7, 68), redWarn);
      boom.position.set(cx, 50, 36);
      boom.rotation.x = -0.18;
      intactGroup.add(boom);
    }
  } else if (type === 'PRIMARY_FORTRESS') {
    // Octagonal reinforced fortress citadel with 4 corner bastions & missile silos
    const citadel = new THREE.Mesh(new THREE.CylinderGeometry(42, 50, 30, 8), concrete);
    citadel.position.set(0, 16, 0);
    intactGroup.add(citadel);

    for (const [bx, bz] of [
      [-40, -40],
      [40, -40],
      [-40, 40],
      [40, 40],
    ]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(13, 15, 38, 6), bunkerDark);
      tower.position.set(bx, 20, bz);
      intactGroup.add(tower);
    }
    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(9, 0), redWarn);
    beacon.position.set(0, 38, 0);
    intactGroup.add(beacon);
  } else if (type === 'SAM_SITE') {
    // SA-6 / SA-10 Mobile Tracked Chassis + Rotating Triple SAM Rail Launcher
    const hull = new THREE.Mesh(new THREE.BoxGeometry(20, 9, 28), olive);
    hull.position.set(0, 6, 0);
    intactGroup.add(hull);

    const launcherPivot = new THREE.Group();
    launcherPivot.position.set(0, 12, 0);

    const mount = new THREE.Mesh(new THREE.BoxGeometry(14, 7, 14), sandCamo);
    launcherPivot.add(mount);

    for (const mx of [-4.8, 0, 4.8]) {
      const missile = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 22, 6), radomeWhite);
      missile.rotation.x = -Math.PI / 3; // angled 60 deg skyward toward -Z
      missile.position.set(mx, 8, -3);
      launcherPivot.add(missile);

      const tip = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4.5, 6), redWarn);
      tip.rotation.x = -Math.PI / 3;
      tip.position.set(mx, 14.5, -12.5);
      launcherPivot.add(tip);
    }
    intactGroup.add(launcherPivot);
    turret = launcherPivot;
  } else if (type === 'AAA_SITE') {
    // ZSU-23-4 Shilka Tracked Flak Vehicle with rotating quad-cannon & radar dish
    const hull = new THREE.Mesh(new THREE.BoxGeometry(18, 8, 24), olive);
    hull.position.set(0, 5.5, 0);
    intactGroup.add(hull);

    const gunPivot = new THREE.Group();
    gunPivot.position.set(0, 11.5, 0);
    const turretBox = new THREE.Mesh(new THREE.BoxGeometry(13, 6, 14), sandCamo);
    gunPivot.add(turretBox);

    for (const gx of [-2.4, 2.4]) {
      for (const gy of [0.5, 2.8]) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 15, 5), bunkerDark);
        barrel.rotation.x = -Math.PI / 3.2;
        barrel.position.set(gx, gy + 2, -8);
        gunPivot.add(barrel);
      }
    }
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 1.2, 2.2, 6), steelMat);
    dish.rotation.x = Math.PI / 3;
    dish.position.set(0, 6, 6);
    gunPivot.add(dish);

    intactGroup.add(gunPivot);
    turret = gunPivot;
  } else if (type === 'SEC_FUEL') {
    // Cylindrical white/red fuel storage tanks
    for (const [tx, tz] of [
      [-18, -14],
      [18, -14],
      [0, 18],
    ]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 18, 8), radomeWhite);
      tank.position.set(tx, 10, tz);
      intactGroup.add(tank);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(14.3, 14.3, 4, 8), redWarn);
      band.position.set(tx, 14, tz);
      intactGroup.add(band);
    }
  } else if (type === 'SEC_RADAR') {
    // Early-warning lattice tower & wide rotating radar screen
    const base = new THREE.Mesh(new THREE.BoxGeometry(24, 14, 24), concrete);
    base.position.set(0, 8, 0);
    intactGroup.add(base);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(3, 6, 26, 6), steelMat);
    mast.position.set(0, 24, 0);
    intactGroup.add(mast);

    const screen = new THREE.Mesh(new THREE.BoxGeometry(34, 11, 3), redWarn);
    screen.position.set(0, 38, 0);
    intactGroup.add(screen);
    turret = screen;
  } else if (type === 'SEC_SCUD') {
    // 8x8 TEL Truck with elevated ballistic Scud missile
    const truck = new THREE.Mesh(new THREE.BoxGeometry(15, 9, 42), sandCamo);
    truck.position.set(0, 6, 0);
    intactGroup.add(truck);

    const scud = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 36, 7), olive);
    scud.rotation.x = -0.55;
    scud.position.set(0, 20, -4);
    intactGroup.add(scud);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8, 7), redWarn);
    nose.rotation.x = -0.55;
    nose.position.set(0, 36, -15);
    intactGroup.add(nose);
  } else {
    // SEC_DEPOT
    for (const sx of [-20, 20]) {
      const shed = new THREE.Mesh(new THREE.BoxGeometry(26, 15, 48), sandCamo);
      shed.position.set(sx, 9, 0);
      intactGroup.add(shed);
    }
  }

  // Destroyed scorched crater & burning rubble
  const craterMat = flatMat(0x1e1d1b);
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff5511 });
  const crater = new THREE.Mesh(new THREE.CylinderGeometry(padSize * 0.48, padSize * 0.56, 3.5, 8), craterMat);
  crater.position.y = 1.0;
  wreckGroup.add(crater);

  for (let i = 0; i < 5; i++) {
    const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(6 + (i % 3) * 3, 0), craterMat);
    const ang = (i / 5) * Math.PI * 2;
    chunk.position.set(Math.cos(ang) * (padSize * 0.25), 3, Math.sin(ang) * (padSize * 0.25));
    wreckGroup.add(chunk);
  }
  const fireCore = new THREE.Mesh(new THREE.ConeGeometry(7, 14, 5), emberMat);
  fireCore.position.set(0, 7, 0);
  wreckGroup.add(fireCore);

  root.add(intactGroup);
  root.add(wreckGroup);

  return { root, intactGroup, wreckGroup, turret };
}

export function buildMissileMesh(isEnemy: boolean, heavy: boolean = false): THREE.Group {
  const g = new THREE.Group();
  const bodyColor = isEnemy ? 0xee5533 : heavy ? 0x5c6e58 : 0xf0f4f8;
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(heavy ? 0.55 : 0.36, heavy ? 0.55 : 0.36, heavy ? 7.5 : 5.2, 6),
    flatMat(bodyColor)
  );
  body.rotation.x = Math.PI / 2;
  g.add(body);

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(heavy ? 0.9 : 0.65, heavy ? 5.0 : 3.8, 6),
    new THREE.MeshBasicMaterial({ color: isEnemy ? 0xff4411 : 0xffcc44 })
  );
  flame.rotation.x = Math.PI / 2;
  flame.position.z = heavy ? 5.6 : 4.2;
  g.add(flame);
  return g;
}

export function buildBombMesh(smart: boolean): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.45, smart ? 5.8 : 4.6, 6),
    flatMat(smart ? 0x5e704c : 0x45523b)
  );
  body.rotation.x = Math.PI / 2;
  g.add(body);

  if (smart) {
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.8, 6), flatMat(0xcc6622));
    tip.rotation.x = -Math.PI / 2;
    tip.position.z = -3.6;
    g.add(tip);
  }
  return g;
}

export function buildTracerMesh(isEnemy: boolean): THREE.Mesh {
  const geom = new THREE.BoxGeometry(isEnemy ? 0.9 : 0.55, isEnemy ? 0.9 : 0.55, isEnemy ? 16 : 13);
  const mat = new THREE.MeshBasicMaterial({
    color: isEnemy ? 0xff4422 : 0xffee55,
  });
  return new THREE.Mesh(geom, mat);
}
