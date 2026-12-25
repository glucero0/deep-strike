import * as THREE from 'three';
import { SoundEngine } from './audio/SoundEngine';
import { SCENARIOS } from './data/scenarios';
import { getDefaultLoadout } from './data/weapons';
import { InputManager } from './sim/InputManager';
import { FlightSimulation } from './sim/Simulation';
import { ControlSettings, DifficultyLevel, LoadoutCounts, ScenarioConfig } from './types';
import { HudRenderer } from './ui/HudRenderer';
import { ScreenManager } from './ui/Screens';

import { physicsConfig, fetchPhysicsConfig } from './config';

class DeepStrikeApp {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly hudRenderer: HudRenderer;
  private readonly input = new InputManager();
  private readonly audio = new SoundEngine();
  private readonly screens: ScreenManager;

  private readonly settings: ControlSettings = {
    flightModel: 'ARCADE',
    invertPitch: false,
    mouseStickEnabled: false,
    muted: false,
    unlimitedAmmo: false,
  };

  private sim: FlightSimulation | null = null;
  private paused = false;
  private lastScenario: ScenarioConfig = SCENARIOS[0];
  private lastDifficulty: DifficultyLevel = 'VETERAN';
  private lastLoadout: LoadoutCounts = getDefaultLoadout();
  private lastFrameTime = performance.now();

  // Idle background preview scene when in pre-mission menu
  private previewSim: FlightSimulation | null = null;
  private previewAngle = 0;

  constructor() {
    const viewportEl = document.getElementById('viewport-container');
    const hudCanvas = document.getElementById('hud-canvas') as HTMLCanvasElement | null;
    const menuEl = document.getElementById('menu-screen');
    const debriefEl = document.getElementById('debrief-screen');
    const helpEl = document.getElementById('help-overlay');
    const rtbPopupEl = document.getElementById('rtb-popup');

    if (!viewportEl || !hudCanvas || !menuEl || !debriefEl || !helpEl || !rtbPopupEl) {
      throw new Error('Missing required DOM containers');
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    viewportEl.appendChild(this.renderer.domElement);

    this.hudRenderer = new HudRenderer(hudCanvas);

    this.screens = new ScreenManager(
      menuEl,
      debriefEl,
      helpEl,
      rtbPopupEl,
      this.audio,
      this.settings,
      {
        onLaunchSortie: (scn, diff, loadout) => this.startSortie(scn, diff, loadout),
        onResumeFlight: () => this.setPaused(false),
        onRestartSortie: () =>
          this.startSortie(this.lastScenario, this.lastDifficulty, this.lastLoadout),
        onAbortToMenu: () => this.abortToMenu(),
        onSettingsChanged: () => {},
        onDismissRtb: () => {
          this.setPaused(false);
        }
      }
    );

    // Build an orbiting low-poly 3D preview behind the transparent CRT menu
    this.previewSim = new FlightSimulation(
      SCENARIOS[0],
      'ROOKIE',
      getDefaultLoadout(),
      this.audio
    );
    this.previewSim.playerRig.root.visible = true;

    window.addEventListener('resize', () => this.onResize());
    requestAnimationFrame((now) => this.loop(now));
  }

  private startSortie(
    scenario: ScenarioConfig,
    difficulty: DifficultyLevel,
    loadout: LoadoutCounts
  ): void {
    if (this.sim) {
      this.sim.destroy();
      this.sim = null;
    }

    this.lastScenario = scenario;
    this.lastDifficulty = difficulty;
    this.lastLoadout = { ...loadout };
    this.paused = false;
    this.input.clearTransient();
    this.input.centerMouseStick();

    this.sim = new FlightSimulation(scenario, difficulty, loadout, this.audio);
    this.sim.resize(window.innerWidth, window.innerHeight);
    if (this.input.hasGamepad()) {
      this.sim.setBanner(
        'CLEARED FOR TAKEOFF // HOLD [RT] THROTTLE UP - PULL BACK [LEFT STICK] AT 145 KTS',
        9.0
      );
    }
    this.audio.startFlightLoop();
  }

  private setPaused(pause: boolean, showHelp: boolean = true): void {
    if (!this.sim || this.sim.isFinished) return;
    this.paused = pause;
    this.input.clearTransient();
    if (pause) {
      this.audio.stopFlightLoop();
      if (showHelp) {
        this.screens.showHelpOverlay();
      }
    } else {
      this.screens.hideHelpOverlay();
      this.screens.hideRtbPopup();
      this.audio.startFlightLoop();
    }
  }

  private abortToMenu(): void {
    if (this.sim) {
      this.sim.destroy();
      this.sim = null;
    }
    this.paused = false;
    this.hudRenderer.clear();
    this.screens.showPreMissionMenu();
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.hudRenderer.resize(w, h);
    this.sim?.resize(w, h);
    this.previewSim?.resize(w, h);
  }

  private loop(now: number): void {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    this.input.pollGamepadTriggers();
    this.screens.updateGamepadStatus(this.input.hasGamepad(), this.input.getGamepadLabel());

    const connectedPadLabel = this.input.consumeGamepadNotice();
    if (connectedPadLabel) {
      this.audio.playUiClick(true);
      if (this.sim && !this.sim.isFinished) {
        this.sim.setBanner(
          `${connectedPadLabel} ONLINE // [RT] THROTTLE+  [LT] THROTTLE-/BRAKE  [LS] FLY  [A] FIRE`,
          4.5
        );
      }
    }

    if (this.sim) {
      // Toggle Help / Tactical Pause on H, Escape, or Xbox Start/Menu button (or B while paused)
      if (
        this.input.consumePress('KeyH') ||
        this.input.consumePress('Escape') ||
        this.input.consumePress('GamepadStart') ||
        (this.paused && this.input.consumePress('GamepadB'))
      ) {
        this.setPaused(!this.paused);
      } else {
        this.input.consumePress('GamepadB');
      }

      // Toggle Mouse Stick Flight on M
      if (!this.paused && this.input.consumePress('KeyM')) {
        this.settings.mouseStickEnabled = !this.settings.mouseStickEnabled;
        this.input.centerMouseStick();
        this.sim.setBanner(
          this.settings.mouseStickEnabled
            ? 'VIRTUAL MOUSE FLIGHT STICK ENABLED'
            : 'VIRTUAL MOUSE FLIGHT STICK OFF (KEYBOARD / GAMEPAD)',
          2.5
        );
      }

      // Toggle Flight Model on L or F4
      if (!this.paused && (this.input.consumePress('KeyL') || this.input.consumePress('F4'))) {
        this.settings.flightModel = this.settings.flightModel === 'ARCADE' ? 'SIM' : 'ARCADE';
        this.audio.playUiClick(true);
        this.sim.setBanner(`FLIGHT MODEL: ${this.settings.flightModel} // ACTIVE`, 2.5);
      }

      if (!this.paused && !this.sim.isFinished) {
        this.sim.update(dt, this.input, this.settings);

        if (this.sim.getPrimaryObjectivesState().allPrimaryDone && !this.sim.rtbPopupTriggered) {
          this.sim.rtbPopupTriggered = true;
          this.setPaused(true, false);
          this.screens.showRtbPopup();
        }
      }

      this.renderer.render(this.sim.scene, this.sim.camera);

      if (!this.sim.isFinished) {
        this.hudRenderer.render(this.sim, this.input, this.settings, this.paused ? 0 : dt);
      } else if (this.sim.finalStats) {
        const stats = this.sim.finalStats;
        this.sim.destroy();
        this.sim = null;
        this.hudRenderer.clear();
        this.screens.showDebriefing(stats);
      }
    } else if (this.previewSim) {
      // Allow launching from Pre-Mission Menu or re-flying from Debrief via Xbox Start/Menu button
      if (this.input.consumePress('GamepadStart')) {
        if (this.screens.isMenuVisible()) {
          this.screens.launchCurrentSortie();
        } else if (this.screens.isDebriefVisible()) {
          this.screens.hideAllOverlays();
          this.startSortie(this.lastScenario, this.lastDifficulty, this.lastLoadout);
        }
      } else if (this.screens.isDebriefVisible() && this.input.consumePress('GamepadB')) {
        this.audio.playUiClick(false);
        this.abortToMenu();
      }
      this.input.clearTransient();

      // Orbit camera gently around the parked F-15E Strike Eagle behind the menu
      this.previewAngle += dt * 0.25;
      const p = this.previewSim.playerPos;
      this.previewSim.camera.position.set(
        p.x + Math.cos(this.previewAngle) * 34,
        p.y + 10,
        p.z + Math.sin(this.previewAngle) * 34
      );
      this.previewSim.camera.lookAt(p.x, p.y + 1.5, p.z);
      this.renderer.render(this.previewSim.scene, this.previewSim.camera);
    }

    requestAnimationFrame((t) => this.loop(t));
  }
}

window.addEventListener('DOMContentLoaded', async () => {
  await fetchPhysicsConfig();
  setInterval(fetchPhysicsConfig, 2000);
  new DeepStrikeApp();
});
