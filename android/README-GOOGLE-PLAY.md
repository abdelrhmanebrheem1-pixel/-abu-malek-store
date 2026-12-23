# ابن الحكيم بلاست — Google Play Android build

- Application ID: `com.ibnalhakimplast.store`
- Version: `1.0.0`
- Version code: `1`
- minSdk: 24
- targetSdk / compileSdk: 36
- Output: signed Android App Bundle (.aab)

## First-time signing setup

1. In GitHub open Actions.
2. Run **Generate Android upload key** using **Run workflow**.
3. Download the artifact `ibn-hakim-upload-key-setup`.
4. Open `signing-values.txt` and add its four values under Repository Settings → Secrets and variables → Actions → New repository secret:
   - `ANDROID_KEYSTORE_BASE64`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`
5. Keep the downloaded `ibn-hakim-upload.jks` in a safe private backup. Delete the temporary GitHub artifact after saving the values. Never commit the keystore or signing-values file to the repository.

## Build

Run **Build Ibn AlHakim Plast Google Play AAB** from GitHub Actions. Download the artifact named `ibn-hakim-plast-google-play-aab-v1.0.0-code1`. Upload the contained `app-release.aab` to Google Play Console.

For every later Play Store update, increment both values: versionCode must always be higher (2, 3, 4, ...), and versionName can advance (1.0.1, 1.0.2, ...). Do not reuse versionCode 1 after the first upload.

The Android app loads the live store at https://ibn-hakim-iron.landmark1.workers.dev/ in a WebView. The web storefront remains hosted on Cloudflare.
