#!/bin/sh
# Builds public/tv.apk, the Fire Stick app, without Google's SDK. On Debian or Ubuntu:
#   apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java default-jdk-headless
# Usage: LIFE_KEYSTORE=/path/life.jks LIFE_KEYPASS=/path/life.pass sh android/build.sh
# The key must be the same one every time, or the stick refuses the update. It is never kept in this repository.
set -eu
cd "$(dirname "$0")"
: "${LIFE_KEYSTORE:?the signing key}" "${LIFE_KEYPASS:?the file holding its password}"
jar=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
mkdir "$out/classes" "$out/stubs"
javac -nowarn -source 8 -target 8 -bootclasspath "$jar" -d "$out/stubs" $(find stubs -name '*.java')
javac -nowarn -source 8 -target 8 -bootclasspath "$jar" -cp "$out/stubs" -d "$out/classes" $(find src -name '*.java')
dalvik-exchange --dex --min-sdk-version=22 --output="$out/classes.dex" "$out/classes"
aapt package -f -M AndroidManifest.xml -S res -I "$jar" -F "$out/raw.apk"
(cd "$out" && aapt add raw.apk classes.dex >/dev/null)
zipalign -f 4 "$out/raw.apk" "$out/app.apk"
apksigner sign --ks "$LIFE_KEYSTORE" --ks-pass "file:$LIFE_KEYPASS" --min-sdk-version 22 --v4-signing-enabled false --out ../public/tv.apk "$out/app.apk"
apksigner verify --min-sdk-version 22 ../public/tv.apk
