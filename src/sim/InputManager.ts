import { ControlSettings } from '../types';

export interface FlightControlAxes {
  pitch: number; // +1 = pull nose up, -1 = push nose down
  roll: number;  // +1 = roll right, -1 = roll left
  yaw: number;   // +1 = yaw right, -1 = yaw left
  throttleDelta: number; // -1..+1 continuous rate
  airbrake: boolean;
  fireHeld: boolean;
}

interface NormalizedGamepadState {
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  lt: number; // 0..1
  rt: number; // 0..1
  fireA: boolean;
  cycleWeaponB: boolean;
  lockTargetX: boolean;
  cycleCamY: boolean;
  chaffLB: boolean;
  flareRB: boolean;
  backSelect: boolean;
  startMenu: boolean;
  dpadUp: boolean;
  dpadDown: boolean;
  dpadLeft: boolean;
  dpadRight: boolean;
}

export class InputManager {
  private keysDown = new Set<string>();
  private justPressed = new Set<string>();

  // Virtual mouse joystick normalized coordinates (-1..+1 from screen center)
  public mouseNormX = 0;
  public mouseNormY = 0;
  private mouseFireDown = false;

  // Per-gamepad previous logical button states (keyed by pad.index)
  private prevPadButtons = new Map<number, Record<string, boolean>>();
  // Per-gamepad flag for 6-axis DirectInput triggers that rest at -1.0
  private sixAxisMinusOneTriggers = new Set<number>();

  private gamepadConnected = false;
  private activeGamepadLabel: string | null = null;
  private pendingGamepadNotice: string | null = null;
  private knownPadIndices = new Set<number>();

  constructor() {
    window.addEventListener('keydown', (e) => {
      // Prevent page scroll on flight keys when canvas active
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code) &&
        document.activeElement?.tagName !== 'BUTTON' &&
        document.activeElement?.tagName !== 'INPUT'
      ) {
        e.preventDefault();
      }
      if (!this.keysDown.has(e.code)) {
        this.justPressed.add(e.code);
      }
      this.keysDown.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.mouseFireDown = false;
    });

    window.addEventListener('mousemove', (e) => {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const radius = Math.min(cx, cy) * 0.65;
      this.mouseNormX = Math.max(-1, Math.min(1, (e.clientX - cx) / Math.max(100, radius)));
      this.mouseNormY = Math.max(-1, Math.min(1, (e.clientY - cy) / Math.max(100, radius)));
    });

    window.addEventListener('mousedown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'CANVAS' || target.id === 'viewport-container')) {
        if (e.button === 0) {
          this.mouseFireDown = true;
          this.justPressed.add('MouseFire');
        } else if (e.button === 2) {
          this.justPressed.add('KeyC'); // Right-click cycles weapon in mouse mode
        }
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseFireDown = false;
      }
    });

    window.addEventListener('contextmenu', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'CANVAS') {
        e.preventDefault();
      }
    });

    window.addEventListener('gamepadconnected', (e: GamepadEvent) => {
      const pad = e.gamepad;
      if (pad) {
        this.knownPadIndices.add(pad.index);
        const label = this.formatGamepadLabel(pad);
        this.gamepadConnected = true;
        this.activeGamepadLabel = label;
        this.pendingGamepadNotice = label;
      }
    });

    window.addEventListener('gamepaddisconnected', (e: GamepadEvent) => {
      const idx = e.gamepad?.index;
      if (typeof idx === 'number') {
        this.prevPadButtons.delete(idx);
        this.sixAxisMinusOneTriggers.delete(idx);
        this.knownPadIndices.delete(idx);
      }
      this.refreshConnectedGamepads();
    });
  }

  public clearTransient(): void {
    this.justPressed.clear();
  }

  public consumePress(code: string): boolean {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  public isDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  public centerMouseStick(): void {
    this.mouseNormX = 0;
    this.mouseNormY = 0;
  }

  public hasGamepad(): boolean {
    return this.gamepadConnected;
  }

  public getGamepadLabel(): string | null {
    return this.activeGamepadLabel;
  }

  public consumeGamepadNotice(): string | null {
    const notice = this.pendingGamepadNotice;
    this.pendingGamepadNotice = null;
    return notice;
  }

  private isStandardOrXboxPad(pad: Gamepad): boolean {
    return (
      pad.mapping === 'standard' ||
      pad.buttons.length >= 16 ||
      /xbox|xinput|x-box|045e|microsoft/i.test(pad.id)
    );
  }

  private formatGamepadLabel(pad: Gamepad): string {
    if (/xbox|xinput|x-box|045e/i.test(pad.id)) {
      return 'XBOX CONTROLLER';
    }
    if (/dualsense|dualshock|wireless controller|054c/i.test(pad.id)) {
      return 'PLAYSTATION CONTROLLER';
    }
    const clean = pad.id.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    if (!clean) return 'USB/BT GAMEPAD';
    return clean.slice(0, 22).toUpperCase();
  }

  /**
   * Returns all eligible connected gamepads across all browser slots (0..3+).
   * Avoids hardcoding pads[0], which is often null or occupied by an idle virtual HID device on Windows.
   */
  private refreshConnectedGamepads(): Gamepad[] {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      this.gamepadConnected = false;
      this.activeGamepadLabel = null;
      return [];
    }

    const rawPads = navigator.getGamepads();
    const connected: Gamepad[] = [];
    for (let i = 0; i < rawPads.length; i++) {
      const p = rawPads[i];
      if (p && p.connected) {
        connected.push(p);
      }
    }

    if (connected.length === 0) {
      this.gamepadConnected = false;
      this.activeGamepadLabel = null;
      return [];
    }

    // Prefer standard/XInput controllers over unmapped auxiliary HID devices when present
    const standardPads = connected.filter((p) => this.isStandardOrXboxPad(p));
    const eligible = standardPads.length > 0 ? standardPads : connected;

    for (const pad of eligible) {
      if (!this.knownPadIndices.has(pad.index)) {
        this.knownPadIndices.add(pad.index);
        this.pendingGamepadNotice = this.formatGamepadLabel(pad);
      }
    }

    this.gamepadConnected = true;
    if (!this.activeGamepadLabel) {
      this.activeGamepadLabel = this.formatGamepadLabel(eligible[0]);
    }
    return eligible;
  }

  /**
   * Normalizes both W3C 'standard' XInput gamepads and fallback Windows DirectInput / raw HID Xbox layouts.
   */
  private readGamepadState(pad: Gamepad): NormalizedGamepadState {
    const btnVal = (idx: number): number => {
      const b = pad.buttons[idx];
      if (!b) return 0;
      return Math.max(typeof b.value === 'number' ? b.value : 0, b.pressed ? 1 : 0);
    };
    const btnPressed = (idx: number): boolean => {
      const b = pad.buttons[idx];
      if (!b) return false;
      return Boolean(b.pressed) || (typeof b.value === 'number' && b.value > 0.55);
    };

    const isStandardLayout = pad.mapping === 'standard' || pad.buttons.length >= 16;

    let lx = pad.axes[0] ?? 0;
    let ly = pad.axes[1] ?? 0;
    let rx = 0;
    let ry = 0;
    let lt = 0;
    let rt = 0;

    let backSelect = false;
    let startMenu = false;
    let dpadUp = btnPressed(12);
    let dpadDown = btnPressed(13);
    let dpadLeft = btnPressed(14);
    let dpadRight = btnPressed(15);

    if (isStandardLayout) {
      rx = pad.axes[2] ?? 0;
      ry = pad.axes[3] ?? 0;
      lt = btnVal(6);
      rt = btnVal(7);
      backSelect = btnPressed(8);
      startMenu = btnPressed(9);
    } else if (pad.axes.length === 5 && pad.buttons.length <= 12) {
      // Classic Windows 5-axis DirectInput Xbox fallback:
      // axes[2] is combined Z trigger (RT negative -1..0, LT positive 0..+1), axes[3..4] are Right Stick
      const zTrig = pad.axes[2] ?? 0;
      rt = Math.max(btnVal(7), Math.max(0, -zTrig));
      lt = Math.max(btnVal(6), Math.max(0, zTrig));
      rx = pad.axes[3] ?? 0;
      ry = pad.axes[4] ?? 0;
      backSelect = btnPressed(6);
      startMenu = btnPressed(7);
    } else if (pad.axes.length >= 6 && pad.buttons.length <= 15) {
      // 6-axis Bluetooth / Raw HID layout: axes[2..3] Right Stick, axes[4..5] LT & RT
      rx = pad.axes[2] ?? 0;
      ry = pad.axes[3] ?? 0;
      const rawLt = pad.axes[4] ?? 0;
      const rawRt = pad.axes[5] ?? 0;
      if (rawLt < -0.45 || rawRt < -0.45) {
        this.sixAxisMinusOneTriggers.add(pad.index);
      }
      if (this.sixAxisMinusOneTriggers.has(pad.index)) {
        lt = Math.max(0, Math.min(1, (rawLt + 1) * 0.5));
        rt = Math.max(0, Math.min(1, (rawRt + 1) * 0.5));
      } else {
        lt = Math.max(0, Math.min(1, rawLt));
        rt = Math.max(0, Math.min(1, rawRt));
      }
      backSelect = btnPressed(6) || btnPressed(8);
      startMenu = btnPressed(7) || btnPressed(9);
    } else {
      rx = pad.axes[2] ?? 0;
      ry = pad.axes[3] ?? 0;
      lt = btnVal(6);
      rt = btnVal(7);
      backSelect = btnPressed(8);
      startMenu = btnPressed(9);
    }

    // D-pad POV hat axis fallback on DirectInput pads (often axes[9] or axes[6])
    if (!isStandardLayout && pad.axes.length >= 10) {
      const pov = pad.axes[9];
      // Standard HID hat switch encodes Up=-1, Right=-0.43, Down=0.14, Left=0.71, Rest>1.1
      if (typeof pov === 'number' && pov >= -1.05 && pov <= 1.05) {
        if (Math.abs(pov - -1.0) < 0.2) dpadUp = true;
        else if (Math.abs(pov - -0.428) < 0.2) dpadRight = true;
        else if (Math.abs(pov - 0.143) < 0.2) dpadDown = true;
        else if (Math.abs(pov - 0.714) < 0.2) dpadLeft = true;
      }
    }

    return {
      lx,
      ly,
      rx,
      ry,
      lt,
      rt,
      fireA: btnPressed(0),
      cycleWeaponB: btnPressed(1),
      lockTargetX: btnPressed(2),
      cycleCamY: btnPressed(3),
      chaffLB: btnPressed(4),
      flareRB: btnPressed(5),
      backSelect,
      startMenu,
      dpadUp,
      dpadDown,
      dpadLeft,
      dpadRight,
    };
  }

  public pollGamepadTriggers(): void {
    const pads = this.refreshConnectedGamepads();
    if (pads.length === 0) return;

    for (const pad of pads) {
      const st = this.readGamepadState(pad);
      let prev = this.prevPadButtons.get(pad.index);
      if (!prev) {
        prev = {};
        this.prevPadButtons.set(pad.index, prev);
      }

      // Track most-recently-used controller label if multiple gamepads exist
      if (
        st.rt > 0.08 ||
        st.lt > 0.08 ||
        Math.abs(st.lx) > 0.18 ||
        Math.abs(st.ly) > 0.18 ||
        st.fireA ||
        st.startMenu
      ) {
        this.activeGamepadLabel = this.formatGamepadLabel(pad);
      }

      const mapEdge = (id: string, pressed: boolean, keyCodes: string[]) => {
        const was = Boolean(prev![id]);
        if (pressed && !was) {
          for (const code of keyCodes) {
            this.justPressed.add(code);
          }
        }
        prev![id] = pressed;
      };

      mapEdge('fireA', st.fireA, ['GamepadFire']); // A / Cross: Fire missile/bomb/gun
      mapEdge('cycleWeaponB', st.cycleWeaponB, ['KeyC', 'GamepadB']); // B / Circle: Cycle weapon
      mapEdge('lockTargetX', st.lockTargetX, ['KeyT']); // X / Square: Designate target
      mapEdge('cycleCamY', st.cycleCamY, ['KeyV']); // Y / Triangle: Cycle camera view
      mapEdge('chaffLB', st.chaffLB, ['KeyE']); // LB: Deploy Chaff
      mapEdge('flareRB', st.flareRB, ['KeyF']); // RB: Deploy Flare
      mapEdge('backSelect', st.backSelect, ['KeyN']); // View/Back: Cycle waypoint
      mapEdge('startMenu', st.startMenu, ['GamepadStart']); // Menu/Start: Pause / Launch
      mapEdge('dpadUp', st.dpadUp, ['KeyG']); // D-pad Up: Landing gear
      mapEdge('dpadLeft', st.dpadLeft, ['KeyQ']); // D-pad Left: Salvo Chaff + Flare
      mapEdge('dpadRight', st.dpadRight, ['Tab']); // D-pad Right: Cycle next target
    }
  }

  public sampleAxes(settings: ControlSettings): FlightControlAxes {
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    let throttleDelta = 0;

    // Keyboard pitch: Default flight stick (Down Arrow = Pull Nose Up, Up Arrow = Push Nose Down)
    // If invertPitch is toggled ON (arcade style), Up Arrow = Pull Up, Down Arrow = Push Down.
    const pullUpKey = settings.invertPitch ? 'ArrowUp' : 'ArrowDown';
    const pushDownKey = settings.invertPitch ? 'ArrowDown' : 'ArrowUp';

    if (this.isDown(pullUpKey)) pitch += 1;
    if (this.isDown(pushDownKey)) pitch -= 1;

    if (this.isDown('ArrowRight')) roll += 1;
    if (this.isDown('ArrowLeft')) roll -= 1;

    if (this.isDown('KeyD')) yaw += 1;
    if (this.isDown('KeyA')) yaw -= 1;

    // Throttle: W / S or Shift / Control or = / -
    if (
      this.isDown('KeyW') ||
      this.isDown('ShiftLeft') ||
      this.isDown('ShiftRight') ||
      this.isDown('Equal')
    ) {
      throttleDelta += 1;
    }
    if (
      this.isDown('KeyS') ||
      this.isDown('ControlLeft') ||
      this.isDown('ControlRight') ||
      this.isDown('Minus')
    ) {
      throttleDelta -= 1;
    }

    // Optional Virtual Mouse Flight Stick
    if (settings.mouseStickEnabled) {
      const deadzone = 0.08;
      const applyDz = (v: number) =>
        Math.abs(v) < deadzone ? 0 : ((Math.abs(v) - deadzone) / (1 - deadzone)) * Math.sign(v);

      const mx = applyDz(this.mouseNormX);
      const my = applyDz(this.mouseNormY);
      if (Math.abs(roll) < 0.01) roll = mx;
      const mousePitch = settings.invertPitch ? -my : my;
      if (Math.abs(pitch) < 0.01) pitch = mousePitch;
    }

    // Gamepad analog sticks & triggers across all connected eligible controllers
    const pads = this.refreshConnectedGamepads();
    let padFire = false;
    let padBrake = false;

    const stickDz = (v: number, dz = 0.12): number =>
      Math.abs(v) < dz ? 0 : ((Math.abs(v) - dz) / (1 - dz)) * Math.sign(v);
    const trigDz = (v: number, dz = 0.05): number =>
      v <= dz ? 0 : Math.min(1, (v - dz) / (1 - dz));

    for (const pad of pads) {
      const st = this.readGamepadState(pad);

      const lx = stickDz(st.lx);
      const ly = stickDz(st.ly);
      const rx = stickDz(st.rx);
      const rt = trigDz(st.rt);
      const lt = trigDz(st.lt);

      if (Math.abs(lx) > Math.abs(roll)) roll = lx;
      // Default flight stick: pulling stick back (+ly) pitches nose UP (+1)
      const gpPitch = settings.invertPitch ? -ly : ly;
      if (Math.abs(gpPitch) > Math.abs(pitch)) pitch = gpPitch;
      if (Math.abs(rx) > Math.abs(yaw)) yaw = rx;

      // Right Trigger (RT) increases throttle; Left Trigger (LT) reduces throttle
      if (rt > 0) throttleDelta += rt;
      if (lt > 0) throttleDelta -= lt;

      // Full squeeze on Left Trigger (>75%) or holding D-Pad Down deploys airbrake / wheel brakes
      if (lt > 0.75 || st.dpadDown) padBrake = true;
      if (st.fireA) padFire = true;
    }

    const airbrake = this.isDown('KeyB') || padBrake;
    const fireHeld =
      this.isDown('Space') ||
      this.isDown('Enter') ||
      (settings.mouseStickEnabled && this.mouseFireDown) ||
      padFire;

    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      yaw: Math.max(-1, Math.min(1, yaw)),
      throttleDelta: Math.max(-1, Math.min(1, throttleDelta)),
      airbrake,
      fireHeld,
    };
  }
}
