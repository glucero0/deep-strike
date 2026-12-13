import * as THREE from 'three';
import { evaluateScenarioElevation } from '../data/scenarios';
import { ScenarioConfig } from '../types';

export class TerrainSystem {
  public readonly group = new THREE.Group();
  private readonly scenario: ScenarioConfig;
  private readonly gridSegments = 200;
  private readonly spanM = 38000;
  private readonly cellSizeM: number;
  private readonly halfSpanM: number;
  private readonly heights: Float32Array;

  constructor(scenario: ScenarioConfig) {
    this.scenario = scenario;
    this.cellSizeM = this.spanM / this.gridSegments;
    this.halfSpanM = this.spanM / 2;
    const cols = this.gridSegments + 1;
    this.heights = new Float32Array(cols * cols);

    for (let iz = 0; iz <= this.gridSegments; iz++) {
      const z = -this.halfSpanM + iz * this.cellSizeM;
      for (let ix = 0; ix <= this.gridSegments; ix++) {
        const x = -this.halfSpanM + ix * this.cellSizeM;
        this.heights[iz * cols + ix] = evaluateScenarioElevation(scenario, x, z);
      }
    }

    this.buildTerrainMesh();
    this.buildHorizonApron();
    if (scenario.palette.hasWater) {
      this.buildWaterPlane();
    }
    this.buildSkyDome();
  }

  /**
   * Exact triangle-barycentric height query matching the rendered flat-shaded mesh.
   */
  public getHeightAt(x: number, z: number): number {
    const gx = (x + this.halfSpanM) / this.cellSizeM;
    const gz = (z + this.halfSpanM) / this.cellSizeM;
    const cols = this.gridSegments + 1;

    if (gx < 0 || gz < 0 || gx >= this.gridSegments || gz >= this.gridSegments) {
      return evaluateScenarioElevation(this.scenario, x, z);
    }

    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;

    const h00 = this.heights[iz * cols + ix];
    const h10 = this.heights[iz * cols + (ix + 1)];
    const h01 = this.heights[(iz + 1) * cols + ix];
    const h11 = this.heights[(iz + 1) * cols + (ix + 1)];

    // Match triangle split: (00, 01, 10) for fx + fz <= 1, else (10, 01, 11)
    let h: number;
    if (fx + fz <= 1) {
      h = h00 + fx * (h10 - h00) + fz * (h01 - h00);
    } else {
      h = h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
    }

    if (this.scenario.palette.hasWater) {
      return Math.max(h, this.scenario.palette.waterLevelM);
    }
    return h;
  }

  private buildTerrainMesh(): void {
    const segs = this.gridSegments;
    const cols = segs + 1;
    const triCount = segs * segs * 2;
    const positions = new Float32Array(triCount * 9);
    const colors = new Float32Array(triCount * 9);

    const pal = this.scenario.palette;
    let ptr = 0;

    const writeTri = (
      x0: number, y0: number, z0: number,
      x1: number, y1: number, z1: number,
      x2: number, y2: number, z2: number,
      checkerShift: number
    ) => {
      positions[ptr] = x0;
      positions[ptr + 1] = y0;
      positions[ptr + 2] = z0;
      positions[ptr + 3] = x1;
      positions[ptr + 4] = y1;
      positions[ptr + 5] = z1;
      positions[ptr + 6] = x2;
      positions[ptr + 7] = y2;
      positions[ptr + 8] = z2;

      const avgY = (y0 + y1 + y2) / 3;
      const maxDiff = Math.max(Math.abs(y0 - y1), Math.abs(y1 - y2), Math.abs(y2 - y0));
      const [r, g, b] = this.pickFacetColor(avgY, maxDiff, checkerShift, pal);

      for (let v = 0; v < 9; v += 3) {
        colors[ptr + v] = r;
        colors[ptr + v + 1] = g;
        colors[ptr + v + 2] = b;
      }
      ptr += 9;
    };

    for (let iz = 0; iz < segs; iz++) {
      const z0 = -this.halfSpanM + iz * this.cellSizeM;
      const z1 = z0 + this.cellSizeM;
      for (let ix = 0; ix < segs; ix++) {
        const x0 = -this.halfSpanM + ix * this.cellSizeM;
        const x1 = x0 + this.cellSizeM;

        const h00 = this.heights[iz * cols + ix];
        const h10 = this.heights[iz * cols + (ix + 1)];
        const h01 = this.heights[(iz + 1) * cols + ix];
        const h11 = this.heights[(iz + 1) * cols + (ix + 1)];

        // Subtle MicroProse VGA tile checker variation
        const checker = ((ix + iz) & 1) === 0 ? 1.0 : 0.945;

        // Counter-clockwise upward winding in Three.js XZ (Y up): (x0,z0) -> (x0,z1) -> (x1,z0)
        writeTri(x0, h00, z0, x0, h01, z1, x1, h10, z0, checker);
        writeTri(x1, h10, z0, x0, h01, z1, x1, h11, z1, checker * 0.985);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const mat = new THREE.MeshLambertMaterial({
      vertexColors: true,
      flatShading: true,
    });

    const mesh = new THREE.Mesh(geom, mat);
    this.group.add(mesh);
  }

  private pickFacetColor(
    y: number,
    slopeDelta: number,
    checker: number,
    pal: ScenarioConfig['palette']
  ): [number, number, number] {
    let c0 = pal.lowColor;
    let c1 = pal.midColor;
    let t = 0;

    if (this.scenario.id === 'mountain') {
      if (y < 220) {
        c0 = pal.lowColor;
        c1 = pal.midColor;
        t = (y - 60) / 160;
      } else if (y < 580) {
        c0 = pal.midColor;
        c1 = pal.highColor;
        t = (y - 220) / 360;
      } else {
        c0 = pal.highColor;
        c1 = pal.peakColor;
        t = (y - 580) / 360;
      }
      // Steep cliffs show exposed granite
      if (slopeDelta > 58 && y < 740) {
        c0 = pal.highColor;
        c1 = pal.highColor;
      }
    } else if (this.scenario.id === 'coastal') {
      if (y < 52) {
        c0 = pal.lowColor;
        c1 = pal.lowColor;
        t = 0;
      } else if (y < 145) {
        c0 = pal.midColor;
        c1 = pal.highColor;
        t = (y - 52) / 93;
      } else {
        c0 = pal.highColor;
        c1 = pal.peakColor;
        t = (y - 145) / 160;
      }
    } else {
      // Desert
      if (y < 135) {
        c0 = pal.lowColor;
        c1 = pal.midColor;
        t = (y - 40) / 95;
      } else if (y < 270) {
        c0 = pal.midColor;
        c1 = pal.highColor;
        t = (y - 135) / 135;
      } else {
        c0 = pal.highColor;
        c1 = pal.peakColor;
        t = (y - 270) / 190;
      }
    }

    const k = Math.max(0, Math.min(1, t));
    const r = ((c0[0] + (c1[0] - c0[0]) * k) / 255) * checker;
    const g = ((c0[1] + (c1[1] - c0[1]) * k) / 255) * checker;
    const b = ((c0[2] + (c1[2] - c0[2]) * k) / 255) * checker;
    return [r, g, b];
  }

  private buildHorizonApron(): void {
    const pal = this.scenario.palette;
    const baseColor = pal.hasWater
      ? new THREE.Color(pal.waterColor)
      : new THREE.Color(pal.lowColor[0] / 255, pal.lowColor[1] / 255, pal.lowColor[2] / 255);

    const apronGeom = new THREE.PlaneGeometry(180000, 180000);
    apronGeom.rotateX(-Math.PI / 2);
    const apronMat = new THREE.MeshLambertMaterial({ color: baseColor });
    const apron = new THREE.Mesh(apronGeom, apronMat);
    apron.position.y = pal.hasWater ? pal.waterLevelM - 2 : 12;
    this.group.add(apron);
  }

  private buildWaterPlane(): void {
    const pal = this.scenario.palette;
    const waterGeom = new THREE.PlaneGeometry(120000, 120000, 32, 32);
    waterGeom.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhongMaterial({
      color: new THREE.Color(pal.waterColor),
      emissive: new THREE.Color(pal.waterColor).multiplyScalar(0.18),
      shininess: 35,
      flatShading: true,
    });
    const water = new THREE.Mesh(waterGeom, waterMat);
    water.position.y = pal.waterLevelM;
    this.group.add(water);
  }

  private buildSkyDome(): void {
    const pal = this.scenario.palette;
    const topCol = new THREE.Color(pal.skyTop);
    const horCol = new THREE.Color(pal.skyHorizon);

    const skyGeom = new THREE.SphereGeometry(72000, 24, 16);
    const pos = skyGeom.attributes.position;
    const skyColors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      // Quantize slightly into classic VGA sky gradient bands!
      const rawT = Math.max(0, Math.min(1, y / 42000));
      const bandedT = Math.floor(rawT * 14) / 14;
      tmp.copy(horCol).lerp(topCol, Math.pow(bandedT, 0.72));
      skyColors[i * 3] = tmp.r;
      skyColors[i * 3 + 1] = tmp.g;
      skyColors[i * 3 + 2] = tmp.b;
    }
    skyGeom.setAttribute('color', new THREE.BufferAttribute(skyColors, 3));

    const skyMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    const skyMesh = new THREE.Mesh(skyGeom, skyMat);
    this.group.add(skyMesh);

    // Low-poly VGA Sun Disc
    const sunGeom = new THREE.CircleGeometry(2400, 12);
    const sunMat = new THREE.MeshBasicMaterial({
      color: pal.sunColor,
      fog: false,
    });
    const sun = new THREE.Mesh(sunGeom, sunMat);
    sun.position.set(24000, 22000, -48000);
    sun.lookAt(0, 0, 0);
    this.group.add(sun);
  }
}
