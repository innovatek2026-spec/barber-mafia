#!/usr/bin/env bash
# Run after `npx cap add android` (CI does it on every build): crown/chart icon, cookie flush, version.
# Safe to run more than once.
set -euo pipefail
cd "$(dirname "$0")/.."
ICON="res/icon-admin.png"
RES="android/app/src/main/res"

# 1. Icons (res/icon-admin.png, 512x512: orange crown over a bar chart on navy). The adaptive foreground is
#    the same art shrunk into the 66% safe zone on the navy background, so launchers never crop it.
for pair in mdpi:48:108 hdpi:72:162 xhdpi:96:216 xxhdpi:144:324 xxxhdpi:192:432; do
  IFS=: read -r density size fg <<<"$pair"
  dir="$RES/mipmap-$density"; mkdir -p "$dir"
  convert "$ICON" -resize "${size}x${size}" "$dir/ic_launcher.png"
  convert "$ICON" -resize "${size}x${size}" \( +clone -alpha extract -fill black -colorize 100 -fill white -draw "circle $((size/2)),$((size/2)) $((size/2)),0" \) -alpha off -compose CopyOpacity -composite "$dir/ic_launcher_round.png"
  inner=$((fg * 70 / 100))
  convert "$ICON" -resize "${inner}x${inner}" -background '#121826' -gravity center -extent "${fg}x${fg}" "$dir/ic_launcher_foreground.png"
done
cat > "$RES/values/ic_launcher_background.xml" <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#121826</color>
</resources>
XML

# 2. Keep the sign-in: write the WebView's cookies to disk whenever the app goes to the background
#    (Android otherwise saves them only every ~30 s, so closing the app right after signing in could lose it).
APP_ID=$(node -p "require('./admin.config.json').appId")
MAIN="android/app/src/main/java/${APP_ID//.//}/MainActivity.java"
cat > "$MAIN" <<JAVA
package ${APP_ID};

import android.webkit.CookieManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }
}
JAVA

# 3. App version (admin.config.json › version / versionCode).
GRADLE="android/app/build.gradle"
VERSION_NAME=$(node -p "require('./admin.config.json').version || '1.0'")
VERSION_CODE=$(node -p "require('./admin.config.json').versionCode || 1")
sed -i -E "s/versionCode [0-9]+/versionCode $VERSION_CODE/; s/versionName \"[^\"]*\"/versionName \"$VERSION_NAME\"/" "$GRADLE"
grep -n "versionCode\|versionName" "$GRADLE"
echo "Android project prepared."
