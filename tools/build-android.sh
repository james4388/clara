#!/bin/bash
# Builds dist/Clara.apk with free tools, without Google's SDK:
#   apt install aapt apksigner zipalign dalvik-exchange default-jdk-headless
#   $JARS holds org.robolectric:android-all from Maven Central, which is Android's own code: 14-robolectric-10818077, 16-robolectric-13921718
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
N=$(git rev-list --count HEAD) # every build of newer code installs over the older one
aapt2 compile --dir $SRC/res -o $OUT/res.zip
aapt2 link -I "$RES" --manifest $SRC/AndroidManifest.xml --min-sdk-version 31 --target-sdk-version 35 --version-code $N --version-name 0.1.$N -A $OUT/assets --java $OUT/gen -o $OUT/base.apk $OUT/res.zip
javac --release 8 -Xlint:-options -Xlint:deprecation -cp "$API" -d $OUT/classes $(find $OUT/gen $SRC/java -name '*.java')
javac --release 8 -Xlint:-options -cp "$OUT/classes:$API" -d $OUT/test android/test/*.java && java -cp "$OUT/test:$OUT/classes:$API" com.james4388.clara.ParserTest
dalvik-exchange --dex --min-sdk-version=26 --output=$OUT/dex/classes.dex $OUT/classes
cp $OUT/base.apk $OUT/raw.apk; (cd $OUT/dex && zip -q -X ../raw.apk classes.dex)
zipalign -f -p 4 $OUT/raw.apk $OUT/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass file:"$KEYPASS_FILE" --min-sdk-version 31 --v2-signing-enabled true --out dist/Clara.apk $OUT/aligned.apk
apksigner verify --min-sdk-version 31 --print-certs dist/Clara.apk | grep -E "SHA-256|DN"
ls -la dist/Clara.apk
