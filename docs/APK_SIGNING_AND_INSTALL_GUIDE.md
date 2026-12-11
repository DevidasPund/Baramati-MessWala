# MessMate Android APK – Build, Signing & Installation Guide

**Package ID:** `in.baramatimesswala.messmate`  
**Framework:** Capacitor (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capacitor/network`, `@capacitor/push-notifications`)

---

## 1. Prerequisites (Required on Build Machine)
1. **Java JDK 17–21+** (`keytool` verified present).
2. **Android Studio / Android SDK (`ANDROID_HOME`)** with Android SDK Platform 35+ and Build-Tools installed.
3. Production frontend build synced into Capacitor:
   ```powershell
   cd frontend
   # Ensure VITE_API_URL=https://api.baramatimesswala.com/api is set in frontend/.env.production
   npm run build
   npx cap sync android
   ```

## 2. Debug APK (Internal Testing)
```powershell
cd frontend/android
.\gradlew.bat assembleDebug
```
Output: `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.

## 3. Release Keystore & Signed Release APK (Never Commit Keystore!)
1. Generate a private release keystore **outside** the Git repository (e.g. `C:\Users\<owner>\messmate-release.jks`):
   ```powershell
   keytool -genkey -v -keystore C:\Users\devid\messmate-release.jks -alias messmate -keyalg RSA -keysize 2048 -validity 10000
   ```
   Back up this `.jks` file and passwords in at least two secure offline locations — future app updates require the exact same signing key.
2. Build signed release APK:
   ```powershell
   cd frontend/android
   .\gradlew.bat assembleRelease
   ```
3. Generate SHA-256 checksum for client handover:
   ```powershell
   Get-FileHash frontend/android/app/build/outputs/apk/release/app-release.apk -Algorithm SHA256
   ```

## 4. Push Notifications (FCM — Pending Client Android Setup)
To enable live push notifications:
1. Register Android app `in.baramatimesswala.messmate` in the client Firebase project.
2. Download `google-services.json` and place it at `frontend/android/app/google-services.json` (gitignored).
3. Run `npx cap sync android` and rebuild the APK.
