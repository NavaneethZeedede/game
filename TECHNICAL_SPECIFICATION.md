# Technical Specification: Operation Sunshine (GTA Web)

This document provides a comprehensive technical overview of the architecture, features, and algorithms implemented in **Operation Sunshine**, a GTA-style WebGL game built using Three.js.

---

## 1. System Architecture

The game uses a modular, component-based client-side structure:
- **Core Engine (`main.js`)**: Manages the WebGL renderer, Three.js scene graph, cameras, post-processing composer, day/night cycle, and game loop.
- **Entity System (`entities.js`)**: Defines the physical and visual behavior of the `Player`, `Vehicle`, `Pedestrian`, `Enemy`, and `Particle` classes.
- **Mission Manager (`missions.js`)**: Contains the state machine, dialogue, objectives, and progression criteria for the story missions.
- **Input System (`input.js`)**: Captures mouse/pointer lock, touch, and keyboard events, converting raw hardware inputs into game actions.
- **Audio System (`audio.js`)**: Utilizes Web Audio synthesizers (synthesized engine noise and laser/impact sounds) to run audio without external assets.
- **UI Overlay (`ui.js` / HTML / CSS)**: Manages screens (menus, dialogue boxes, mission status, HUD) using standard DOM elements layered above the Canvas.

---

## 2. Features Implemented

### 1. Player Character Controller & Orientation Reset
- **Yaw-locked Camera**: Implements third-person camera rotation tracking mouse movements via Pointer Lock API.
- **Rotation Correction**: Prevents "slanting" exit bugs by locking player pitch (X) and roll (Z) rotations to `0` and resetting player orientation to `(0, yaw, 0)` upon exiting vehicles.

### 2. Vehicle Steering & Physics
- **Steering Steering Calibration**: Configures Left (A) to turn left (counter-clockwise positive Y rotation) and Right (D) to turn right (clockwise negative Y rotation) under forward motion, reversing appropriately in reverse.
- **Suspension Roll/Pitch**: Dynamically tilts the vehicle body mesh sideways depending on steer angle and velocity (centrifugal roll) and pitches forward/backward during acceleration/braking (inertial dip).

### 3. Procedural City Generation
- **District Grid Math**: Divides the 3000x3000m world into 20x20 blocks (80m total size: 60m block + 20m road).
- **Regions**: Automatically maps blocks to:
  - **City**: Sidewalks, skyscrapers (rectangular, cylindrical, faceted), streetlamps, and traffic lights.
  - **Village**: Grass lawns, wood huts with thatch roofs, independent houses, mansions, and pools.
  - **Airport**: Concrete runways, control towers, hangars, and parked planes.
  - **Ocean Channel**: Separates City and Village blocks, bridged by a custom 3D truss bridge.

### 4. Interactive Traffic Light System
- **Mesh Spawning**: Spawns structural traffic poles with three distinct lens meshes (Red, Yellow, Green) at intersection corners in the City.
- **Color Cycling State Machine**: Automatically cycles the color state of the lenses based on the elapsed time clock (Green for 4s -> Yellow for 4s -> Red for 4s).

### 5. High-Performance Street Light Pooling
- **Fragment Shader Uniform Limits**: Since adding a point light to every streetlamp exceeds WebGL's maximum fragment uniform vector limit (crashing the GPU program), a **Light Pool** is used.
- **Dynamic Snapping**: Creates a pool of 6 active `PointLight` objects. Every frame at night, the game calculates distances to all streetlamps, sorts them, and snaps the 6 lights to the 6 lamps nearest the player, casting high-intensity lighting on the surrounding street.

### 6. Day/Night Cycle & Sky Color Transitions
- **Asymmetric Day/Night**: Sets the cycle to 7 minutes (300s day, 120s night). Calculates orbital light angles separately for day (`[0, PI]`) and night (`[PI, 2*PI]`).
- **Orbital Meshes**: Rotates a glowing Sun mesh and pale-blue Moon mesh in orbit around the player's position.
- **Sky Coloring**: Interpolates sky background and fog color:
  - Day: Sky blue.
  - Sunset: Deep orange.
  - Dusk: Purple.
  - Night: Midnight black/blue.

### 7. Skyward Objective Beacon Beams & Multi-Markers
- **Array-based Markers**: Replaced the single marker with an array of positions (`objectiveMarkers`), allowing the map to render multiple target points (e.g., both cargo pickup and delivery zones) simultaneously.
- **3D Visual Indicators**: Spawns a spinning ground ring AND a vertical semi-transparent neon cylinder beam (150m height) at each active target point, making goals visible from anywhere in the city.

### 8. Ocean Physics & Drowning Mechanics
- **Grid-to-Coordinate Bounds**: Checks if the player is in an ocean block.
- **Bridge Exclusion Box**: Exempts the bridge zone from drowning, enabling normal driving/walking across the bridge.
- **Drowning State**: If in the ocean, vehicles take structural damage (100%/s) and players drown (40% health damage/s), sinking slowly down to `y = -2.0` accompanied by blue water splash particles.

### 9. Graphics Quality Options & Performance Tuning
- **Bloom Optimization**: Halves the render resolution of the post-processing `UnrealBloomPass` to reduce pixel shader fill-rate workload.
- **Settings Menu**: Implements a main-menu button toggling between **High** (Shadows active, Bloom active) and **Low** (Shadows disabled, Bloom disabled) graphics, saving selections to `localStorage`.

### 10. Side-Job Improvements & Hijack Fixes
- **Relaxed Play**: Disabled side-job timer countdowns so Taxi, Vigilante, and Paramedic jobs can be done at a leisurely pace. Timer remains active only on story missions.
- **AI Waypoint Reset**: Clears AI pathing waypoints and resets steering when the player enters or exits a vehicle, preventing empty hijacked cars from driving themselves.

---

## 3. Algorithms & Mathematical Formulas Used

### 1. PointLight Snapping (Distance Sorting)
To snap point lights to the nearest streetlamps:
1. Map the list of streetlamp positions to calculate squared distance to player:
   $$d^2 = (x_{\text{lamp}} - x_{\text{player}})^2 + (z_{\text{lamp}} - z_{\text{player}})^2$$
2. Sort the array in ascending order of $d^2$.
3. Position the $N$ point lights ($N=6$) at the top sorted coordinates:
   $$\mathbf{P}_i = (x_i, y_i - 0.5, z_i)$$
   with $I = 35.0$, $R = 50.0$, and decay exponent $D = 1.2$.

### 2. Linear Interpolation (Lerp) for Sky Colors
Standard linear interpolation is used to blend sky colors smoothly based on solar elevation (angle $\theta$):
$$\mathbf{C}_{\text{sky}} = (1 - t)\mathbf{C}_{\text{dusk}} + t\mathbf{C}_{\text{night}}$$
where $t = \text{clamp}(n_{\sin} \times 5.0, 0.0, 1.0)$ represents the quick color transition near the horizon.

### 3. Three-Whisker Sensor Raycasting
The AI vehicle pathing utilizes three forward-facing rays to detect colliders:
- **Center Ray**: Originates at the bumper center, points straight forward. Length = 18m.
- **Left Whisker**: Originates at left corner, angles 15 degrees left. Length = 12m.
- **Right Whisker**: Originates at right corner, angles 15 degrees right. Length = 12m.

If a whisker intersects a collision bounding box:
$$\text{Avoidance Steering} = \begin{cases} +1.0 & \text{if Left hits (turn right)} \\ -1.0 & \text{if Right hits (turn left)} \end{cases}$$
If the center sensor hits, the vehicle reverses or turns away from the object's relative local x-coordinate center.

### 4. Axis-Aligned Bounding Box (AABB) Collision
For player, enemy, and vehicle solid body checks:
$$\text{Intersect}(A, B) = (A_{\min}.x \le B_{\max}.x \land A_{\max}.x \ge B_{\min}.x) \land (A_{\min}.y \le B_{\max}.y \land A_{\max}.y \ge B_{\min}.y) \land (A_{\min}.z \le B_{\max}.z \land A_{\max}.z \ge B_{\min}.z)$$
To maintain high frame rates, colliders are culled if their XZ distance squared to the player is greater than 1600m².

### 5. Asymmetrical Day/Night Angle Math
To compute orbital angle $\theta$ over asymmetrical day ($T_{\text{day}} = 300\text{s}$) and night ($T_{\text{night}} = 120\text{s}$):
$$\theta = \begin{cases} \left(\frac{t}{T_{\text{day}}}\right) \pi & \text{if } t \le T_{\text{day}} \\ \pi + \left(\frac{t - T_{\text{day}}}{T_{\text{night}}}\right) \pi & \text{if } t > T_{\text{day}} \end{cases}$$
This ensures standard trigonometric functions ($x = \cos\theta, y = \sin\theta$) accurately position the Sun and Moon.
