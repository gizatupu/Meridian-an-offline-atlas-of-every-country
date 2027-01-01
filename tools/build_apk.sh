#!/usr/bin/env bash
# Builds the Meridian Android APK from the offline web app in ../web
# Requires: JDK 17+, Android SDK build-tools 34 and platform android-34.
set -euo pipefail

VER="${VER:-1.3.0}"          # marketing version
CODE="${CODE:-5}"         # monotonic version code

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_SDK_ROOT:-/workspace/android-sdk}"
BT="$SDK/build-tools/34.0.0"
PLAT="$SDK/platforms/android-34/android.jar"
APP="$ROOT/android"
OUT="$ROOT/build"
WORK="$(mktemp -d)"

echo "==> syncing web app into assets"
rm -rf "$APP/assets"
mkdir -p "$APP/assets"
cp -a "$ROOT/web/." "$APP/assets/"
rm -rf "$APP/assets/download"
# The JSON/GeoJSON under data/ are build inputs; the app reads the bundled .js only.
rm -f "$APP"/assets/data/*.json "$APP"/assets/data/*.geojson

echo "==> compiling resources"
mkdir -p "$WORK/gen" "$WORK/classes" "$WORK/dex"
"$BT/aapt2" compile --dir "$APP/res" -o "$WORK/res.zip"
"$BT/aapt2" link -o "$WORK/base.apk" -I "$PLAT" \
  --manifest "$APP/AndroidManifest.xml" --java "$WORK/gen" -A "$APP/assets" \
  --min-sdk-version 21 --target-sdk-version 34 --version-code "$CODE" --version-name "$VER" \
  "$WORK/res.zip"

echo "==> compiling java"
javac -source 8 -target 8 -nowarn -bootclasspath "$PLAT" -d "$WORK/classes" \
  "$WORK/gen/dev/meridian/atlas/R.java" "$APP"/src/dev/meridian/atlas/*.java

echo "==> dexing"
"$BT/d8" --lib "$PLAT" --min-api 21 --output "$WORK/dex" \
  $(find "$WORK/classes" -name '*.class')

echo "==> packaging + signing"
cp "$WORK/base.apk" "$WORK/unsigned.apk"
(cd "$WORK/dex" && zip -q "$WORK/unsigned.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
mkdir -p "$OUT"
"$BT/apksigner" sign --ks "$APP/meridian.keystore" --ks-pass pass:meridian \
  --key-pass pass:meridian --out "$OUT/Meridian-$VER.apk" "$WORK/aligned.apk"
"$BT/apksigner" verify "$OUT/Meridian-$VER.apk"

rm -rf "$WORK"
echo "==> $OUT/Meridian-$VER.apk"
ls -lh "$OUT/Meridian-$VER.apk"
