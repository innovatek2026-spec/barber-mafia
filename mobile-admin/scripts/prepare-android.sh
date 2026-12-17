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

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.CookieManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createCoinChannel();
    }

    // "Nueva barbería 💈" channel with the coin sound (res/raw/moneda.ogg), made natively on every start so it
    // exists before any push even if /super was never opened. Android keeps the first settings of a channel id.
    private void createCoinChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationChannel channel = new NotificationChannel("nuevas_barberias_moneda", "Nuevas barberías (sonido de moneda)", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Aviso con sonido de moneda cada vez que una barbería se registra");
            channel.enableVibration(true);
            channel.enableLights(true);
            channel.setLightColor(0xFFFF6A13);
            channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            AudioAttributes audio = new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .build();
            channel.setSound(Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + getPackageName() + "/raw/moneda"), audio);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);
        } catch (Exception ignored) {}
    }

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
# 4. Firebase (native push "Nueva barbería 💈"): the app module applies the google-services plugin only when
#    this file exists.
MANIFEST="android/app/src/main/AndroidManifest.xml"
if [ -f google-services.json ]; then
  cp google-services.json android/app/google-services.json
  echo "google-services.json added: native push ON."
  # Since 1.3 the default (fallback) channel is the coin-sound one, created natively in MainActivity.
  grep -q "default_notification_channel_id" "$MANIFEST" || sed -i 's#</application>#    <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id" android:value="nuevas_barberias_moneda" />\n    </application>#' "$MANIFEST"
  grep -q "nuevas_barberias_moneda" "$MANIFEST" || { echo "Could not add the default notification channel to $MANIFEST" >&2; exit 1; }
else
  rm -f android/app/google-services.json
  echo "No google-services.json: native push OFF."
fi

# 5. "venta" cash-register sound (same file as the barbers' app, mobile/res/raw/venta.ogg) for the
#    "nuevas_barberias" channel, kept even if resource shrinking is ever turned on.
#    Since 1.3 the admin app's own sound is "moneda" (original coin sound, scripts/make-moneda-sound.py) on channel
#    "nuevas_barberias_moneda"; venta.ogg stays for the old channel.
mkdir -p "$RES/raw"
cp res/raw/venta.ogg "$RES/raw/venta.ogg"
cp res/raw/moneda.ogg "$RES/raw/moneda.ogg"
cat > "$RES/raw/keep.xml" <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:tools="http://schemas.android.com/tools" tools:keep="@raw/venta,@raw/moneda" />
XML

# 6. Stable signing key, so every new APK installs as an UPDATE of the previous one (same package, higher
#    versionCode, same key). CI writes signing/bm-admin.p12 + BM_KEYSTORE_PASSWORD (secret ADMIN_SIGNING_JSON or
#    the workflow input signing_url). Without it Gradle uses the runner's throwaway debug key, and a phone with an
#    APK signed by another key refuses the update ("App not installed": uninstall first).
if [ -f signing/bm-admin.p12 ] && [ -n "${BM_KEYSTORE_PASSWORD:-}" ]; then
  cat >> "$GRADLE" <<'GRADLE'

// Barber Mafia Admin: stable key for the debug APK (see scripts/prepare-android.sh, step 6).
android {
    signingConfigs {
        bmStable {
            storeFile file("../../signing/bm-admin.p12")
            storeType "pkcs12"
            storePassword System.getenv("BM_KEYSTORE_PASSWORD")
            keyAlias "bmadmin"
            keyPassword System.getenv("BM_KEYSTORE_PASSWORD")
        }
    }
    buildTypes {
        debug { signingConfig signingConfigs.bmStable }
    }
}
GRADLE
  echo "Signing: stable key (signing/bm-admin.p12)."
else
  echo "Signing: runner's throwaway debug key (an installed APK with another key cannot be updated in place)."
fi
echo "Android project prepared."
