# MessMate Android APK – Windows SDK Setup, Build, Signing & Test Plan

**Package ID:** `in.baramatimesswala.messmate`  
**Framework:** Capacitor (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capacitor/network`, `@capacitor/push-notifications`)

---

## 1. Windows Android SDK Installation Instructions
Current machine status:
- **Java JDK:** Installed (`Temurin OpenJDK 25.0.4.1 LTS`, `keytool` available). *(Do not silently overwrite; Android Studio also bundles a compatible JDK 17/21 if needed by Android Gradle Plugin.)*
- **Android Studio, Android SDK (`ANDROID_HOME`), `adb`, Gradle cache:** **Missing** (`BLOCKED` until installed).

### Exact Windows Setup Steps
1. **Install Android Studio:** Download from <https://developer.android.com/studio> and run the Windows installer (keep **Android SDK**, **Android SDK Platform**, and **Android Virtual Device** checked).
2. **Install SDK Components (`SDK Manager`):**
   - Open Android Studio -> **Settings -> Languages & Frameworks -> Android SDK**.
   - **SDK Platforms:** Install **Android 15 (API 35)** (or latest stable).
   - **SDK Tools:** Install **Android SDK Build-Tools**, **Android SDK Command-line Tools (latest)**, and **Android SDK Platform-Tools** (includes `adb`).
3. **Set Windows Environment Variables (User/System):**
   ```powershell
   [Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LOCALAPPDATA\Android\Sdk", "User")
   # Add platform-tools and cmdline-tools\latest\bin to PATH, then restart terminal
   ```
4. **Verify Installation:**
   ```powershell
   adb version
   echo $env:ANDROID_HOME
   ```

---

## 2. Capacitor Sync & Debug APK Build
```powershell
cd frontend
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```
Expected Debug APK output: `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.

---

## 3. Release Keystore & Signed Release APK (Requires Separate Approval)
1. Generate a private release keystore **outside** the Git repository (never commit `.jks` or passwords):
   ```powershell
   keytool -genkey -v -keystore C:\Users\devid\messmate-release.jks -alias messmate -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Build signed release APK:
   ```powershell
   cd frontend/android
   .\gradlew.bat assembleRelease
   ```
3. Generate SHA-256 checksum for client handover:
   ```powershell
   Get-FileHash frontend/android/app/build/outputs/apk/release/app-release.apk -Algorithm SHA256
   ```

---

## 4. Push Notifications (FCM — Pending Client Android Setup)
1. Register Android app `in.baramatimesswala.messmate` in the client Firebase project.
2. Download `google-services.json` and place it at `frontend/android/app/google-services.json` (gitignored).
3. Run `npx cap sync android` and rebuild the APK.

---

## 5. Android Physical Device / Emulator Test Plan (All `NOT TESTED` Until SDK & APK Ready)
| # | Test Scenario | Expected Behavior | Status |
| :--- | :--- | :--- | :--- |
| **1** | Fresh installation | `app-debug.apk` installs cleanly via `adb install` on Android | **NOT TESTED** |
| **2** | Customer login | 10-digit mobile + password login returns JWT; invalid credentials rejected | **NOT TESTED** |
| **3** | Customer dashboard | Shows active plan, meal count, balance, and today's menu in INR | **NOT TESTED** |
| **4** | QR display & camera scanning | Customer QR renders; camera permission prompt + QR scan works | **NOT TESTED** |
| **5** | Meal skip | Respects IST cutoffs (10:00 AM Lunch / 5:00 PM Dinner) | **NOT TESTED** |
| **6** | Extra meals | Extra meal booking updates request history and billing | **NOT TESTED** |
| **7** | Invoice & payments | Invoice view, UPI proof upload, and status display work | **NOT TESTED** |
| **8** | Offline detection | `@capacitor/network` shows offline toast when airplane mode toggled | **NOT TESTED** |
| **9** | Android back button | Hardware back button navigates SPA history before closing app | **NOT TESTED** |
| **10** | Session persistence | App restart retains valid session until logout or token expiry | **NOT TESTED** |
| **11** | Unauthorized access | Customer token blocked (`403`) from `/admin/*` and `/staff/*` routes | **NOT TESTED** |
| **12** | Push notifications | FCM token registration + notification receipt (`google-services.json` required) | **NOT TESTED** |
