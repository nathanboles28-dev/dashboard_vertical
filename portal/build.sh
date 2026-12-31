#!/bin/bash
# Builds Nova-Portal.apk. Needs: aapt apksigner zipalign dalvik-exchange libandroid-23-java (apt) and a JDK.
set -e; cd "$(dirname "$0")"; A=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf out; mkdir -p out/stub out/cls
javac -nowarn -source 8 -target 8 -bootclasspath $A -d out/stub stub/android/webkit/*.java
javac -nowarn -source 8 -target 8 -bootclasspath $A:out/stub -d out/cls src/ca/nova/portal/*.java
aapt package -f -M AndroidManifest.xml -S res -A assets -I $A -F out/u.apk
dalvik-exchange --dex --min-sdk-version=26 --output=out/classes.dex out/cls
(cd out && aapt add u.apk classes.dex >/dev/null)
zipalign -f 4 out/u.apk out/a.apk
[ -f nova.p12 ] || keytool -genkeypair -keystore nova.p12 -storetype PKCS12 -storepass novaportal -alias nova -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Nova Portal"
apksigner sign --ks nova.p12 --ks-pass pass:novaportal --out Nova-Portal.apk out/a.apk
apksigner verify -v --min-sdk-version 28 Nova-Portal.apk | head -4
