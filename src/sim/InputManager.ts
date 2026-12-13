import { ControlSettings } from '../types';

export interface FlightControlAxes {
  pitch: number; // +1 = pull nose up, -1 = push nose down
  roll: number;  // +1 = roll right, -1 = roll left
  yaw: number;   // +1 = yaw right, -1 = yaw left
  throttleDelta: number; // -1..+1 continuous rate
  airbrake: boolean;
  fireHeld: boolean;
}

export class InputManager {
  private keysDown = new Set<string>();
  private justPressed = new Set<string>();

  // Virtual mouse joystick normalized coordinates (-1..+1 from screen center)
  public mouseNormX = 0;
  public mouseNormY = 0;
  private mouseFireDown = false;
  private prevGamepadButtons: boolean[] = [];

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

  public pollGamepadTriggers(): void {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads[0];
    if (!pad) return;

    const mapBtn = (idx: number, keyCode: string) => {
      const pressed = Boolean(pad.buttons[idx]?.pressed);
      const was = Boolean(this.prevGamepadButtons[idx]);
      if (pressed && !was) {
        this.justPressed.add(keyCode);
      }
      this.prevGamepadButtons[idx] = pressed;
    };

    mapBtn(1, 'KeyC'); // B / Circle: Cycle weapon
    mapBtn(2, 'KeyT'); // X / Square: Designate target
    mapBtn(3, 'KeyV'); // Y / Triangle: Cycle camera view
    mapBtn(4, 'KeyE'); // LB: Chaff
    mapBtn(5, 'KeyF'); // RB: Flare
    mapBtn(8, 'KeyN'); // Back/Select: Cycle waypoint
    mapBtn(9, 'Escape'); // Start: Pause / Help
    mapBtn(12, 'KeyG'); // D-pad Up: Landing gear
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

    // Gamepad analog sticks
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads[0];
    let padFire = false;
    let padBrake = false;
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
      const lx = dz(pad.axes[0] || 0);
      const ly = dz(pad.axes[1] || 0);
      const rx = dz(pad.axes[2] || 0);
      if (Math.abs(lx) > Math.abs(roll)) roll = lx;
      const gpPitch = settings.invertPitch ? -ly : ly;
      if (Math.abs(gpPitch) > Math.abs(pitch)) pitch = gpPitch;
      if (Math.abs(rx) > Math.abs(yaw)) yaw = rx;

      if (pad.buttons[7]?.value > 0.2) throttleDelta += pad.buttons[7].value;
      if (pad.buttons[6]?.value > 0.2) padBrake = true;
      if (pad.buttons[0]?.pressed) padFire = true;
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
