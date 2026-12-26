# Apex Horizon 3D

A premium, mobile-first **3D car racing game** built with **Three.js**, **WebGL**, **Vite**, and **Capacitor (Android)** — playable in mobile Chrome, desktop browsers, and offline as an Android APK.

## Game Modes

1. **Endless Highway — One-Way & Two-Way (2x Score)**
   - 4-lane highway with sedans, hatchbacks, SUVs, box trucks, buses, and road barriers
   - Near-miss combo system (`x2`–`x8`), coin ribbons, progressive difficulty, and drifting with tire smoke
2. **Race vs AI (3-Lap / 5-Lap Circuit)**
   - Real 3D curving coastal-city circuit with sweeping corners, apex rumble curbs, grandstands, and Start/Finish gantry
   - Compete against **5–7 AI opponents** across **Easy, Medium, Hard, and Professional** difficulties
   - Human-like AI personalities (`aggressive`, `balanced`, `beginner`), smooth steering, overtaking, corner braking, mistakes, and stuck auto-recovery
   - **3, 2, 1, GO!** countdown, floating nameplates, slipstream drafting, live SVG minimap, and final leaderboard with rewards
   - Includes a multiplayer-ready transport layer (`src/game/network.js`) with offline `LocalAITransport` and a `WebSocketRaceTransport` adapter for future online servers
3. **Apex Bay Open World (Free Roam)**
   - Explore a coastal mini open world freely with Downtown City avenues, **Central Bay Park** fountain plaza, a diagonal shortcut, **two arched suspension bridges**, and an East Coastal Highway
   - 9 signalized intersections with working **traffic lights**, 14 civilian AI vehicles, strolling pedestrians, **4 Speed Trap Gates**, 18 collectible coins, and an **optional 6-checkpoint Sprint mission**

## Features
- **5 Sculpted Unlockable Sports Cars** (*Veloce GT*, *Apex RS*, *Fury V10*, *Stratos X*, *Zenith E1*) with clearcoat sky reflections, alloy wheels, brake calipers, LED lights, white reverse lights, and nitro flames
- **360° Showroom Garage** with 8 paint swatches and 4 upgradeable stats (Top Speed, Acceleration, Handling, Nitro)
- **Daylight & Sunset** environments with procedural sky domes and PMREM reflections
- **Car Physics & Recovery**: Manual reverse (`R`), drifting with tire smoke, 2-pass wall-safe collision solver, and automatic stuck recovery
- **Procedural Web Audio** engine synth (gear shifts, reverse whine, wind rush, drift screech, collision/scrape SFX, countdown, and victory chimes)
- **Mobile Controls**: Responsive multi-touch buttons with thumb-slide steering, optional tilt steering, haptic feedback, and portrait/landscape layouts
- **Desktop Keyboard Fallback**: `WASD` / Arrow keys (hold Brake/Down to Reverse), `Space` / `Shift` (Nitro), `C` (Camera), `Esc` (Pause)

## Run Locally

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

Serve `dist/` on your local Wi-Fi (port `8080`):

```bash
python3 -m http.server 8080 --bind 0.0.0.0 --directory dist
```

## Build Android APK (Capacitor)

Requires Node.js, JDK 21, and Android SDK (`compileSdk 35`):

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`
