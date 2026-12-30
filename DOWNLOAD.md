# Strange Racers — Download, Install & Update Guide

Play **Strange Racers** **100% offline** on Android phones/tablets and Windows laptops/PCs!

---

## 📱 Android (Phone / Tablet)

1. Download **`StrangeRacers-v*.apk`** from the Assets list below.
2. Open the downloaded `.apk` file.
3. If Android asks, tap **Settings → Allow from this source** ("Install unknown apps") for your browser or File Manager.
4. Tap **Install** and open **Strange Racers** — no internet needed!

> **Tip:** Touch controls are fully customizable (**Settings → BUTTON LAYOUT → CUSTOMIZE** or **Pause → CUSTOMIZE CONTROLS**). Drag buttons anywhere, adjust **Opacity**, **Size**, **Style** (`GLASS` / `OUTLINE` / `SOLID`), or switch to the left-handed **`SWAP`** preset!

---

## 💻 Windows Laptop / PC

Choose either option from the Assets list below:
- **Installer (Recommended):** `StrangeRacers-Setup-*.exe` — adds a Desktop & Start Menu shortcut.
- **Portable (No Install):** `StrangeRacers-Portable-*.exe` — double-click to play directly from any folder or USB drive.

If Windows SmartScreen shows *"Windows protected your PC"* (normal for indie apps without a paid code-signing certificate):
1. Click **More info**.
2. Click **Run anyway**.

### Keyboard Controls
| Key | Action |
|---|---|
| `W` / `↑` | Accelerate (Gas) |
| `S` / `↓` | Brake / Reverse |
| `A` / `D` or `←` / `→` | Steer Left / Right |
| `Space` / `Shift` | Nitro Boost |
| `H` / `E` | Handbrake Drift |
| `C` | Change Camera |
| `Esc` | Pause / Back |
| `F11` or `Alt+Enter` | Toggle Fullscreen |

---

## 🔄 How to Update (Without Losing Progress!)

- **Important:** Do **NOT** uninstall the old version first!
- Simply download the latest **APK** (Android) or **Setup `.exe`** (Windows) from the newest GitHub Release and **install it directly over the old version**.
- Your **coins, unlocked cars, upgrades, high scores, and custom button layout** stay saved automatically!

---

## 🛠 Troubleshooting

- **Android "App not installed":** Check free storage space (at least 100 MB). Only if an earlier build used a different signing key (e.g., switching from a debug APK to a signed release APK), uninstall the old APK once and install the new one.
- **Low FPS on older phones:** Open **Settings → Graphics Quality** and switch to **`LOW`** or **`POTATO`**. For sharper visuals on modern phones, use **`MED`** (hardware MSAA) or **`HIGH`** (SSAO + FXAA + CAS sharpening).
- **No sound on launch:** Tap any button or check **Settings → ENGINE & SFX** and **Volume**.

---

## 🧑‍💻 Maintainer Notes: How to Publish a New Release

1. Update version numbers before releasing:
   - `package.json` → `"version": "1.1.0"`
   - `android/app/build.gradle` → increment `versionCode` (`1 → 2 → 3`) and update `versionName` (`"1.1.0"`)
2. Commit and push to `main`, then push a release tag:
   ```bash
   git tag v1.1.0
   git push origin v1.1.0
   ```
3. GitHub Actions (`.github/workflows/release.yml`) automatically builds:
   - Android APK (`StrangeRacers-v1.1.0.apk` — signed automatically if keystore secrets are set)
   - Windows Installer (`StrangeRacers-Setup-1.1.0.exe`)
   - Windows Portable (`StrangeRacers-Portable-1.1.0.exe`)
   - `SHA256SUMS-*.txt` checksums
   and publishes everything to **GitHub Releases**.

### One-Time Signed Android Release Keystore Setup (Recommended)
To ensure all future Android updates install cleanly over older releases without uninstalling:
```bash
keytool -genkey -v -keystore strange-racers-release.jks \
  -alias strange_racers -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 strange-racers-release.jks > keystore.b64
```
Save `strange-racers-release.jks` safely (never commit it to Git!), and add these 4 GitHub Repository Secrets (**Settings → Secrets and variables → Actions**):
- `ANDROID_KEYSTORE_BASE64` (contents of `keystore.b64`)
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS` (`strange_racers`)
- `ANDROID_KEY_PASSWORD`
