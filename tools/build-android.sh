#!/bin/bash
# Builds dist/Clara.apk with free tools, without Google's SDK:
#   apt install aapt apksigner zipalign dalvik-exchange default-jdk-headless
#   $JARS holds org.robolectric:android-all from Maven Central, which is Android's own code: 14-robolectric-10818077, 16-robolectric-13921718
#   for scanning, also from Maven Central: onnxruntime-android-1.22.0.aar and onnxruntime-android-1.22.0-sources.jar (com.microsoft.onnxruntime)
#   Its Java part is compiled here from its sources, because dalvik-exchange reads older class files only.
# The signing key is not in this repository. KEYSTORE says where it is and KEYPASS_FILE where its password is.
# Without them the app is signed with a throwaway key, and such a build will not install over a real one.
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_TOOL_OPTIONS=
JARS=${JARS:-$HOME/jars}; RES=$JARS/android-all-14-robolectric-10818077.jar; API=$JARS/android-all-16-robolectric-13921718.jar
SRC=android/app/src/main; OUT=dist/android; rm -rf $OUT; mkdir -p $OUT/{gen,classes,test,dex,assets}
[ -f dist/clara.html ] || node tools/build.mjs
cp dist/clara.html $OUT/assets/
if [ -z "${KEYSTORE:-}" ]; then
  KEYSTORE=$OUT/throwaway.p12; KEYPASS_FILE=$OUT/pass; echo throwaway > $KEYPASS_FILE
  keytool -genkeypair -storetype PKCS12 -keystore $KEYSTORE -storepass:file $KEYPASS_FILE -alias clara -keyalg RSA -keysize 2048 -validity 9000 -dname "CN=Test" 2>/dev/null
  echo "note: signed with a throwaway key"
fi
MANIFEST=$SRC/AndroidManifest.xml; EXTRA=; ORT=$JARS/onnxruntime-android-1.22.0
if [ -d scan/android ]; then
  mkdir -p $OUT/ort/{src,classes} $OUT/lib; (cd $OUT/ort/src && unzip -oq "$ORT-sources.jar")
  javac --release 8 -nowarn -Xlint:-options -cp "$API" -d $OUT/ort/classes $(find $OUT/ort/src -name '*.java')
  (cd $OUT && unzip -oq "$ORT.aar" 'jni/arm64-v8a/*' && mv jni/arm64-v8a lib/)
  EXTRA=$(find scan/android/java -name '*.java')
else
  MANIFEST=$OUT/AndroidManifest.xml; sed '/<!-- scan:/,/<!-- \/scan -->/d' $SRC/AndroidManifest.xml > $MANIFEST
fi
N=$(git rev-list --count HEAD) # every build of newer code installs over the older one
grep -q "\"version\": \"0.1.$N\"" package.json || { echo "package.json should say version 0.1.$N, so that Clara shows the right one"; exit 1; }
aapt2 compile --dir $SRC/res -o $OUT/res.zip
aapt2 link -I "$RES" --manifest $MANIFEST --min-sdk-version 31 --target-sdk-version 35 --version-code $N --version-name 0.1.$N -A $OUT/assets --java $OUT/gen -o $OUT/base.apk $OUT/res.zip
javac --release 8 -Xlint:-options -Xlint:deprecation -cp "$API:$OUT/ort/classes" -d $OUT/classes $(find $OUT/gen $SRC/java -name '*.java') $EXTRA
javac --release 8 -Xlint:-options -cp "$OUT/classes:$API" -d $OUT/test android/test/*.java && java -cp "$OUT/test:$OUT/classes:$API" com.james4388.clara.ParserTest
dalvik-exchange --dex --min-sdk-version=26 --output=$OUT/dex/classes.dex $OUT/classes $([ -d $OUT/ort/classes ] && echo $OUT/ort/classes)
cp $OUT/base.apk $OUT/raw.apk; (cd $OUT/dex && zip -q -X ../raw.apk classes.dex)
[ ! -d $OUT/lib ] || (cd $OUT && zip -qr -X raw.apk lib)
zipalign -f -p 4 $OUT/raw.apk $OUT/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass file:"$KEYPASS_FILE" --min-sdk-version 31 --v2-signing-enabled true --out dist/Clara.apk $OUT/aligned.apk
apksigner verify --min-sdk-version 31 --print-certs dist/Clara.apk | grep -E "SHA-256|DN"
ls -la dist/Clara.apk
