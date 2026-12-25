# Deep Strike Flight Combat Simulator

> **Status: Work in Progress (WIP)** — Active development prototype. Features, flight tuning, scenarios, and UI are subject to change.

**Deep Strike** is a retro 3D browser-based flight combat simulator featuring crisp flat-shaded low-poly 3D graphics, a green-phosphor Heads-Up Display (HUD), tactical Multi-Function Displays (MFDs), and procedural Web Audio cockpit sound effects.

### Homage
This project is an independent fan homage to **MicroProse's classic *F-15 Strike Eagle* series** (*F-15 Strike Eagle*, *F-15 Strike Eagle II*, and *F-15 Strike Eagle III*) from the late 1980s and early 1990s VGA flight simulator era. It is not affiliated with, endorsed by, or associated with MicroProse.

---

## Overview

- **3 Theater Scenarios:** *Desert Strike (Operation Sand Viper)*, *Coastal Interdiction (Operation Sea Talon)*, and *Mountain Radar Raid (Operation Iron Gorge)*.
- **3 Difficulty Levels:** *Rookie*, *Veteran*, and *Ace* (featuring overlapping SAM networks, scrambling interceptors, terrain-masking radar line-of-sight, and high-G missile evasion).
- **Pre-Mission Tactical Command:** Customize weapon quantities within a 16-point hardpoint limit and review waypoints and threat rings on an elevation-shaded tactical briefing map.
- **7 Cycleable Weapon Systems:**
  1. `20mm M61A1 Vulcan Cannon` (with lead-computing optical sight)
  2. `AIM-9M Sidewinder` — Short-range IR heat-seeking air-to-air missile
  3. `AIM-120A AMRAAM` — Beyond-visual-range radar-guided air-to-air missile
  4. `AGM-65D Maverick` — Short-range electro-optical air-to-ground missile
  5. `AGM-84E SLAM` — Long-range stand-off strike missile
  6. `Mk-82 500lb Unguided Bomb` — Aimed via a physics-computed **CCIP** (Continuously Computed Impact Point) HUD fall-line and pipper
  7. `GBU-12 Paveway II` — Laser/GPS smart glide bomb dropped inside a HUD release window
- **Full Sortie Loop:** Take off from the home runway, navigate waypoints to destroy both Primary Targets (plus optional Secondary Targets and defenses), evade or defeat enemy threats using Chaff, Flares, and terrain masking, and fly an ILS-guided landing back onto the home runway for sortie debriefing.
- **Aerodynamic & Energy-Management Flight Physics:** Features two distinct flight models (`ARCADE` and `SIM`) that can be toggled on the fly. The underlying 3D flight dynamics tie lift and drag directly to airspeed (dynamic pressure) and true Angle of Attack (AOA).
- **Unlimited Ammo Toggle:** Play with unlimited weapons, chaff, and flares by toggling the option in the tactical command or pause menus.

---

## Flight Physics & Energy Model

The aircraft uses a 3D aerodynamic force and rotational-inertia flight model designed to give the loaded F-15E Strike Eagle realistic weight and energy behavior. You can toggle between two modes in the menu or by pressing `L` / `F4` in flight:

- **SIM Mode:** Authentic, weighty physics. Requires managing energy by trading altitude for speed. Enforces an aerodynamic stall state when airspeed drops below a critical threshold during steep climbs or excessive AOA pulls (wing lift degrades, separated-flow drag spikes, aerodynamic buffet/wing-rock engages, aft-stick elevator authority drops, and the nose pitches down toward the horizon).
- **ARCADE Mode:** Snappy, forgiving controls. Bypasses the strict AOA solver for direct pitch response, eliminates payload-induced sluggishness, and removes aerodynamic stall flow separation at combat speeds so you can focus purely on action.

Under the hood, both modes share a unified physics engine:
- **Airspeed & Angle-of-Attack Lift and Drag:** Wing lift and total drag scale directly with altitude-adjusted dynamic pressure and true Angle of Attack (`AOA`). High-G turns and steep pull-ups generate heavy lift-induced and high-alpha pressure drag that rapidly bleeds airspeed.

---

## How to Run

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+ recommended) and `npm`

### Install & Start Development Server
```bash
npm install
npm run dev
```
Open the local URL printed in the terminal (typically `http://localhost:5173/`) in a modern desktop browser with WebGL and Web Audio support.

### Production Build & Preview
```bash
npm run build
npm run preview
```

---

## Flight & Combat Controls

Press **`H`** or **`Esc`** at any time during flight to pause and view the on-screen Control Reference, invert the pitch axis, toggle the Virtual Mouse Flight Stick, or mute audio.

### Flight & Navigation
| Action | Keys / Input |
| :--- | :--- |
| **Throttle Up / Afterburner (>85%)** | `W` / `Shift` / `+` |
| **Throttle Down / Idle** | `S` / `Ctrl` / `-` |
| **Pitch Nose Up / Nose Down** | `Down Arrow` / `Up Arrow` *(toggleable to Arcade mode in menu or `H`)* |
| **Roll Left / Roll Right** | `Left Arrow` / `Right Arrow` |
| **Rudder Yaw / Runway Steering** | `A` / `D` |
| **Airbrake & Runway Wheel Brakes** | `B` (Hold) |
| **Landing Gear Up / Down** | `G` |
| **Cycle Navigation Waypoint (`WP1` / `WP2` / `RTB`)** | `N` |
| **Toggle Virtual Mouse Flight Stick** | `M` |
| **Toggle Flight Model (ARCADE / SIM)** | `L` / `F4` |

### Weapons, Sensors & Countermeasures
| Action | Keys / Input |
| :--- | :--- |
| **Fire Selected Weapon / Drop Bomb** | `Space` / `Enter` *(or Left-Click when Mouse Stick is active)* |
| **Cycle Weapon** | `C` *(or Right-Click when Mouse Stick is active)* |
| **Direct Select Weapon (1–7)** | `1` Vulcan, `2` AIM-9, `3` AIM-120, `4` AGM-65, `5` AGM-84, `6` Mk-82, `7` GBU-12 |
| **Designate / Lock Target Near Nose** | `X` / `T` |
| **Cycle Next Air / Ground Target** | `Tab` / `Y` |
| **Deploy Chaff (Radar Defeat)** | `E` |
| **Deploy Flare (IR Heat Defeat)** | `F` |
| **Deploy Salvo (Chaff + Flare)** | `Q` |

### Views & System
| Action | Keys / Input |
| :--- | :--- |
| **Cycle Camera View** | `V` |
| **Direct Camera Views** | `8` or `F1` Cockpit HUD / `9` or `F2` External Chase / `0` or `F3` Target Padlock |
| **Control Reference & Tactical Pause** | `H` / `Esc` |

### Xbox Controller Support
Deep Strike features native support for Xbox (XInput) and standard gamepads via the browser Gamepad API. Connect your controller and press any button to activate it.

| Action | Xbox Controller Binding |
| :--- | :--- |
| **Throttle Up / Afterburner** | `RT` (Right Trigger) |
| **Throttle Down / Idle** | `LT` (Left Trigger) |
| **Pitch Nose Up / Down** | `Left Stick Y-Axis` |
| **Roll Left / Right** | `Left Stick X-Axis` |
| **Rudder Yaw / Runway Steering** | `Right Stick X-Axis` |
| **Airbrake & Runway Wheel Brakes** | `Full LT` / `D-pad Down` / `B` (Hold) |
| **Landing Gear Up / Down** | `D-pad Up` |
| **Cycle Navigation Waypoint** | `View` (Back/Select) |
| **Fire Selected Weapon / Drop Bomb** | `A` |
| **Cycle Weapon** | `B` |
| **Designate / Lock Target Near Nose** | `X` |
| **Cycle Next Air / Ground Target** | `D-pad Right` |
| **Deploy Chaff (Radar Defeat)** | `LB` (Left Bumper) |
| **Deploy Flare (IR Heat Defeat)** | `RB` (Right Bumper) |
| **Deploy Salvo (Chaff + Flare)** | `D-pad Left` |
| **Cycle Camera View** | `Y` |
| **Control Reference & Tactical Pause** | `Menu` (Start) |

*Standard USB/Bluetooth gamepads are also supported automatically via the browser Gamepad API.*

---

## Quick Pilot Tips
1. **Takeoff:** Hold `W` to engage full afterburner on the runway. Once airspeed passes **145 KTS**, pull back (`Down Arrow`) to rotate into a shallow initial climb, press `G` to retract landing gear, and allow airspeed to build before pitching into steeper climbs.
2. **Energy & Stall Management:** Watch the **AOA** readout and the dynamic stall band on the left HUD airspeed tape during steep climbs and hard break turns. If `** STALL // PITCH DOWN **` triggers, relax aft stick and lower the nose below the horizon to trade altitude for airspeed before pulling back out.
3. **Terrain Masking:** Flying below the scenario's radar floor (~550–650 ft AGL, indicated by `[MASKED]` on the HUD) or behind mountain ridges breaks enemy SAM radar line-of-sight.
4. **Landing & Mission Completion:** After destroying both Primary Targets (`PRI-1` and `PRI-2`), you will receive a "MISSION ACCOMPLISHED" popup clearing you to return to base. Follow `WP0 RTB` back to base, align with the cyan **ILS approach gates**, drop landing gear (`G`), slow to **150–195 KTS**, touch down smoothly on the runway, and hold `B` + `S` until stopped to trigger the Debriefing screen. (Landing mid-mission before completing objectives rearms and repairs your aircraft.)

---

## Disclaimer ("AS IS")

THIS SOFTWARE IS WORK-IN-PROGRESS EXPERIMENTAL CODE PROVIDED **"AS IS"**, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NONINFRINGEMENT.

**USE AT YOUR OWN RISK.** IN NO EVENT SHALL THE AUTHORS OR CONTRIBUTORS BE LIABLE FOR ANY CLAIM, DAMAGES, DATA LOSS, HARDWARE/SOFTWARE ISSUES, OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT, OR OTHERWISE, ARISING FROM, OUT OF, OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

---

## License

Released under the [MIT License](./LICENSE).

