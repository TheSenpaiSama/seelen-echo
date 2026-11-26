#!/usr/bin/env bash
# Baut ECHOFALL als Android-APK – ohne Gradle, nur mit den Werkzeugen aus den Ubuntu-Paketen:
#   sudo apt-get install android-sdk-platform-23 aapt dalvik-exchange zipalign apksigner
# Ergebnis: android/build/echofall.apk (mit einem lokalen Debug-Schlüssel signiert, zum direkten Installieren).
set -euo pipefail
cd "$(dirname "$0")"
SDK=/usr/lib/android-sdk
PLATFORM="$SDK/platforms/android-23/android.jar"
OUT=build
KEYSTORE="${ECHOFALL_KEYSTORE:-$PWD/echofall-debug.keystore}"

for t in aapt dalvik-exchange zipalign apksigner javac keytool; do command -v "$t" >/dev/null || { echo "Fehlt: $t"; exit 1; }; done
[ -f "$PLATFORM" ] || { echo "Fehlt: $PLATFORM (Paket android-sdk-platform-23)"; exit 1; }

echo "» Web-Build"
(cd .. && npm run build >/dev/null)

echo "» Ressourcen"
rm -rf "$OUT"; mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/assets/www"
cp -r ../dist/. "$OUT/assets/www/"
aapt package -f -m -J "$OUT/gen" -M AndroidManifest.xml -S res -I "$PLATFORM"

echo "» Java kompilieren"
javac -nowarn --release 8 -encoding UTF-8 -classpath "$PLATFORM" -d "$OUT/classes" \
  $(find src -name '*.java') $(find "$OUT/gen" -name '*.java') 2>&1 | grep -v "^warning\|^Note\|^1 warning" || true
[ -f "$OUT/classes/com/seelenecho/echofall/MainActivity.class" ] || { echo "Java-Kompilierung fehlgeschlagen"; exit 1; }

echo "» Dex"
dalvik-exchange --dex --min-sdk-version=24 --output="$OUT/classes.dex" "$OUT/classes"

echo "» APK packen"
aapt package -f -M AndroidManifest.xml -S res -A "$OUT/assets" -I "$PLATFORM" -F "$OUT/unsigned.apk"
(cd "$OUT" && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

echo "» Signieren"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storepass android -keypass android -alias echofall \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Echofall Debug, O=Echofall, C=DE" >/dev/null 2>&1
fi
apksigner sign --ks "$KEYSTORE" --ks-pass pass:android --key-pass pass:android --ks-key-alias echofall \
  --min-sdk-version 24 --out "$OUT/echofall.apk" "$OUT/aligned.apk"
apksigner verify --min-sdk-version 24 "$OUT/echofall.apk"
ls -lh "$OUT/echofall.apk"
