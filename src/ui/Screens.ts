import { SoundEngine } from '../audio/SoundEngine';
import {
  DIFFICULTY_PROFILES,
  difficultyRank,
  evaluateScenarioElevation,
  SCENARIOS,
  WORLD_HALF_M,
  WORLD_SIZE_M,
} from '../data/scenarios';
import {
  calculateHardpointUsage,
  getDefaultLoadout,
  getPresetLoadout,
  MAX_HARDPOINT_CAPACITY,
  WEAPON_ORDER,
  WEAPON_SPECS,
} from '../data/weapons';
import { TACTICAL_NM_METERS } from '../sim/Simulation';
import {
  ControlSettings,
  DifficultyLevel,
  LoadoutCounts,
  ScenarioConfig,
  SortieStats,
  WeaponId,
} from '../types';

export interface LaunchSortieCallbacks {
  onLaunchSortie: (
    scenario: ScenarioConfig,
    difficulty: DifficultyLevel,
    loadout: LoadoutCounts
  ) => void;
  onResumeFlight: () => void;
  onRestartSortie: () => void;
  onAbortToMenu: () => void;
  onSettingsChanged: () => void;
  onDismissRtb: () => void;
}

export class ScreenManager {
  private readonly menuEl: HTMLElement;
  private readonly debriefEl: HTMLElement;
  private readonly helpEl: HTMLElement;
  private readonly rtbPopupEl: HTMLElement;
  private readonly audio: SoundEngine;
  private readonly settings: ControlSettings;
  private readonly callbacks: LaunchSortieCallbacks;

  public selectedScenarioIndex = 0;
  public selectedDifficulty: DifficultyLevel = 'VETERAN';
  public currentLoadout: LoadoutCounts = getDefaultLoadout();
  private gamepadConnected = false;
  private gamepadLabel: string | null = null;

  constructor(
    menuEl: HTMLElement,
    debriefEl: HTMLElement,
    helpEl: HTMLElement,
    rtbPopupEl: HTMLElement,
    audio: SoundEngine,
    settings: ControlSettings,
    callbacks: LaunchSortieCallbacks
  ) {
    this.menuEl = menuEl;
    this.debriefEl = debriefEl;
    this.helpEl = helpEl;
    this.rtbPopupEl = rtbPopupEl;
    this.audio = audio;
    this.settings = settings;
    this.callbacks = callbacks;

    this.renderPreMissionMenu();
  }

  public get selectedScenario(): ScenarioConfig {
    return SCENARIOS[this.selectedScenarioIndex];
  }

  public showPreMissionMenu(): void {
    this.debriefEl.classList.add('hidden');
    this.helpEl.classList.add('hidden');
    this.menuEl.classList.remove('hidden');
    this.renderPreMissionMenu();
  }

  public hideAllOverlays(): void {
    this.menuEl.classList.add('hidden');
    this.debriefEl.classList.add('hidden');
    this.helpEl.classList.add('hidden');
    this.rtbPopupEl.classList.add('hidden');
  }

  public isMenuVisible(): boolean {
    return !this.menuEl.classList.contains('hidden');
  }

  public isDebriefVisible(): boolean {
    return !this.debriefEl.classList.contains('hidden');
  }

  public updateGamepadStatus(connected: boolean, label: string | null): void {
    if (this.gamepadConnected === connected && this.gamepadLabel === label) {
      return;
    }
    this.gamepadConnected = connected;
    this.gamepadLabel = label;

    const text = this.formatPadBadgeText();
    document.querySelectorAll<HTMLElement>('.js-gamepad-badge').forEach((el) => {
      el.textContent = text;
      el.classList.toggle('online', connected);
    });
  }

  private formatPadBadgeText(): string {
    return this.gamepadConnected
      ? `PAD: ${this.gamepadLabel || 'GAMEPAD'} READY`
      : 'PAD: PRESS ANY PAD BTN';
  }

  public launchCurrentSortie(): void {
    this.audio.playUiClick(true);
    this.hideAllOverlays();
    this.callbacks.onLaunchSortie(this.selectedScenario, this.selectedDifficulty, {
      ...this.currentLoadout,
    });
  }

  public renderPreMissionMenu(): void {
    const scn = this.selectedScenario;
    const diff = DIFFICULTY_PROFILES[this.selectedDifficulty];
    const usedPts = calculateHardpointUsage(this.currentLoadout);
    const reqRank = difficultyRank(this.selectedDifficulty);

    const activeSams = scn.groundUnits.filter(
      (u) =>
        u.type === 'SAM_SITE' &&
        (!u.minDifficulty || difficultyRank(u.minDifficulty) <= reqRank)
    ).length;
    const activeAaas = scn.groundUnits.filter(
      (u) =>
        u.type === 'AAA_SITE' &&
        (!u.minDifficulty || difficultyRank(u.minDifficulty) <= reqRank)
    ).length;
    const activeCap = scn.airWaves.filter(
      (a) => difficultyRank(a.minDifficulty) <= reqRank
    ).length;

    const pri1 = scn.groundUnits.find((u) => u.primaryIndex === 1);
    const pri2 = scn.groundUnits.find((u) => u.primaryIndex === 2);

    this.menuEl.innerHTML = `
      <div class="cmd-shell">
        <header class="cmd-header">
          <div class="cmd-title-group">
            <h1>F-15E DEEP STRIKE // TACTICAL AIR COMMAND</h1>
            <div class="cmd-subtitle">MICROPROSE-ERA 3D STRIKE FIGHTER SIMULATION // TWIN-ENGINE MULTI-ROLE INTERDICTOR</div>
          </div>
          <div class="header-actions">
            <span class="pad-status-badge js-gamepad-badge ${this.gamepadConnected ? 'online' : ''}">${this.formatPadBadgeText()}</span>
            <button id="menu-pitch-btn" class="vga-btn cyan">
              PITCH: ${this.settings.invertPitch ? 'ARCADE (UP=CLIMB)' : 'SIM STICK (DOWN=PULL UP)'}
            </button>
            <button id="menu-fm-btn" class="vga-btn cyan">
              FLIGHT MODEL: ${this.settings.flightModel}
            </button>
            <button id="menu-ammo-btn" class="vga-btn cyan">
              AMMO: ${this.settings.unlimitedAmmo ? 'UNLIMITED' : 'STANDARD'}
            </button>
            <button id="menu-mute-btn" class="vga-btn">
              AUDIO: ${this.settings.muted ? 'MUTED' : 'ON'}
            </button>
          </div>
        </header>

        <div class="cmd-grid">
          <!-- COLUMN 1: SCENARIO & DIFFICULTY -->
          <section class="vga-panel">
            <div class="panel-header">
              <span>1. THEATER SCENARIO</span>
              <span>3 OPERATIONS</span>
            </div>
            <div class="scenario-list">
              ${SCENARIOS.map(
                (s, idx) => `
                <button class="scenario-card ${idx === this.selectedScenarioIndex ? 'active' : ''}" data-scn-idx="${idx}">
                  <div class="scn-top">
                    <span>${s.title}</span>
                    <span class="scn-code">${s.codename}</span>
                  </div>
                  <div class="scn-meta">${s.region} // ${s.timeOfDay}</div>
                  <div class="scn-meta">RADAR FLOOR: ${Math.round(s.radarFloorAgLM * 3.28084)} FT AGL</div>
                </button>
              `
              ).join('')}
            </div>

            <div class="panel-header" style="margin-top:4px;">
              <span>2. PILOT DIFFICULTY</span>
              <span>IADS THREAT</span>
            </div>
            <div class="diff-tabs">
              ${(['ROOKIE', 'VETERAN', 'ACE'] as DifficultyLevel[])
                .map(
                  (d) => `
                <button class="vga-btn ${this.selectedDifficulty === d ? 'active' : ''}" data-diff="${d}">
                  ${d}
                </button>
              `
                )
                .join('')}
            </div>
            <div class="diff-desc-box">
              <div class="diff-subtitle">${diff.subtitle}</div>
              <div>${diff.description}</div>
              <div style="margin-top:6px; color:#44eeff;">
                INTEL ESTIMATE: ${activeCap} INTERCEPTORS | ${activeSams} SAM BATTERIES | ${activeAaas} AAA SITES
              </div>
            </div>
          </section>

          <!-- COLUMN 2: ORDNANCE & HARDPOINT LOADOUT -->
          <section class="vga-panel">
            <div class="panel-header">
              <span>3. WEAPON HARDPOINT ARMORY</span>
              <span>${usedPts} / ${MAX_HARDPOINT_CAPACITY} PTS</span>
            </div>

            <div class="hardpoint-meter">
              <div class="hp-bar-track">
                <div class="hp-bar-fill ${usedPts >= MAX_HARDPOINT_CAPACITY ? 'full' : ''}" style="width:${
      (usedPts / MAX_HARDPOINT_CAPACITY) * 100
    }%"></div>
              </div>
            </div>

            <div class="preset-row">
              <button class="vga-btn" data-preset="BALANCED">BALANCED MULTI-ROLE</button>
              <button class="vga-btn" data-preset="HEAVY_STRIKE">HEAVY STRIKE</button>
              <button class="vga-btn" data-preset="SEAD_CAP">SEAD / AIR SUP</button>
            </div>

            <div class="weapon-list">
              ${WEAPON_ORDER.map((wId) => {
                const spec = WEAPON_SPECS[wId];
                const qty = this.currentLoadout[wId];
                const isInternal = spec.hardpointCost === 0;
                const stepCost = spec.stepQty * spec.hardpointCost;
                const canAdd =
                  !isInternal &&
                  qty + spec.stepQty <= spec.maxQty &&
                  usedPts + stepCost <= MAX_HARDPOINT_CAPACITY;
                const canSub = !isInternal && qty - spec.stepQty >= 0;

                return `
                  <div class="weapon-row">
                    <div class="wpn-main">
                      <div>
                        <span class="wpn-name">${spec.shortName}</span>
                        <span class="wpn-tag">
                          [${spec.category} | ${(spec.maxRangeM / TACTICAL_NM_METERS).toFixed(1)}NM${
                  isInternal ? ' | INTERNAL' : ` | ${spec.hardpointCost}PT/EA`
                }]
                        </span>
                      </div>
                      <div class="wpn-controls">
                        ${
                          isInternal
                            ? `<span class="wpn-qty">${qty} RDS</span>`
                            : `
                          <button class="qty-btn" data-wpn-sub="${wId}" ${canSub ? '' : 'disabled'}>-</button>
                          <span class="wpn-qty">${qty}</span>
                          <button class="qty-btn" data-wpn-add="${wId}" ${canAdd ? '' : 'disabled'}>+</button>
                        `
                        }
                      </div>
                    </div>
                    <div class="wpn-sub">${spec.description}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </section>

          <!-- COLUMN 3: MISSION BRIEFING & TACTICAL MAP -->
          <section class="vga-panel">
            <div class="panel-header">
              <span>4. BRIEFING & TACTICAL MAP</span>
              <span>${scn.codename}</span>
            </div>

            <div class="map-canvas-wrap">
              <canvas id="briefing-map-canvas" width="440" height="368"></canvas>
            </div>

            <div class="map-legend">
              <span class="legend-item"><i class="swatch" style="background:#44eeff"></i>HOME BASE</span>
              <span class="legend-item"><i class="swatch" style="background:#ffcc33"></i>PRIMARY (WP1/WP2)</span>
              <span class="legend-item"><i class="swatch" style="background:#33ff66"></i>SECONDARY</span>
              <span class="legend-item"><i class="swatch" style="background:#ff4433"></i>SAM RING</span>
              <span class="legend-item"><i class="swatch" style="background:#ff8833"></i>MIG CAP</span>
            </div>

            <div class="intel-box">
              <div><strong>BASE:</strong> ${scn.airbaseName} (RWY ${String(scn.runwayHeadingDeg).padStart(3, '0')})</div>
              <div><strong>WP1 PRI-1:</strong> ${pri1?.name || 'N/A'} | <strong>WP2 PRI-2:</strong> ${pri2?.name || 'N/A'}</div>
              <div style="margin-top:4px; color:#9bd1aa;">${scn.briefingSummary}</div>
              <div class="intel-note">TACTICAL TIP: ${scn.tacticalNotes}</div>
            </div>

            <button id="launch-sortie-btn" class="launch-btn">
              >> LAUNCH SORTIE // ENTER F-15E COCKPIT <<
            </button>
          </section>
        </div>
      </div>
    `;

    this.bindPreMissionEvents();
    this.drawBriefingTacticalMap();
  }

  private bindPreMissionEvents(): void {
    this.menuEl.querySelectorAll<HTMLButtonElement>('[data-scn-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedScenarioIndex = Number(btn.dataset.scnIdx);
        this.audio.playUiClick(true);
        this.renderPreMissionMenu();
      });
    });

    this.menuEl.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedDifficulty = btn.dataset.diff as DifficultyLevel;
        this.audio.playUiClick(true);
        this.renderPreMissionMenu();
      });
    });

    this.menuEl.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.preset as 'BALANCED' | 'HEAVY_STRIKE' | 'SEAD_CAP';
        this.currentLoadout = getPresetLoadout(p);
        this.audio.playUiClick(true);
        this.renderPreMissionMenu();
      });
    });

    this.menuEl.querySelectorAll<HTMLButtonElement>('[data-wpn-add]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.wpnAdd as WeaponId;
        const spec = WEAPON_SPECS[id];
        this.currentLoadout[id] += spec.stepQty;
        this.audio.playUiClick(true);
        this.renderPreMissionMenu();
      });
    });

    this.menuEl.querySelectorAll<HTMLButtonElement>('[data-wpn-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.wpnSub as WeaponId;
        const spec = WEAPON_SPECS[id];
        this.currentLoadout[id] = Math.max(0, this.currentLoadout[id] - spec.stepQty);
        this.audio.playUiClick(false);
        this.renderPreMissionMenu();
      });
    });

    this.menuEl.querySelector('#menu-pitch-btn')?.addEventListener('click', () => {
      this.settings.invertPitch = !this.settings.invertPitch;
      this.audio.playUiClick(true);
      this.callbacks.onSettingsChanged();
      this.renderPreMissionMenu();
    });

    this.menuEl.querySelector('#menu-fm-btn')?.addEventListener('click', () => {
      this.settings.flightModel = this.settings.flightModel === 'ARCADE' ? 'SIM' : 'ARCADE';
      this.audio.playUiClick(true);
      this.callbacks.onSettingsChanged();
      this.renderPreMissionMenu();
    });

    this.menuEl.querySelector('#menu-ammo-btn')?.addEventListener('click', () => {
      this.settings.unlimitedAmmo = !this.settings.unlimitedAmmo;
      this.audio.playUiClick(true);
      this.callbacks.onSettingsChanged();
      this.renderPreMissionMenu();
    });

    this.menuEl.querySelector('#menu-mute-btn')?.addEventListener('click', () => {
      this.settings.muted = !this.settings.muted;
      this.audio.setMuted(this.settings.muted);
      if (!this.settings.muted) this.audio.playUiClick(true);
      this.callbacks.onSettingsChanged();
      this.renderPreMissionMenu();
    });

    this.menuEl.querySelector('#launch-sortie-btn')?.addEventListener('click', () => {
      this.audio.playUiClick(true);
      this.hideAllOverlays();
      this.callbacks.onLaunchSortie(this.selectedScenario, this.selectedDifficulty, {
        ...this.currentLoadout,
      });
    });
  }

  private drawBriefingTacticalMap(): void {
    const canvas = this.menuEl.querySelector<HTMLCanvasElement>('#briefing-map-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const scn = this.selectedScenario;
    const reqRank = difficultyRank(this.selectedDifficulty);

    ctx.fillStyle = scn.palette.mapBg;
    ctx.fillRect(0, 0, w, h);

    // 1. Render Terrain Elevation Shading & Coastline Grid
    const cellPx = 8;
    for (let py = 0; py < h; py += cellPx) {
      for (let px = 0; px < w; px += cellPx) {
        const wx = ((px + cellPx * 0.5) / w) * WORLD_SIZE_M - WORLD_HALF_M;
        const wz = ((py + cellPx * 0.5) / h) * WORLD_SIZE_M - WORLD_HALF_M;
        const elev = evaluateScenarioElevation(scn, wx, wz);

        if (scn.palette.hasWater && elev <= scn.palette.waterLevelM + 2) {
          ctx.fillStyle = '#0c2744';
        } else {
          // Quantized retro elevation contour bands
          const norm = Math.max(0, Math.min(1, elev / (scn.id === 'mountain' ? 1050 : 420)));
          const band = Math.floor(norm * 6) / 6;
          const alpha = 0.08 + band * 0.34;
          ctx.fillStyle = `rgba(90, 175, 115, ${alpha.toFixed(2)})`;
        }
        ctx.fillRect(px, py, cellPx, cellPx);
      }
    }

    // Tactical Grid Overlay
    ctx.strokeStyle = 'rgba(51, 255, 102, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo((w * i) / 6, 0);
      ctx.lineTo((w * i) / 6, h);
      ctx.moveTo(0, (h * i) / 6);
      ctx.lineTo(w, (h * i) / 6);
      ctx.stroke();
    }

    const toMap = (wx: number, wz: number): [number, number] => {
      const mx = ((wx + WORLD_HALF_M) / WORLD_SIZE_M) * w;
      const my = ((wz + WORLD_HALF_M) / WORLD_SIZE_M) * h;
      return [mx, my];
    };

    // 2. Known Threat Zones (SAM Rings & MiG CAP)
    for (const tz of scn.threatZones) {
      if (difficultyRank(tz.minDifficulty) > reqRank) continue;
      const [tx, ty] = toMap(tz.x, tz.z);
      const rPx = (tz.radiusM / WORLD_SIZE_M) * w;

      ctx.save();
      if (tz.type === 'SAM') {
        ctx.strokeStyle = 'rgba(255, 68, 51, 0.72)';
        ctx.fillStyle = 'rgba(255, 68, 51, 0.11)';
        ctx.setLineDash([5, 3]);
      } else {
        ctx.strokeStyle = 'rgba(255, 155, 51, 0.65)';
        ctx.fillStyle = 'rgba(255, 155, 51, 0.08)';
        ctx.setLineDash([3, 4]);
      }
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(tx, ty, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 3. Flight Plan Route: HOME -> WP1 (PRI-1) -> WP2 (PRI-2) -> RTB (HOME)
    const pri1 = scn.groundUnits.find((u) => u.primaryIndex === 1);
    const pri2 = scn.groundUnits.find((u) => u.primaryIndex === 2);
    const [hx, hy] = toMap(scn.airbaseX, scn.airbaseZ);

    if (pri1 && pri2) {
      const [p1x, p1y] = toMap(pri1.x, pri1.z);
      const [p2x, p2y] = toMap(pri2.x, pri2.z);

      ctx.save();
      ctx.strokeStyle = '#44eeff';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Secondary & Primary Targets
    ctx.font = 'bold 10px "Courier New", monospace';
    for (const u of scn.groundUnits) {
      if (u.minDifficulty && difficultyRank(u.minDifficulty) > reqRank) continue;
      const [ux, uy] = toMap(u.x, u.z);

      if (u.isPrimary) {
        ctx.strokeStyle = '#ffcc33';
        ctx.fillStyle = '#ffcc33';
        ctx.lineWidth = 2;
        ctx.strokeRect(ux - 6, uy - 6, 12, 12);
        ctx.fillRect(ux - 2, uy - 2, 4, 4);
        ctx.fillText(`WP${u.primaryIndex}: ${u.code}`, ux + 9, uy + 4);
      } else if (u.isOptionalSecondary) {
        ctx.strokeStyle = '#33ff66';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(ux - 4, uy - 4, 8, 8);
      } else if (u.type === 'SAM_SITE') {
        ctx.fillStyle = '#ff4433';
        ctx.beginPath();
        ctx.arc(ux, uy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Home Airfield Marker
    ctx.strokeStyle = '#44eeff';
    ctx.fillStyle = '#44eeff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(hx, hy, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText('HOME BASE', hx + 11, hy + 4);

    // Compass Rose
    ctx.fillStyle = '#33ff66';
    ctx.fillText('N ▲', 10, 16);
  }

  public showDebriefing(stats: SortieStats): void {
    this.menuEl.classList.add('hidden');
    this.helpEl.classList.add('hidden');
    this.debriefEl.classList.remove('hidden');

    const diffMult = DIFFICULTY_PROFILES[stats.difficulty].scoreMultiplier;
    const rawScore =
      stats.primaryDestroyed * 1500 +
      stats.secondaryDestroyed * 450 +
      stats.airKills * 600 +
      stats.samKills * 400 +
      stats.aaaKills * 250 +
      (stats.landedSafely ? 1200 : 0);
    const totalScore = Math.round(rawScore * diffMult);

    let rating = 'SORTIE UNSATISFACTORY';
    if (stats.outcome === 'VICTORY') {
      if (totalScore >= 8500) rating = 'TOP ACE // MEDAL OF HONOR';
      else if (totalScore >= 6000) rating = 'DISTINGUISHED FLYING CROSS';
      else if (totalScore >= 4200) rating = 'SILVER STAR // MISSION COMPLETE';
      else rating = 'AIR MEDAL // QUALIFIED';
    } else if (stats.primaryDestroyed === 2) {
      rating = 'POSTHUMOUS DISTINGUISHED CROSS (OBJECTIVES MET)';
    } else if (stats.outcome === 'ABORTED') {
      rating = 'SORTIE ABORTED // RTB INCOMPLETE';
    } else {
      rating = 'AIRCRAFT LOST IN ACTION (KIA / MIA)';
    }

    const mins = Math.floor(stats.flightTimeSec / 60);
    const secs = Math.floor(stats.flightTimeSec % 60);
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const hitPct =
      stats.shotsFiredNonGun > 0
        ? `${Math.min(100, Math.round((stats.shotsHit / stats.shotsFiredNonGun) * 100))}% (${stats.shotsHit}/${stats.shotsFiredNonGun})`
        : 'N/A';

    const isVictory = stats.outcome === 'VICTORY';

    this.debriefEl.innerHTML = `
      <div class="debrief-shell">
        <div class="debrief-banner ${isVictory ? '' : 'failed'}">
          <h2 style="color:${isVictory ? '#33ff66' : '#ff4433'}">
            ${
              isVictory
                ? 'MISSION ACCOMPLISHED // SORTIE DEBRIEFING'
                : stats.outcome === 'ABORTED'
                ? 'SORTIE ABORTED // COMMAND DEBRIEF'
                : 'GAME OVER // AIRCRAFT LOST IN COMBAT'
            }
          </h2>
          <div style="margin-top:6px; color:#ffcc33; font-size:13px;">
            ${stats.scenarioTitle} // DIFFICULTY: ${stats.difficulty} (${diffMult}x)
          </div>
          <div style="margin-top:4px; color:#44eeff; font-size:12px;">
            STATUS: ${stats.outcomeReason}
          </div>
        </div>

        <div class="rating-box">
          <div>
            <div style="font-size:11px; color:#79b88a;">PILOT EVALUATION & COMMENDATION</div>
            <div class="rating-rank">${rating}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:11px; color:#79b88a;">TACTICAL SCORE</div>
            <div class="rating-rank">${totalScore.toLocaleString()} PTS</div>
          </div>
        </div>

        <div class="debrief-grid">
          <div class="vga-panel">
            <div class="panel-header">
              <span>COMBAT & OBJECTIVE SUMMARY</span>
              <span>TIME ${timeStr}</span>
            </div>
            <table class="stat-table">
              <tr><td>Primary Targets Destroyed</td><td>${stats.primaryDestroyed} / ${stats.primaryTotal}</td></tr>
              <tr><td>Optional Secondary Targets</td><td>${stats.secondaryDestroyed} / ${stats.secondaryTotal}</td></tr>
              <tr><td>Enemy Interceptors Downed</td><td>${stats.airKills}</td></tr>
              <tr><td>SAM Batteries Neutralized</td><td>${stats.samKills}</td></tr>
              <tr><td>AAA Guns Neutralized</td><td>${stats.aaaKills}</td></tr>
              <tr><td>Safe Runway Recovery</td><td>${stats.landedSafely ? 'YES' : 'NO'}</td></tr>
              <tr><td>Airframe Integrity Remaining</td><td>${stats.hullRemainingPct}%</td></tr>
            </table>
          </div>

          <div class="vga-panel">
            <div class="panel-header">
              <span>MUNITIONS EXPENDED</span>
              <span>ACC: ${hitPct}</span>
            </div>
            <table class="stat-table">
              ${WEAPON_ORDER.map(
                (wId) => `
                <tr>
                  <td>${WEAPON_SPECS[wId].fullName}</td>
                  <td>${stats.munitionsFired[wId]}${wId === 'VULCAN' ? ' RDS' : ''}</td>
                </tr>
              `
              ).join('')}
              <tr><td>Countermeasures (Chaff / Flare)</td><td>${stats.chaffUsed} CHF / ${stats.flaresUsed} FLR</td></tr>
            </table>
          </div>
        </div>

        <div style="display:flex; gap:12px; justify-content:center;">
          <button id="debrief-retry-btn" class="launch-btn" style="flex:1; max-width:340px;">
            >> RE-FLY THIS SORTIE <<
          </button>
          <button id="debrief-menu-btn" class="vga-btn cyan" style="padding:13px 22px; font-size:14px;">
            RETURN TO TACTICAL COMMAND
          </button>
        </div>
      </div>
    `;

    this.debriefEl.querySelector('#debrief-retry-btn')?.addEventListener('click', () => {
      this.audio.playUiClick(true);
      this.hideAllOverlays();
      this.callbacks.onRestartSortie();
    });

    this.debriefEl.querySelector('#debrief-menu-btn')?.addEventListener('click', () => {
      this.audio.playUiClick(false);
      this.showPreMissionMenu();
      this.callbacks.onAbortToMenu();
    });
  }

  public showHelpOverlay(): void {
    this.helpEl.classList.remove('hidden');
    this.renderHelpOverlay();
  }

  public hideHelpOverlay(): void {
    this.helpEl.classList.add('hidden');
  }

  public isHelpVisible(): boolean {
    return !this.helpEl.classList.contains('hidden');
  }

  public showRtbPopup(): void {
    this.hideAllOverlays();
    this.rtbPopupEl.classList.remove('hidden');
    this.renderRtbPopup();
  }

  public hideRtbPopup(): void {
    this.rtbPopupEl.classList.add('hidden');
  }

  private renderRtbPopup(): void {
    this.rtbPopupEl.innerHTML = `
      <div class="menu-panel help-panel">
        <div class="panel-header" style="font-size:15px; color:#44eeff;">MISSION ACCOMPLISHED</div>
        <div style="font-size:13px; color:#dce2e8; margin-top:10px;">
          All enemy targets have been eliminated!
          <br/><br/>
          You are cleared to return to base. Follow waypoint <strong>WP0</strong> to land and complete your sortie.
        </div>
        <div class="modal-footer" style="margin-top:20px;">
          <button id="rtb-dismiss-btn" class="vga-btn active" style="padding:9px 18px;">DISMISS</button>
        </div>
      </div>
    `;

    const dismissBtn = this.rtbPopupEl.querySelector('#rtb-dismiss-btn');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        this.audio.playUiClick(false);
        this.hideRtbPopup();
        this.callbacks.onDismissRtb();
      });
    }
  }

  private renderHelpOverlay(): void {
    this.helpEl.innerHTML = `
      <div class="help-card">
        <div class="panel-header" style="font-size:15px;">
          <span>F-15E COCKPIT CONTROL REFERENCE // TACTICAL PAUSE</span>
          <span>PRESS [H] OR [ESC] TO RESUME</span>
        </div>

        <div class="controls-columns">
          <div>
            <div style="color:#44eeff; font-size:12px; font-weight:bold; margin-bottom:6px;">FLIGHT & NAVIGATION (KEY / XBOX)</div>
            <div class="key-row"><span>Throttle Up / Afterburner (>85%)</span><span class="key-badge">RT / W / SHIFT</span></div>
            <div class="key-row"><span>Throttle Down / Idle</span><span class="key-badge">LT / S / CTRL</span></div>
            <div class="key-row"><span>Pitch Nose Up / Down</span><span class="key-badge">LS-Y / ${
              this.settings.invertPitch ? 'UP-DN' : 'DN-UP'
            }</span></div>
            <div class="key-row"><span>Roll Left / Right</span><span class="key-badge">LS-X / L-R ARROWS</span></div>
            <div class="key-row"><span>Rudder Yaw / Runway Steer</span><span class="key-badge">RS-X / A & D</span></div>
            <div class="key-row"><span>Airbrake & Wheel Brakes</span><span class="key-badge">FULL LT / DPAD-DN / B</span></div>
            <div class="key-row"><span>Landing Gear Up / Down</span><span class="key-badge">DPAD-UP / G</span></div>
            <div class="key-row"><span>Cycle Navigation Waypoint / ILS</span><span class="key-badge">VIEW / N</span></div>
          </div>

          <div>
            <div style="color:#44eeff; font-size:12px; font-weight:bold; margin-bottom:6px;">COMBAT, SENSORS & CAMERAS</div>
            <div class="key-row"><span>Fire Selected Weapon / Drop Bomb</span><span class="key-badge">A / SPACE / ENTER</span></div>
            <div class="key-row"><span>Cycle Weapon / Direct Select</span><span class="key-badge">B / C / KEYS 1-7</span></div>
            <div class="key-row"><span>Designate Target Under Nose</span><span class="key-badge">X / T</span></div>
            <div class="key-row"><span>Cycle Next Air / Ground Target</span><span class="key-badge">DPAD-RT / TAB / Y</span></div>
            <div class="key-row"><span>Deploy Chaff (Radar Defeat)</span><span class="key-badge">LB / E</span></div>
            <div class="key-row"><span>Deploy Flare (IR Heat Defeat)</span><span class="key-badge">RB / F</span></div>
            <div class="key-row"><span>Salvo Both Chaff + Flare</span><span class="key-badge">DPAD-LT / Q</span></div>
            <div class="key-row"><span>Camera: Cockpit / Chase / Padlock</span><span class="key-badge">Y / V (OR 8/9/0)</span></div>
          </div>
        </div>

        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px; align-items:center;">
          <span class="pad-status-badge js-gamepad-badge ${this.gamepadConnected ? 'online' : ''}">${this.formatPadBadgeText()}</span>
          <button id="help-pitch-btn" class="vga-btn cyan">
            PITCH AXIS: ${this.settings.invertPitch ? 'ARCADE (UP=CLIMB)' : 'FLIGHT STICK (DOWN=PULL UP)'}
          </button>
          <button id="help-fm-btn" class="vga-btn cyan">
            FLIGHT MODEL: ${this.settings.flightModel}
          </button>
          <button id="help-ammo-btn" class="vga-btn cyan">
            AMMO: ${this.settings.unlimitedAmmo ? 'UNLIMITED' : 'STANDARD'}
          </button>
          <button id="help-mouse-btn" class="vga-btn cyan">
            VIRTUAL MOUSE STICK [M]: ${this.settings.mouseStickEnabled ? 'ENABLED' : 'OFF'}
          </button>
          <button id="help-mute-btn" class="vga-btn">
            AUDIO: ${this.settings.muted ? 'MUTED' : 'ENABLED'}
          </button>
        </div>

        <div class="modal-footer">
          <button id="help-resume-btn" class="vga-btn active" style="padding:9px 18px;">
            >> RESUME FLIGHT <<
          </button>
          <div style="display:flex; gap:8px;">
            <button id="help-restart-btn" class="vga-btn">RESTART SORTIE</button>
            <button id="help-abort-btn" class="vga-btn danger">ABORT TO BRIEFING</button>
          </div>
        </div>
      </div>
    `;

    this.helpEl.querySelector('#help-pitch-btn')?.addEventListener('click', () => {
      this.settings.invertPitch = !this.settings.invertPitch;
      this.audio.playUiClick(true);
      this.callbacks.onSettingsChanged();
      this.renderHelpOverlay();
    });

    this.helpEl.querySelector('#help-fm-btn')?.addEventListener('click', () => {
      this.settings.flightModel = this.settings.flightModel === 'ARCADE' ? 'SIM' : 'ARCADE';
      this.audio.playUiClick(true);
      this.callbacks.onSettingsChanged();
      this.renderHelpOverlay();
    });

    this.helpEl.querySelector('#help-ammo-btn')?.addEventListener('click', () => {
      this.settings.unlimitedAmmo = !this.settings.unlimitedAmmo;
      this.audio.playUiClick(true);
      this.callbacks.onSettingsChanged();
      this.renderHelpOverlay();
    });

    this.helpEl.querySelector('#help-mouse-btn')?.addEventListener('click', () => {
      this.settings.mouseStickEnabled = !this.settings.mouseStickEnabled;
      this.audio.playUiClick(true);
      this.callbacks.onSettingsChanged();
      this.renderHelpOverlay();
    });

    this.helpEl.querySelector('#help-mute-btn')?.addEventListener('click', () => {
      this.settings.muted = !this.settings.muted;
      this.audio.setMuted(this.settings.muted);
      if (!this.settings.muted) this.audio.playUiClick(true);
      this.callbacks.onSettingsChanged();
      this.renderHelpOverlay();
    });

    this.helpEl.querySelector('#help-resume-btn')?.addEventListener('click', () => {
      this.audio.playUiClick(true);
      this.hideHelpOverlay();
      this.callbacks.onResumeFlight();
    });

    this.helpEl.querySelector('#help-restart-btn')?.addEventListener('click', () => {
      this.audio.playUiClick(true);
      this.hideHelpOverlay();
      this.callbacks.onRestartSortie();
    });

    this.helpEl.querySelector('#help-abort-btn')?.addEventListener('click', () => {
      this.audio.playUiClick(false);
      this.hideHelpOverlay();
      this.callbacks.onAbortToMenu();
    });
  }
}
