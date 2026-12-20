import * as THREE from 'three';
import {
  FlightSimulation,
  METERS_TO_FEET,
  MPS_TO_KNOTS,
  TACTICAL_NM_METERS,
} from '../sim/Simulation';
import { InputManager } from '../sim/InputManager';
import { ControlSettings } from '../types';

const HUD_GREEN = '#33ff66';
const HUD_GREEN_DIM = 'rgba(51, 255, 102, 0.42)';
const HUD_GREEN_BG = 'rgba(5, 22, 11, 0.72)';
const HUD_AMBER = '#ffcc33';
const HUD_RED = '#ff4433';
const HUD_CYAN = '#44eeff';

interface ProjectedPoint {
  x: number;
  y: number;
  inFront: boolean;
  onScreen: boolean;
  ndcX: number;
  ndcY: number;
}

export class HudRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;
  private radarSweepAngle = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D HUD canvas context');
    this.ctx = ctx;
    this.resize(window.innerWidth, window.innerHeight);
  }

  public resize(w: number, h: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public clear(): void {
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  public render(
    sim: FlightSimulation,
    input: InputManager,
    settings: ControlSettings,
    dt: number
  ): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    this.radarSweepAngle = (this.radarSweepAngle + dt * 2.4) % (Math.PI * 2);

    // Red damage hit vignette flash
    if (sim.hitFlashTimer > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 45, 25, ${Math.min(0.42, sim.hitFlashTimer * 0.9)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    if (sim.endingSequence) {
      this.drawStatusBanner(sim);
      return;
    }

    // Define HUD optical combiner region
    const isCockpit = sim.cameraMode === 'COCKPIT';
    const hudCenterX = w * 0.5;
    const hudCenterY = isCockpit ? h * 0.40 : h * 0.46;
    const hudHalfW = Math.min(310, w * 0.27);
    const hudHalfH = Math.min(205, h * 0.27);

    // 1. World-projected 3D overlays (ILS gates, Target Box, CCIP, Gun Lead, FPM)
    this.drawWorldTargetOverlays(sim, hudCenterX, hudCenterY, hudHalfW, hudHalfH);

    // 2. Central Green-Phosphor Optical HUD
    this.drawCentralHud(sim, hudCenterX, hudCenterY, hudHalfW, hudHalfH, input, settings);

    // 3. Cockpit Canopy Frame & Lower Instrument Panel (in Cockpit mode) or Tactical Corner MFDs
    if (isCockpit) {
      this.drawCockpitFrameAndDash(sim, settings);
    } else {
      this.drawExternalViewHeaderAndMfds(sim);
    }

    // 4. Top tactical notification banner & bottom quick-help hint
    this.drawStatusBanner(sim);
    this.drawFooterControlsBar(sim, input, settings);
  }

  private projectWorld(sim: FlightSimulation, worldPos: THREE.Vector3): ProjectedPoint {
    const v = worldPos.clone().project(sim.camera);
    // In Three.js camera space, v.z < 1 means in front of far plane; check dot with camera forward
    const camFwd = new THREE.Vector3();
    sim.camera.getWorldDirection(camFwd);
    const inFront = worldPos.clone().sub(sim.camera.position).dot(camFwd) > 0.5;

    const sx = (v.x * 0.5 + 0.5) * this.width;
    const sy = (-v.y * 0.5 + 0.5) * this.height;
    const onScreen = inFront && sx >= 0 && sx <= this.width && sy >= 0 && sy <= this.height;

    return {
      x: sx,
      y: sy,
      inFront,
      onScreen,
      ndcX: v.x,
      ndcY: v.y,
    };
  }

  private drawWorldTargetOverlays(
    sim: FlightSimulation,
    cx: number,
    cy: number,
    halfW: number,
    halfH: number
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 12px "Courier New", monospace';

    // 1. ILS 3D Approach Highway-in-the-Sky Gates
    if (sim.ilsCue.active) {
      const thresh = sim.ilsCue.approachThresholdPos;
      const outDir = sim.ilsCue.runwayDirVec.clone().negate(); // points out along approach path
      const gsTan = Math.tan((3.5 * Math.PI) / 180);

      ctx.strokeStyle = sim.ilsCue.aligned ? HUD_GREEN : HUD_CYAN;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);

      for (const distOut of [900, 2000, 3400, 5000]) {
        if (distOut > sim.ilsCue.distanceM + 500) continue;
        const gateCenter = thresh
          .clone()
          .addScaledVector(outDir, distOut)
          .add(new THREE.Vector3(0, distOut * gsTan, 0));

        const right = new THREE.Vector3(-outDir.z, 0, outDir.x);
        const hw = 45 + distOut * 0.018;
        const hh = 26 + distOut * 0.011;

        const corners = [
          gateCenter.clone().addScaledVector(right, -hw).add(new THREE.Vector3(0, hh, 0)),
          gateCenter.clone().addScaledVector(right, hw).add(new THREE.Vector3(0, hh, 0)),
          gateCenter.clone().addScaledVector(right, hw).add(new THREE.Vector3(0, -hh, 0)),
          gateCenter.clone().addScaledVector(right, -hw).add(new THREE.Vector3(0, -hh, 0)),
        ].map((p) => this.projectWorld(sim, p));

        if (corners.every((c) => c.inFront)) {
          ctx.beginPath();
          ctx.moveTo(corners[0].x, corners[0].y);
          ctx.lineTo(corners[1].x, corners[1].y);
          ctx.lineTo(corners[2].x, corners[2].y);
          ctx.lineTo(corners[3].x, corners[3].y);
          ctx.closePath();
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    }

    // 2. Subtle awareness ticks on non-designated contacts within visual range
    for (const air of sim.enemyAircraft) {
      if (air.destroyed || !air.active || air.id === sim.designatedTargetId) continue;
      const dist = air.position.distanceTo(sim.playerPos);
      if (dist > 11000) continue;
      const p = this.projectWorld(sim, air.position);
      if (!p.onScreen) continue;

      ctx.strokeStyle = HUD_GREEN_DIM;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 8);
      ctx.lineTo(p.x + 8, p.y);
      ctx.lineTo(p.x, p.y + 8);
      ctx.lineTo(p.x - 8, p.y);
      ctx.closePath();
      ctx.stroke();
    }

    for (const g of sim.groundEntities) {
      if (g.destroyed || g.id === sim.designatedTargetId) continue;
      const dist = g.position.distanceTo(sim.playerPos);
      if (dist > (g.isPrimary ? 13500 : 7500)) continue;
      const p = this.projectWorld(sim, g.position);
      if (!p.onScreen) continue;

      ctx.strokeStyle = g.isPrimary ? 'rgba(255, 204, 51, 0.55)' : HUD_GREEN_DIM;
      ctx.lineWidth = 1.1;
      ctx.strokeRect(p.x - 6, p.y - 6, 12, 12);
    }

    // 3. Active Waypoint Ground Marker
    const wp = sim.waypoints[sim.activeWaypointIndex];
    if (wp) {
      const wpPos = new THREE.Vector3(wp.x, wp.altM + 20, wp.z);
      const wpProj = this.projectWorld(sim, wpPos);
      if (wpProj.onScreen) {
        ctx.strokeStyle = HUD_CYAN;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(wpProj.x, wpProj.y, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = HUD_CYAN;
        ctx.fillText(wp.shortCode, wpProj.x + 11, wpProj.y - 6);
      }
    }

    // 4. Designated Target Box (DIAMOND for Air Targets, SQUARE for Ground Targets!)
    const tgt = sim.getDesignatedTargetInfo();
    if (tgt) {
      const p = this.projectWorld(sim, tgt.position);
      const distNm = (tgt.distanceM / TACTICAL_NM_METERS).toFixed(1);
      const closureKts = Math.round(tgt.closureMs * MPS_TO_KNOTS);
      const flashShoot = sim.isWeaponLocked && Math.floor(performance.now() / 160) % 2 === 0;

      if (p.inFront && Math.abs(p.x - cx) < this.width * 0.46 && Math.abs(p.y - cy) < this.height * 0.44) {
        const boxCol = sim.isWeaponLocked ? (flashShoot ? '#ffffff' : HUD_GREEN) : HUD_GREEN;
        ctx.strokeStyle = boxCol;
        ctx.fillStyle = HUD_GREEN;
        ctx.lineWidth = sim.isWeaponLocked ? 2.4 : 1.8;

        const r = 18;
        if (tgt.isAir) {
          // DIAMOND for Air Targets
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - r);
          ctx.lineTo(p.x + r, p.y);
          ctx.lineTo(p.x, p.y + r);
          ctx.lineTo(p.x - r, p.y);
          ctx.closePath();
          ctx.stroke();
        } else {
          // SQUARE for Ground Targets
          ctx.strokeRect(p.x - r + 2, p.y - r + 2, (r - 2) * 2, (r - 2) * 2);
          if (tgt.isPrimary) {
            ctx.strokeRect(p.x - r - 3, p.y - r - 3, (r + 3) * 2, (r + 3) * 2);
          }
        }

        // Lock acquisition progress arc
        if (sim.lockProgress > 0.02 && !sim.isWeaponLocked) {
          ctx.strokeStyle = HUD_AMBER;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 7, -Math.PI / 2, -Math.PI / 2 + sim.lockProgress * Math.PI * 2);
          ctx.stroke();
        }

        // Target Telemetry Label
        ctx.font = 'bold 11px "Courier New", monospace';
        ctx.fillStyle = tgt.isPrimary ? HUD_AMBER : HUD_GREEN;
        ctx.fillText(`${tgt.name}`, p.x + r + 8, p.y - 8);
        ctx.fillStyle = HUD_GREEN;
        ctx.fillText(`${distNm} NM  VC ${closureKts}`, p.x + r + 8, p.y + 5);

        // Target HP bar
        const hpRatio = Math.max(0, Math.min(1, tgt.hp / Math.max(1, tgt.maxHp)));
        ctx.strokeStyle = HUD_GREEN_DIM;
        ctx.lineWidth = 1;
        ctx.strokeRect(p.x + r + 8, p.y + 10, 56, 5);
        ctx.fillStyle = hpRatio > 0.4 ? HUD_GREEN : HUD_AMBER;
        ctx.fillRect(p.x + r + 8, p.y + 10, 56 * hpRatio, 5);

        if (sim.isWeaponLocked) {
          ctx.font = 'bold 14px "Courier New", monospace';
          ctx.fillStyle = flashShoot ? HUD_AMBER : HUD_GREEN;
          ctx.fillText('SHOOT', p.x - 22, p.y + r + 18);
        }
      } else {
        // Off-Screen Target Locator Arrow clamped around HUD perimeter
        const camInv = sim.camera.quaternion.clone().invert();
        const localTgt = tgt.position.clone().sub(sim.camera.position).applyQuaternion(camInv);
        const angle = Math.atan2(localTgt.x, -localTgt.y);
        const clampR = Math.min(halfW, halfH) * 0.88;
        const ax = cx + Math.sin(angle) * clampR;
        const ay = cy - Math.cos(angle) * clampR;

        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(angle);
        ctx.strokeStyle = tgt.isPrimary ? HUD_AMBER : HUD_GREEN;
        ctx.fillStyle = tgt.isPrimary ? HUD_AMBER : HUD_GREEN;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -12);
        ctx.lineTo(8, 6);
        ctx.lineTo(-8, 6);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();

        ctx.font = 'bold 11px "Courier New", monospace';
        ctx.fillStyle = HUD_GREEN;
        ctx.fillText(`${tgt.code} ${distNm}NM`, ax - 32, ay + 20);
      }

      // 5. 20mm Vulcan Lead-Computing Sight Pipper
      if (sim.gunLeadPos && sim.selectedWeaponId === 'VULCAN') {
        const lp = this.projectWorld(sim, sim.gunLeadPos);
        if (lp.inFront) {
          ctx.strokeStyle = HUD_GREEN;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(lp.x, lp.y, 11, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(lp.x, lp.y, 2, 0, Math.PI * 2);
          ctx.fill();

          if (p.inFront) {
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(lp.x, lp.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }
    }

    // 6. CCIP (Continuously Computed Impact Point) Fall-Line & Reticle for Mk-82 Unguided Bombs!
    if (sim.selectedWeaponSpec.guidance === 'CCIP_BOMB' && sim.ccipImpactPos) {
      const fpmWorld = sim.playerPos.clone().addScaledVector(
        sim.playerVel.lengthSq() > 4
          ? sim.playerVel.clone().normalize()
          : new THREE.Vector3(0, 0, -1).applyQuaternion(sim.playerQuat),
        600
      );
      const fpmP = this.projectWorld(sim, fpmWorld);
      const impP = this.projectWorld(sim, sim.ccipImpactPos);

      if (impP.inFront) {
        ctx.strokeStyle = HUD_GREEN;
        ctx.lineWidth = 1.8;

        // Bomb Fall Line (BFL) from Flight Path Marker to CCIP Pipper
        if (fpmP.inFront) {
          ctx.beginPath();
          ctx.moveTo(fpmP.x, fpmP.y + 8);
          ctx.lineTo(impP.x, impP.y);
          ctx.stroke();
        }

        // CCIP Reticle Circle + Center Dot
        ctx.beginPath();
        ctx.arc(impP.x, impP.y, 16, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(impP.x - 22, impP.y);
        ctx.lineTo(impP.x - 10, impP.y);
        ctx.moveTo(impP.x + 10, impP.y);
        ctx.lineTo(impP.x + 22, impP.y);
        ctx.stroke();

        ctx.fillStyle = HUD_GREEN;
        ctx.beginPath();
        ctx.arc(impP.x, impP.y, 2.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = 'bold 11px "Courier New", monospace';
        ctx.fillText(`CCIP ${sim.ccipTimeToImpact.toFixed(1)}S`, impP.x + 20, impP.y + 4);
      }
    }

    ctx.restore();
  }

  private drawCentralHud(
    sim: FlightSimulation,
    cx: number,
    cy: number,
    halfW: number,
    halfH: number,
    input: InputManager,
    settings: ControlSettings
  ): void {
    const ctx = this.ctx;
    ctx.save();

    // Subtle green-tinted optical HUD combiner glass border in Cockpit View
    if (sim.cameraMode === 'COCKPIT') {
      ctx.strokeStyle = 'rgba(51, 255, 102, 0.22)';
      ctx.fillStyle = 'rgba(12, 42, 20, 0.07)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - halfW - 24, cy - halfH - 22, (halfW + 24) * 2, (halfH + 22) * 2, 18);
      ctx.fill();
      ctx.stroke();
    }

    // Compute Aircraft Attitude (Heading, Pitch, Roll)
    const noseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(sim.playerQuat);
    const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(sim.playerQuat);
    const upVec = new THREE.Vector3(0, 1, 0).applyQuaternion(sim.playerQuat);

    let headingDeg = (Math.atan2(noseFwd.x, -noseFwd.z) * 180) / Math.PI;
    if (headingDeg < 0) headingDeg += 360;

    const pitchDeg = Math.asin(Math.max(-1, Math.min(1, noseFwd.y))) * (180 / Math.PI);
    const rollRad = Math.atan2(rightVec.y, upVec.y);

    // 1. Artificial Horizon & Pitch Ladder (clipped inside HUD combiner)
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - halfW * 0.72, cy - halfH * 0.76, halfW * 1.44, halfH * 1.52);
    ctx.clip();

    // Nose waterline ('W' boresight symbol)
    const noseProj = this.projectWorld(
      sim,
      sim.playerPos.clone().addScaledVector(noseFwd, 1000)
    );
    const bx = sim.cameraMode === 'PADLOCK' && noseProj.inFront ? noseProj.x : cx;
    const by = sim.cameraMode === 'PADLOCK' && noseProj.inFront ? noseProj.y : cy;

    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(bx - 16, by);
    ctx.lineTo(bx - 6, by);
    ctx.lineTo(bx - 3, by + 5);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + 3, by + 5);
    ctx.lineTo(bx + 6, by);
    ctx.lineTo(bx + 16, by);
    ctx.stroke();

    // Flight Path Marker (Velocity Vector)
    if (sim.speedMs > 15) {
      const velDir = sim.playerVel.clone().normalize();
      const fpmP = this.projectWorld(sim, sim.playerPos.clone().addScaledVector(velDir, 1000));
      if (fpmP.inFront) {
        const fx = Math.max(cx - halfW * 0.65, Math.min(cx + halfW * 0.65, fpmP.x));
        const fy = Math.max(cy - halfH * 0.68, Math.min(cy + halfH * 0.68, fpmP.y));
        ctx.strokeStyle = HUD_GREEN;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(fx, fy, 7, 0, Math.PI * 2);
        ctx.moveTo(fx - 17, fy);
        ctx.lineTo(fx - 7, fy);
        ctx.moveTo(fx + 7, fy);
        ctx.lineTo(fx + 17, fy);
        ctx.moveTo(fx, fy - 7);
        ctx.lineTo(fx, fy - 14);
        ctx.stroke();
      }
    }

    // Pitch Ladder (only in Cockpit & Chase aligned views)
    if (sim.cameraMode !== 'PADLOCK') {
      const pxPerDeg = (this.height * 0.5) / (sim.camera.fov * 0.5);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-rollRad);

      ctx.strokeStyle = 'rgba(51, 255, 102, 0.78)';
      ctx.fillStyle = HUD_GREEN;
      ctx.font = 'bold 10px "Courier New", monospace';
      ctx.lineWidth = 1.4;

      for (let deg = -80; deg <= 80; deg += 5) {
        const dy = (pitchDeg - deg) * pxPerDeg;
        if (Math.abs(dy) > halfH * 0.85) continue;

        if (deg === 0) {
          // Artificial Horizon Line
          ctx.lineWidth = 2.0;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(-125, dy);
          ctx.lineTo(-32, dy);
          ctx.moveTo(32, dy);
          ctx.lineTo(125, dy);
          ctx.stroke();
          ctx.lineWidth = 1.4;
        } else if (deg % 10 === 0) {
          const isNeg = deg < 0;
          ctx.setLineDash(isNeg ? [5, 4] : []);
          const tickDir = isNeg ? -6 : 6;

          ctx.beginPath();
          ctx.moveTo(-66, dy + tickDir);
          ctx.lineTo(-66, dy);
          ctx.lineTo(-28, dy);
          ctx.moveTo(28, dy);
          ctx.lineTo(66, dy);
          ctx.lineTo(66, dy + tickDir);
          ctx.stroke();

          ctx.setLineDash([]);
          const lbl = `${Math.abs(deg)}`;
          ctx.fillText(lbl, -86, dy + 4);
          ctx.fillText(lbl, 71, dy + 4);
        }
      }
      ctx.restore();
    }

    // Seeker Cone Circle for Guided Missiles
    const spec = sim.selectedWeaponSpec;
    if (
      spec.guidance === 'IR_A2A' ||
      spec.guidance === 'RADAR_A2A' ||
      spec.guidance === 'LOCK_A2G' ||
      spec.guidance === 'STANDOFF_A2G'
    ) {
      const coneR = spec.guidance === 'IR_A2A' ? 54 : 74;
      ctx.strokeStyle = sim.isWeaponLocked ? HUD_GREEN : 'rgba(51, 255, 102, 0.36)';
      ctx.lineWidth = sim.isWeaponLocked ? 1.8 : 1.2;
      ctx.setLineDash(sim.isWeaponLocked ? [] : [6, 5]);
      ctx.beginPath();
      ctx.arc(cx, cy, coneR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Smart Bomb (GBU-12 Paveway) Azimuth Steering Line & Drop Envelope
    if (spec.guidance === 'SMART_BOMB' && sim.smartBombCue.valid) {
      const cue = sim.smartBombCue;
      const steerX = cx + Math.max(-110, Math.min(110, cue.steeringOffsetRad * 210));
      ctx.strokeStyle = cue.inRange ? HUD_AMBER : HUD_GREEN;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(steerX, cy - halfH * 0.65);
      ctx.lineTo(steerX, cy + halfH * 0.65);
      ctx.stroke();

      // Release cue bar sliding down the steering line
      const normDist = Math.max(-1, Math.min(1.5, (cue.horizDistM - cue.minDropM) / Math.max(1, cue.maxDropM - cue.minDropM)));
      const barY = cy + 55 - normDist * 95;
      ctx.fillStyle = cue.inRange ? HUD_AMBER : HUD_GREEN;
      ctx.fillRect(steerX - 18, barY - 2, 36, 5);

      ctx.font = 'bold 12px "Courier New", monospace';
      ctx.fillText(
        cue.inRange ? '>> IN RANGE: DROP GBU <<' : cue.horizDistM > cue.maxDropM ? 'FLY TO DROP ZONE' : 'TOO CLOSE - EXTEND',
        cx - 82,
        cy + halfH * 0.62
      );
    }

    // ILS Localizer & Glideslope Crosshairs inside HUD
    if (sim.ilsCue.active) {
      const locX = cx + sim.ilsCue.localizerErrorNorm * 68;
      const gsY = cy + sim.ilsCue.glideslopeErrorNorm * 58;

      ctx.strokeStyle = HUD_CYAN;
      ctx.lineWidth = 2.0;
      // Localizer vertical needle
      ctx.beginPath();
      ctx.moveTo(locX, cy - 36);
      ctx.lineTo(locX, cy + 36);
      // Glideslope horizontal needle
      ctx.moveTo(cx - 42, gsY);
      ctx.lineTo(cx + 42, gsY);
      ctx.stroke();

      ctx.font = 'bold 11px "Courier New", monospace';
      ctx.fillStyle = HUD_CYAN;
      const ilsDistNm = (sim.ilsCue.distanceM / TACTICAL_NM_METERS).toFixed(1);
      ctx.fillText(
        `ILS RWY ${ilsDistNm}NM ${sim.gearDown ? '[GEAR OK]' : '[DROP GEAR!]'}` ,
        cx - 82,
        cy - halfH * 0.62
      );
    }

    ctx.restore(); // End inner HUD clip

    // 2. Top Heading Tape + Waypoint Caret
    this.drawHeadingTape(sim, headingDeg, cx, cy - halfH - 2, 240);

    // 3. Left Airspeed Tape & Readout + Throttle/G-Load/Gear
    this.drawAirspeedColumn(sim, cx - halfW - 6, cy);

    // 4. Right Altitude Tape & Readout + DLZ Range Bar
    this.drawAltitudeColumn(sim, cx + halfW + 6, cy);

    // 5. Lower HUD Combat & Navigation Readout
    this.drawHudLowerData(sim, cx, cy + halfH + 8, settings);

    // 6. Urgent Flashing Center Warnings (STALL, PULL UP, MISSILE LAUNCH)
    const blink = Math.floor(performance.now() / 190) % 2 === 0;
    ctx.font = 'bold 18px "Courier New", monospace';
    ctx.textAlign = 'center';

    if (sim.inboundMissileAlert && blink) {
      ctx.fillStyle = HUD_RED;
      ctx.fillText('!! MISSILE LAUNCH !!', cx, cy - 72);
    } else if (sim.pullUpWarning && blink) {
      ctx.fillStyle = HUD_RED;
      ctx.fillText('!! PULL UP !!', cx, cy - 48);
    } else if (sim.isStalling && !sim.onGround) {
      if (blink) {
        ctx.fillStyle = HUD_RED;
        ctx.fillText('** STALL // PITCH DOWN **', cx, cy - 52);
      }
      ctx.font = 'bold 11px "Courier New", monospace';
      ctx.fillStyle = HUD_AMBER;
      ctx.fillText('UNLOAD AOA & DIVE FOR AIRSPEED', cx, cy - 35);
    }
    ctx.textAlign = 'left';

    // 7. Virtual Mouse Flight Stick Overlay (if active)
    if (settings.mouseStickEnabled) {
      const mx = cx + input.mouseNormX * 85;
      const my = cy + input.mouseNormY * 85;
      ctx.strokeStyle = 'rgba(68, 238, 255, 0.35)';
      ctx.strokeRect(cx - 85, cy - 85, 170, 170);
      ctx.fillStyle = HUD_CYAN;
      ctx.fillRect(mx - 4, my - 4, 8, 8);
    }

    ctx.restore();
  }

  private drawHeadingTape(
    sim: FlightSimulation,
    headingDeg: number,
    cx: number,
    topY: number,
    tapeW: number
  ): void {
    const ctx = this.ctx;
    const halfTape = tapeW / 2;
    const pxPerDeg = tapeW / 60; // 60 deg visible span

    ctx.save();
    ctx.fillStyle = HUD_GREEN_BG;
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.5;
    ctx.fillRect(cx - halfTape, topY - 22, tapeW, 24);
    ctx.strokeRect(cx - halfTape, topY - 22, tapeW, 24);

    ctx.beginPath();
    ctx.rect(cx - halfTape + 2, topY - 22, tapeW - 4, 24);
    ctx.clip();

    ctx.font = 'bold 11px "Courier New", monospace';
    ctx.fillStyle = HUD_GREEN;
    ctx.textAlign = 'center';

    const startDeg = Math.floor((headingDeg - 35) / 5) * 5;
    const endDeg = Math.ceil((headingDeg + 35) / 5) * 5;

    for (let d = startDeg; d <= endDeg; d += 5) {
      const diff = d - headingDeg;
      const x = cx + diff * pxPerDeg;
      const normD = ((d % 360) + 360) % 360;

      ctx.beginPath();
      ctx.moveTo(x, topY + 2);
      ctx.lineTo(x, topY - (normD % 10 === 0 ? 6 : 3));
      ctx.stroke();

      if (normD % 10 === 0) {
        let lbl = String(Math.round(normD / 10)).padStart(2, '0');
        if (normD === 0) lbl = 'N';
        else if (normD === 90) lbl = 'E';
        else if (normD === 180) lbl = 'S';
        else if (normD === 270) lbl = 'W';
        ctx.fillText(lbl, x, topY - 9);
      }
    }
    ctx.restore();

    // Digital Heading Box & Lubber Caret
    const hdgStr = String(Math.round(headingDeg) % 360).padStart(3, '0');
    ctx.fillStyle = '#061a0c';
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.6;
    ctx.fillRect(cx - 22, topY - 40, 44, 17);
    ctx.strokeRect(cx - 22, topY - 40, 44, 17);
    ctx.fillStyle = HUD_GREEN;
    ctx.font = 'bold 12px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(hdgStr, cx, topY - 27);

    // Waypoint Caret on Heading Tape
    const wp = sim.waypoints[sim.activeWaypointIndex];
    if (wp) {
      const dx = wp.x - sim.playerPos.x;
      const dz = wp.z - sim.playerPos.z;
      let wpBearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
      if (wpBearing < 0) wpBearing += 360;

      let rel = wpBearing - headingDeg;
      while (rel > 180) rel -= 360;
      while (rel < -180) rel += 360;

      const caretX = Math.max(cx - halfTape + 8, Math.min(cx + halfTape - 8, cx + rel * pxPerDeg));
      ctx.fillStyle = HUD_CYAN;
      ctx.beginPath();
      ctx.moveTo(caretX, topY + 3);
      ctx.lineTo(caretX - 6, topY + 12);
      ctx.lineTo(caretX + 6, topY + 12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.textAlign = 'left';
  }

  private drawAirspeedColumn(sim: FlightSimulation, rightEdgeX: number, cy: number): void {
    const ctx = this.ctx;
    const colW = 66;
    const colH = 190;
    const x0 = rightEdgeX - colW;
    const kts = sim.airspeedKnots;

    // Tape frame
    ctx.fillStyle = HUD_GREEN_BG;
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.4;
    ctx.fillRect(x0, cy - colH / 2, colW, colH);
    ctx.strokeRect(x0, cy - colH / 2, colW, colH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, cy - colH / 2 + 2, colW, colH - 4);
    ctx.clip();

    const pxPerKt = 0.9;
    const startKt = Math.max(0, Math.floor((kts - 120) / 20) * 20);
    const endKt = Math.ceil((kts + 120) / 20) * 20;

    // Dynamic critical stall speed band on airspeed tape (rises during steep climbs)
    if (!sim.onGround) {
      const stallY = cy - (sim.criticalStallKnots - kts) * pxPerKt;
      const tapeTop = cy - colH / 2 + 2;
      const tapeBot = cy + colH / 2 - 2;
      if (stallY < tapeBot) {
        const bandTop = Math.max(tapeTop, stallY);
        ctx.fillStyle = sim.isStalling ? 'rgba(255, 68, 51, 0.26)' : 'rgba(255, 204, 51, 0.14)';
        ctx.fillRect(x0 + 1, bandTop, colW - 2, tapeBot - bandTop);
        if (stallY >= tapeTop) {
          ctx.strokeStyle = sim.isStalling ? HUD_RED : HUD_AMBER;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(x0 + 2, stallY);
          ctx.lineTo(rightEdgeX - 1, stallY);
          ctx.stroke();
        }
      }
    }

    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.2;
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.fillStyle = HUD_GREEN_DIM;
    for (let v = startKt; v <= endKt; v += 20) {
      const y = cy - (v - kts) * pxPerKt;
      ctx.beginPath();
      ctx.moveTo(rightEdgeX - 8, y);
      ctx.lineTo(rightEdgeX, y);
      ctx.stroke();
      if (v % 40 === 0) {
        ctx.fillText(String(v), x0 + 6, y + 3);
      }
    }
    ctx.restore();

    // Digital Airspeed Box
    const nearStall = !sim.onGround && kts < sim.criticalStallKnots + 15;
    const spdColor = !sim.onGround && sim.isStalling ? HUD_RED : nearStall ? HUD_AMBER : HUD_GREEN;
    ctx.fillStyle = '#061c0d';
    ctx.strokeStyle = spdColor;
    ctx.lineWidth = 1.8;
    ctx.fillRect(x0 - 6, cy - 12, colW + 4, 24);
    ctx.strokeRect(x0 - 6, cy - 12, colW + 4, 24);
    ctx.fillStyle = spdColor;
    ctx.font = 'bold 14px "Courier New", monospace';
    ctx.fillText(`${Math.round(kts)}`, x0 + 2, cy + 5);
    ctx.font = 'bold 9px "Courier New", monospace';
    ctx.fillText('KTS', x0 + 40, cy + 4);

    // Below tape: Mach, Throttle / AB, G-Load, AOA, Gear & Airbrake
    const mach = (sim.speedMs / 340.3).toFixed(2);
    const yBase = cy + colH / 2 + 16;
    ctx.fillStyle = 'rgba(5, 20, 10, 0.58)';
    ctx.fillRect(x0 - 4, yBase - 12, colW + 8, 78);

    ctx.font = 'bold 11px "Courier New", monospace';
    ctx.fillStyle = HUD_GREEN;
    ctx.fillText(`M ${mach}`, x0, yBase);
    ctx.fillText(`G ${sim.gLoad.toFixed(1)}`, x0, yBase + 15);

    const highAoaWarn = sim.aoaDeg > (sim.gearDown ? 13.5 : 12.0);
    ctx.fillStyle = !sim.onGround && sim.isStalling ? HUD_RED : highAoaWarn ? HUD_AMBER : HUD_GREEN;
    const aoaText =
      Math.abs(sim.aoaDeg) < 9.95 ? sim.aoaDeg.toFixed(1) : sim.aoaDeg.toFixed(0);
    ctx.fillText(`AOA ${aoaText}°`, x0, yBase + 30);

    // Throttle & Spooled Engine Power / Afterburner Bar
    const thrPct = Math.round(sim.throttle * 100);
    ctx.fillStyle = sim.afterburner ? HUD_AMBER : HUD_GREEN;
    ctx.fillText(sim.afterburner ? `THR AB!` : `THR ${thrPct}%`, x0, yBase + 46);
    ctx.strokeStyle = HUD_GREEN;
    ctx.strokeRect(x0, yBase + 53, colW, 8);
    ctx.fillRect(x0 + 1, yBase + 54, (colW - 2) * sim.enginePower, 6);
    // Commanded throttle caret
    const cmdX = x0 + 1 + (colW - 2) * sim.throttle;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cmdX, yBase + 52);
    ctx.lineTo(cmdX, yBase + 62);
    ctx.stroke();

    // Landing Gear & Speedbrake indicators
    ctx.fillStyle = sim.gearDown ? HUD_CYAN : HUD_GREEN_DIM;
    ctx.fillText(sim.gearDown ? '[GEAR DN]' : 'GEAR UP', x0, cy - colH / 2 - 22);
    if (sim.airbrakeActive) {
      ctx.fillStyle = HUD_AMBER;
      ctx.fillText('[SPD BRK]', x0, cy - colH / 2 - 8);
    }
  }

  private drawAltitudeColumn(sim: FlightSimulation, leftEdgeX: number, cy: number): void {
    const ctx = this.ctx;
    const colW = 74;
    const colH = 190;
    const altFt = sim.altitudeFeet;
    const raltFt = sim.radarAltFeet;

    ctx.fillStyle = HUD_GREEN_BG;
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.4;
    ctx.fillRect(leftEdgeX, cy - colH / 2, colW, colH);
    ctx.strokeRect(leftEdgeX, cy - colH / 2, colW, colH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(leftEdgeX, cy - colH / 2 + 2, colW, colH - 4);
    ctx.clip();

    const pxPerFt = 0.09;
    const startFt = Math.max(0, Math.floor((altFt - 1100) / 200) * 200);
    const endFt = Math.ceil((altFt + 1100) / 200) * 200;

    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.fillStyle = HUD_GREEN_DIM;
    for (let f = startFt; f <= endFt; f += 200) {
      const y = cy - (f - altFt) * pxPerFt;
      ctx.beginPath();
      ctx.moveTo(leftEdgeX, y);
      ctx.lineTo(leftEdgeX + 8, y);
      ctx.stroke();
      if (f % 400 === 0) {
        ctx.fillText(String(f), leftEdgeX + 13, y + 3);
      }
    }
    ctx.restore();

    // Digital Barometric Altitude Box
    ctx.fillStyle = '#061c0d';
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.8;
    ctx.fillRect(leftEdgeX + 2, cy - 12, colW + 8, 24);
    ctx.strokeRect(leftEdgeX + 2, cy - 12, colW + 8, 24);
    ctx.fillStyle = HUD_GREEN;
    ctx.font = 'bold 13px "Courier New", monospace';
    ctx.fillText(`${Math.round(altFt)}`, leftEdgeX + 7, cy + 5);
    ctx.font = 'bold 9px "Courier New", monospace';
    ctx.fillText('FT', leftEdgeX + 58, cy + 4);

    // Radar Altitude (AGL), VVI, and Terrain Masking Indicator!
    const yBase = cy + colH / 2 + 16;
    ctx.fillStyle = 'rgba(5, 20, 10, 0.58)';
    ctx.fillRect(leftEdgeX - 4, yBase - 12, colW + 12, 34);
    ctx.font = 'bold 11px "Courier New", monospace';
    ctx.fillStyle = raltFt < 600 ? HUD_CYAN : HUD_GREEN;
    ctx.fillText(`R ${Math.round(raltFt)}FT`, leftEdgeX, yBase);

    const vviFpm = Math.round(sim.verticalSpeedMs * METERS_TO_FEET * 60);
    ctx.fillStyle = HUD_GREEN;
    ctx.fillText(`VV ${vviFpm >= 0 ? '+' : ''}${vviFpm}`, leftEdgeX, yBase + 15);

    if (sim.isTerrainMasked) {
      ctx.fillStyle = HUD_CYAN;
      ctx.fillText('[MASKED]', leftEdgeX, cy - colH / 2 - 10);
    }

    // Weapon Dynamic Launch Zone (DLZ) Range Bar when a target is designated
    const tgt = sim.getDesignatedTargetInfo();
    const spec = sim.selectedWeaponSpec;
    if (tgt && spec.maxRangeM > 0) {
      const dlzX = leftEdgeX - 16;
      const dlzTop = cy - 68;
      const dlzH = 136;
      const scaleMax = Math.max(spec.maxRangeM * 1.3, 6000);
      const maxTickY = dlzTop + dlzH * (1 - spec.maxRangeM / scaleMax);
      const minTickY = dlzTop + dlzH * (1 - spec.minRangeM / scaleMax);
      const curTickY = dlzTop + dlzH * (1 - Math.min(scaleMax, tgt.distanceM) / scaleMax);

      ctx.strokeStyle = HUD_GREEN;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(dlzX, dlzTop);
      ctx.lineTo(dlzX, dlzTop + dlzH);
      // Max/min staples
      ctx.moveTo(dlzX - 5, maxTickY);
      ctx.lineTo(dlzX + 5, maxTickY);
      ctx.moveTo(dlzX - 5, minTickY);
      ctx.lineTo(dlzX + 5, minTickY);
      ctx.stroke();

      // Current target distance caret
      const inEnv = tgt.distanceM <= spec.maxRangeM && tgt.distanceM >= spec.minRangeM;
      ctx.fillStyle = inEnv ? HUD_AMBER : HUD_GREEN;
      ctx.beginPath();
      ctx.moveTo(dlzX - 1, curTickY);
      ctx.lineTo(dlzX - 8, curTickY - 4);
      ctx.lineTo(dlzX - 8, curTickY + 4);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawHudLowerData(sim: FlightSimulation, cx: number, topY: number, settings: ControlSettings): void {
    const ctx = this.ctx;
    const spec = sim.selectedWeaponSpec;
    const ammoLeft = sim.ammo[spec.id];

    ctx.fillStyle = HUD_GREEN_BG;
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.4;
    ctx.fillRect(cx - 175, topY, 350, 42);
    ctx.strokeRect(cx - 175, topY, 350, 42);

    const ammoStr = settings.unlimitedAmmo ? 'Unltd.' : ammoLeft.toString();
    ctx.font = 'bold 13px "Courier New", monospace';
    ctx.fillStyle = (ammoLeft > 0 || settings.unlimitedAmmo) ? HUD_GREEN : HUD_RED;
    ctx.fillText(`WPN: ${spec.hudCode} [${ammoStr}]`, cx - 165, topY + 17);

    const wp = sim.waypoints[sim.activeWaypointIndex];
    if (wp) {
      const distM = Math.hypot(wp.x - sim.playerPos.x, wp.z - sim.playerPos.z);
      const distNm = (distM / TACTICAL_NM_METERS).toFixed(1);
      ctx.fillStyle = HUD_CYAN;
      ctx.font = 'bold 12px "Courier New", monospace';
      ctx.fillText(`${wp.shortCode} ${distNm}NM`, cx + 32, topY + 17);
    }

    const chaffStr = settings.unlimitedAmmo ? 'Unltd.' : sim.chaffCount.toString();
    const flareStr = settings.unlimitedAmmo ? 'Unltd.' : sim.flareCount.toString();
    ctx.font = 'bold 11px "Courier New", monospace';
    ctx.fillStyle = HUD_GREEN;
    ctx.fillText(
      `CHF:${chaffStr}  FLR:${flareStr}  HULL:${Math.ceil(sim.playerHp)}%`,
      cx - 165,
      topY + 34
    );

    const obj = sim.getPrimaryObjectivesState();
    ctx.fillStyle = obj.allPrimaryDone ? HUD_AMBER : HUD_GREEN;
    ctx.fillText(
      obj.allPrimaryDone
        ? 'OBJ: RTB & LAND'
        : `PRI: ${obj.pri1Destroyed ? '[X]' : '[1]'} ${obj.pri2Destroyed ? '[X]' : '[2]'}`,
      cx + 32,
      topY + 34
    );
  }

  /**
   * Draws authentic late-80s/early-90s F-15E cockpit canopy arch, glare shield,
   * Up-Front Controller (UFC), Left Tactical Radar MFD, and Right RWR Scope MFD.
   */
  private drawCockpitFrameAndDash(sim: FlightSimulation, settings: ControlSettings): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    const dashTopY = Math.max(h - 210, h * 0.72);
    const mfdSize = Math.min(176, h - dashTopY - 22, w * 0.22);

    ctx.save();

    // Canopy struts (left & right angled bow frames)
    ctx.strokeStyle = '#1d2229';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(w * 0.14, 0);
    ctx.lineTo(w * 0.04, dashTopY + 30);
    ctx.moveTo(w * 0.86, 0);
    ctx.lineTo(w * 0.96, dashTopY + 30);
    ctx.stroke();

    ctx.strokeStyle = '#333b46';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.14 + 8, 0);
    ctx.lineTo(w * 0.04 + 8, dashTopY + 30);
    ctx.moveTo(w * 0.86 - 8, 0);
    ctx.lineTo(w * 0.96 - 8, dashTopY + 30);
    ctx.stroke();

    // Lower Cockpit Instrument Glare Shield Polygon
    ctx.fillStyle = '#181c22';
    ctx.strokeStyle = '#39424e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, dashTopY + 32);
    ctx.lineTo(w * 0.22, dashTopY);
    ctx.lineTo(w * 0.37, dashTopY);
    ctx.lineTo(w * 0.41, dashTopY - 22);
    ctx.lineTo(w * 0.59, dashTopY - 22);
    ctx.lineTo(w * 0.63, dashTopY);
    ctx.lineTo(w * 0.78, dashTopY);
    ctx.lineTo(w, dashTopY + 32);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Master Warning Annunciator Lamps along Glare Shield
    const lamps = [
      { label: 'MSTR CAUT', active: sim.playerHp < 55 || sim.isStalling, color: HUD_AMBER },
      { label: 'LOCK', active: sim.isWeaponLocked, color: HUD_GREEN },
      { label: 'SAM / MSL', active: sim.inboundMissileAlert, color: HUD_RED },
      { label: 'AI RDR', active: sim.rwrThreats.some((t) => t.status === 'LOCK'), color: HUD_AMBER },
    ];

    const lampStartX = w * 0.5 - 148;
    lamps.forEach((l, idx) => {
      const lx = lampStartX + idx * 76;
      const ly = dashTopY - 14;
      ctx.fillStyle = l.active ? l.color : '#101418';
      ctx.strokeStyle = '#3b4552';
      ctx.lineWidth = 1.2;
      ctx.fillRect(lx, ly, 68, 17);
      ctx.strokeRect(lx, ly, 68, 17);
      ctx.fillStyle = l.active ? '#060a08' : '#4d5866';
      ctx.font = 'bold 10px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(l.label, lx + 34, ly + 12);
    });
    ctx.textAlign = 'left';

    // Center Up-Front Controller (UFC) & Stores Scratchpad
    const ufcW = Math.min(240, w * 0.22);
    const ufcX = w * 0.5 - ufcW / 2;
    const ufcY = dashTopY + 12;
    const ufcH = h - ufcY - 10;

    ctx.fillStyle = '#0c1210';
    ctx.strokeStyle = '#33483b';
    ctx.lineWidth = 2;
    ctx.fillRect(ufcX, ufcY, ufcW, ufcH);
    ctx.strokeRect(ufcX, ufcY, ufcW, ufcH);

    ctx.font = 'bold 11px "Courier New", monospace';
    ctx.fillStyle = HUD_AMBER;
    ctx.fillText(`F-15E UFC // ${sim.difficulty}`, ufcX + 10, ufcY + 18);

    const spec = sim.selectedWeaponSpec;
    ctx.fillStyle = HUD_GREEN;
    ctx.fillText(`SEL: ${spec.shortName}`, ufcX + 10, ufcY + 36);
    const ammoStr = settings.unlimitedAmmo ? 'Unltd.' : sim.ammo[spec.id].toString();
    ctx.fillText(`QTY: ${ammoStr}  RNG: ${(spec.maxRangeM / TACTICAL_NM_METERS).toFixed(1)}NM`, ufcX + 10, ufcY + 52);

    const obj = sim.getPrimaryObjectivesState();
    ctx.fillStyle = obj.pri1Destroyed ? HUD_GREEN : HUD_AMBER;
    ctx.fillText(`WP1 PRI-1: ${obj.pri1Destroyed ? 'DESTROYED' : 'ACTIVE'}`, ufcX + 10, ufcY + 72);
    ctx.fillStyle = obj.pri2Destroyed ? HUD_GREEN : HUD_AMBER;
    ctx.fillText(`WP2 PRI-2: ${obj.pri2Destroyed ? 'DESTROYED' : 'ACTIVE'}`, ufcX + 10, ufcY + 88);

    // Hull & Countermeasures bar in UFC
    if (ufcH > 112) {
      const chaffStr = settings.unlimitedAmmo ? 'Unltd.' : sim.chaffCount.toString();
      const flareStr = settings.unlimitedAmmo ? 'Unltd.' : sim.flareCount.toString();
      ctx.fillStyle = HUD_CYAN;
      ctx.fillText(`CHAFF [E]: ${chaffStr}  FLR [F]: ${flareStr}`, ufcX + 10, ufcY + 108);
      ctx.fillStyle = sim.playerHp > 45 ? HUD_GREEN : HUD_RED;
      ctx.fillText(`AIRFRAME: ${Math.ceil(sim.playerHp)}%`, ufcX + 10, ufcY + 125);
    }

    // Left MFD: Tactical Radar / Situation Display
    const leftMfdX = Math.max(24, w * 0.5 - ufcW / 2 - mfdSize - 28);
    const mfdY = dashTopY + 12;
    this.drawTacticalRadarMfd(sim, leftMfdX, mfdY, mfdSize);

    // Right MFD: RWR Threat Azimuth Scope
    const rightMfdX = Math.min(w - mfdSize - 24, w * 0.5 + ufcW / 2 + 28);
    this.drawRwrMfd(sim, rightMfdX, mfdY, mfdSize);

    ctx.restore();
  }

  private drawExternalViewHeaderAndMfds(sim: FlightSimulation): void {
    const ctx = this.ctx;
    const mfdSize = 148;
    this.drawTacticalRadarMfd(sim, 18, this.height - mfdSize - 32, mfdSize);
    this.drawRwrMfd(sim, this.width - mfdSize - 18, this.height - mfdSize - 32, mfdSize);

    ctx.save();
    ctx.fillStyle = 'rgba(6, 22, 12, 0.72)';
    ctx.strokeStyle = HUD_CYAN;
    ctx.lineWidth = 1.4;
    ctx.fillRect(18, 16, 235, 26);
    ctx.strokeRect(18, 16, 235, 26);
    ctx.fillStyle = HUD_CYAN;
    ctx.font = 'bold 12px "Courier New", monospace';
    ctx.fillText(
      sim.cameraMode === 'CHASE' ? 'CAM: EXTERNAL CHASE [V]' : 'CAM: TARGET PADLOCK [V]',
      28,
      33
    );
    ctx.restore();
  }

  private drawTacticalRadarMfd(
    sim: FlightSimulation,
    x: number,
    y: number,
    size: number
  ): void {
    const ctx = this.ctx;
    const headerH = 19;
    const cx = x + size / 2;
    const cy = y + headerH + (size - headerH) * 0.52;
    const radarRangeM = 16000; // ~13.3 tactical NM radius
    const radiusPx = Math.min(size * 0.44, (size - headerH) * 0.44);
    const scale = radiusPx / radarRangeM;

    ctx.save();
    // Bezel
    ctx.fillStyle = '#06140a';
    ctx.strokeStyle = '#3a5442';
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, size, size);
    ctx.strokeRect(x, y, size, size);

    // Dedicated MFD Header Strip
    ctx.fillStyle = '#091f10';
    ctx.fillRect(x + 2, y + 2, size - 4, headerH - 2);
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.fillStyle = HUD_GREEN;
    ctx.fillText('TACTICAL RDR 13NM', x + 7, y + 14);

    // Clip scope area strictly below header strip
    ctx.beginPath();
    ctx.rect(x + 3, y + headerH, size - 6, size - headerH - 3);
    ctx.clip();

    // Range rings & 120 deg forward radar cone
    ctx.strokeStyle = 'rgba(51, 255, 102, 0.25)';
    ctx.lineWidth = 1;
    for (const frac of [0.5, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - Math.sin(Math.PI / 3) * radiusPx * 1.05, cy - Math.cos(Math.PI / 3) * radiusPx * 1.05);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(Math.PI / 3) * radiusPx * 1.05, cy - Math.cos(Math.PI / 3) * radiusPx * 1.05);
    ctx.stroke();

    // Animated radar sweep line inside cone
    const sweepAng = Math.sin(this.radarSweepAngle) * (Math.PI / 3);
    ctx.strokeStyle = 'rgba(51, 255, 102, 0.45)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(sweepAng) * radiusPx, cy - Math.cos(sweepAng) * radiusPx);
    ctx.stroke();

    // Player heading rotation helper (nose-up display!)
    const noseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(sim.playerQuat);
    const playerHdg = Math.atan2(noseFwd.x, -noseFwd.z);
    const cosH = Math.cos(-playerHdg);
    const sinH = Math.sin(-playerHdg);

    const toScope = (wx: number, wz: number): [number, number] => {
      const dx = wx - sim.playerPos.x;
      const dz = wz - sim.playerPos.z;
      // Rotate world delta so player nose (-Z rotated by playerHdg) points to -Y on canvas
      const rx = dx * cosH - dz * sinH;
      const rz = dx * sinH + dz * cosH;
      return [cx + rx * scale, cy + rz * scale];
    };

    // Home Runway icon
    const [bx, bz] = toScope(sim.scenario.airbaseX, sim.scenario.airbaseZ);
    ctx.strokeStyle = HUD_CYAN;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx - 4, bz - 4, 8, 8);

    // Active Waypoint dashed steering line
    const wp = sim.waypoints[sim.activeWaypointIndex];
    if (wp) {
      const [wx, wz] = toScope(wp.x, wp.z);
      ctx.strokeStyle = 'rgba(68, 238, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(wx, wz);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Ground Targets & SAMs
    for (const g of sim.groundEntities) {
      if (g.destroyed) continue;
      const [sx, sz] = toScope(g.position.x, g.position.z);
      if (sx < x || sx > x + size || sz < y || sz > y + size) continue;

      if (g.isPrimary) {
        ctx.strokeStyle = HUD_AMBER;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(sx - 4, sz - 4, 8, 8);
      } else if (g.isThreat) {
        ctx.fillStyle = g.threatKind === 'SAM' ? HUD_RED : '#ff8844';
        ctx.fillRect(sx - 2.5, sz - 2.5, 5, 5);
      } else {
        ctx.fillStyle = HUD_GREEN;
        ctx.fillRect(sx - 2, sz - 2, 4, 4);
      }

      if (g.id === sim.designatedTargetId) {
        ctx.strokeStyle = '#ffffff';
        ctx.strokeRect(sx - 6, sz - 6, 12, 12);
      }
    }

    // Enemy Aircraft
    for (const air of sim.enemyAircraft) {
      if (air.destroyed || !air.active) continue;
      const [ax, az] = toScope(air.position.x, air.position.z);
      if (ax < x || ax > x + size || az < y || az > y + size) continue;

      ctx.strokeStyle = air.id === sim.designatedTargetId ? '#ffffff' : HUD_RED;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ax, az - 4);
      ctx.lineTo(ax + 4, az);
      ctx.lineTo(ax, az + 4);
      ctx.lineTo(ax - 4, az);
      ctx.closePath();
      ctx.stroke();
    }

    // Inbound Missiles
    for (const m of sim.projectiles) {
      if (m.isPlayer || m.spoofed || m.guidance === 'ENEMY_AAA') continue;
      const [mx, mz] = toScope(m.position.x, m.position.z);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mx, mz, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ownship Chevron
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx + 4, cy + 4);
    ctx.stroke();

    ctx.restore();
  }

  private drawRwrMfd(sim: FlightSimulation, x: number, y: number, size: number): void {
    const ctx = this.ctx;
    const headerH = 19;
    const cx = x + size / 2;
    const cy = y + headerH + (size - headerH) * 0.5;
    const outerR = Math.min(size * 0.39, (size - headerH) * 0.43);

    ctx.save();
    ctx.fillStyle = '#06140a';
    ctx.strokeStyle = sim.inboundMissileAlert ? HUD_RED : '#3a5442';
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, size, size);
    ctx.strokeRect(x, y, size, size);

    ctx.fillStyle = '#091f10';
    ctx.fillRect(x + 2, y + 2, size - 4, headerH - 2);
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.fillStyle = sim.inboundMissileAlert ? HUD_RED : HUD_GREEN;
    ctx.fillText(sim.inboundMissileAlert ? 'RWR // MSL INBOUND!' : 'RWR THREAT SCOPE', x + 7, y + 14);

    ctx.beginPath();
    ctx.rect(x + 3, y + headerH, size - 6, size - headerH - 3);
    ctx.clip();

    // Concentric RWR rings & crosshairs
    ctx.strokeStyle = 'rgba(51, 255, 102, 0.32)';
    ctx.lineWidth = 1.1;
    for (const f of [0.45, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR * f, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(cx - outerR, cy);
    ctx.lineTo(cx + outerR, cy);
    ctx.moveTo(cx, cy - outerR);
    ctx.lineTo(cx, cy + outerR);
    ctx.stroke();

    // Plot RWR Emitters & Inbound Missiles
    const blink = Math.floor(performance.now() / 150) % 2 === 0;
    ctx.font = 'bold 11px "Courier New", monospace';
    ctx.textAlign = 'center';

    for (const t of sim.rwrThreats) {
      const r = t.distanceNorm * outerR;
      const tx = cx + Math.sin(t.bearingRad) * r;
      const ty = cy - Math.cos(t.bearingRad) * r;

      if (t.status === 'LAUNCH') {
        ctx.strokeStyle = blink ? '#ffffff' : HUD_RED;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(tx, ty - 8);
        ctx.lineTo(tx + 8, ty);
        ctx.lineTo(tx, ty + 8);
        ctx.lineTo(tx - 8, ty);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = HUD_RED;
        ctx.fillText(t.code, tx, ty + 4);
      } else if (t.status === 'LOCK') {
        ctx.strokeStyle = HUD_AMBER;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(tx, ty, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = HUD_AMBER;
        ctx.fillText(t.code, tx, ty + 4);
      } else {
        ctx.fillStyle = HUD_GREEN;
        ctx.fillText(t.code, tx, ty + 4);
      }
    }

    ctx.textAlign = 'left';
    ctx.restore();
  }

  private drawStatusBanner(sim: FlightSimulation): void {
    if (sim.statusBannerTimer <= 0 || !sim.statusBannerText) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 13px "Courier New", monospace';
    const textW = ctx.measureText(sim.statusBannerText).width;
    const boxW = textW + 32;
    const bx = this.width * 0.5 - boxW / 2;
    const by = 14;

    ctx.fillStyle = 'rgba(6, 24, 12, 0.85)';
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.5;
    ctx.fillRect(bx, by, boxW, 26);
    ctx.strokeRect(bx, by, boxW, 26);

    ctx.fillStyle = HUD_GREEN;
    ctx.textAlign = 'center';
    ctx.fillText(sim.statusBannerText, this.width * 0.5, by + 17);
    ctx.restore();
  }

  private drawFooterControlsBar(
    sim: FlightSimulation,
    input: InputManager,
    settings: ControlSettings
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 11px "Courier New", monospace';
    const hasPad = input.hasGamepad();
    const hint = hasPad
      ? `[START/H] PAUSE | [RT/LT] THR & BRK | [LS] FLY | [RS] YAW | [A] FIRE | [B] WPN | [X] LOCK | [LB/RB] CM | [DPAD-UP] GEAR | [Y] CAM`
      : `[H/ESC] HELP & PAUSE | [W/S] THR | [ARROWS] FLY | [SPACE] FIRE | [C] WPN | [T] LOCK | [E/F] CM | [G] GEAR | [V] CAM${
          settings.mouseStickEnabled ? ' | [M] MOUSE ON' : ''
        }`;
    const tw = ctx.measureText(hint).width + 24;
    ctx.fillStyle = 'rgba(4, 16, 8, 0.76)';
    ctx.fillRect(this.width * 0.5 - tw / 2, this.height - 19, tw, 17);
    ctx.fillStyle = 'rgba(51, 255, 102, 0.92)';
    ctx.textAlign = 'center';
    ctx.fillText(hint, this.width * 0.5, this.height - 6);
    ctx.restore();
  }
}
