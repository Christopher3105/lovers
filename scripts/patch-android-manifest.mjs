/**
 * Add only the Android permissions and notification defaults that Lovers uses.
 * Run after "npx cap add android" has generated the native project.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const androidRoot = path.resolve(process.cwd(), "android", "app", "src", "main");
const manifestPath = path.join(androidRoot, "AndroidManifest.xml");
const drawableDirectory = path.join(androidRoot, "res", "drawable");
const notificationIconPath = path.join(drawableDirectory, "lovers_notification_icon.xml");

const permissions = [
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.POST_NOTIFICATIONS",
];

let xml = await readFile(manifestPath, "utf8");

// Declare runtime permissions at the root of the manifest.
const missing = permissions.filter(
  (permission) => !xml.includes('android:name="' + permission + '"')
);

if (missing.length > 0) {
  const applicationTagIndex = xml.search(/<application\b/);
  if (applicationTagIndex === -1) {
    throw new Error("AndroidManifest.xml is missing its <application> tag.");
  }

  const declarations = missing
    .map((permission) => '    <uses-permission android:name="' + permission + '" />')
    .join("\n");

  xml =
    xml.slice(0, applicationTagIndex) +
    declarations +
    "\n\n    " +
    xml.slice(applicationTagIndex);
}

// Resize the Android WebView when the on-screen keyboard opens.
const activityMatch = xml.match(/<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*>/s);
if (!activityMatch) {
  throw new Error("Could not find the Capacitor MainActivity declaration.");
}

let activityTag = activityMatch[0];
if (/android:windowSoftInputMode="/.test(activityTag)) {
  activityTag = activityTag.replace(
    /android:windowSoftInputMode="[^"]*"/,
    'android:windowSoftInputMode="adjustResize"'
  );
} else {
  activityTag = activityTag.replace(/>$/, ' android:windowSoftInputMode="adjustResize">');
}
xml = xml.replace(activityMatch[0], activityTag);

// Give Firebase the same channel ID that the app creates in JavaScript.
const applicationOpen = xml.match(/<application\b[^>]*>/s);
if (!applicationOpen) {
  throw new Error("AndroidManifest.xml is missing its <application> opening tag.");
}

const applicationTag = applicationOpen[0];
const metadata = [];

if (!xml.includes('android:name="com.google.firebase.messaging.default_notification_channel_id"')) {
  metadata.push(
    '        <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id" android:value="lovers-messages" />'
  );
}

if (!xml.includes('android:name="com.google.firebase.messaging.default_notification_icon"')) {
  metadata.push(
    '        <meta-data android:name="com.google.firebase.messaging.default_notification_icon" android:resource="@drawable/lovers_notification_icon" />'
  );
}

if (metadata.length > 0) {
  xml = xml.replace(
    applicationTag,
    applicationTag + "\n" + metadata.join("\n")
  );
}

// Point Android launchers to Lovers' own app icon rather than Capacitor's default.
const currentApplication = xml.match(/<application\\b[^>]*>/s)?.[0];
if (!currentApplication) {
  throw new Error("AndroidManifest.xml is missing its <application> opening tag.");
}
let launcherApplication = currentApplication;
launcherApplication = launcherApplication.includes("android:icon=")
  ? launcherApplication.replace(/android:icon="[^"]*"/, 'android:icon="@mipmap/ic_launcher"')
  : launcherApplication.replace(/>$/, ' android:icon="@mipmap/ic_launcher">');
launcherApplication = launcherApplication.includes("android:roundIcon=")
  ? launcherApplication.replace(/android:roundIcon="[^"]*"/, 'android:roundIcon="@mipmap/ic_launcher_round"')
  : launcherApplication.replace(/>$/, ' android:roundIcon="@mipmap/ic_launcher_round">');
xml = xml.replace(currentApplication, launcherApplication);

await writeFile(manifestPath, xml, "utf8");

// Android status-bar notification glyphs should be a simple white vector on transparent.
await mkdir(drawableDirectory, { recursive: true });
const iconXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M4,4h16c1.1,0 2,0.9 2,2v10c0,1.1 -0.9,2 -2,2h-7l-5,4v-4H4c-1.1,0 -2,-0.9 -2,-2V6c0,-1.1 0.9,-2 2,-2z" />
</vector>
`;
await writeFile(notificationIconPath, iconXml, "utf8");

// Generate the Android launcher icons from vector resources during every APK build.
const mipmapAnyDpi = path.join(androidRoot, "res", "mipmap-anydpi");
const mipmapV26 = path.join(androidRoot, "res", "mipmap-anydpi-v26");
const valuesDirectory = path.join(androidRoot, "res", "values");
await Promise.all([
  mkdir(mipmapAnyDpi, { recursive: true }),
  mkdir(mipmapV26, { recursive: true }),
  mkdir(valuesDirectory, { recursive: true }),
]);

const launcherVector = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="512"
    android:viewportHeight="512">
    <path android:fillColor="#FF08060D" android:pathData="M0,0h512v512H0z" />
    <path android:fillColor="#FFFF168F" android:pathData="M110,90h178c56,0 101,45 101,101v59c0,56 -45,101 -101,101h-55l-78,65 21,-65h-66C54,351 9,306 9,250v-59C9,135 54,90 110,90z" />
    <path android:fillColor="#FF1478FF" android:pathData="M232,190h151c56,0 101,45 101,101v54c0,56 -45,101 -101,101h-35l-72,58 19,-58h-63c-56,0 -101,-45 -101,-101v-54c0,-56 45,-101 101,-101z" />
    <path android:fillColor="#FF08060D" android:pathData="M256,210c-24,0 -44,20 -44,44 0,24 20,44 44,44s44,-20 44,-44c0,-24 -20,-44 -44,-44z" />
    <path android:fillColor="#FFFF168F" android:pathData="M256,211c11,27 23,39 50,50 -27,11 -39,23 -50,50 -11,-27 -23,-39 -50,-50 27,-11 39,-23 50,-50z" />
</vector>
`;

const launcherForeground = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="512"
    android:viewportHeight="512">
    <group android:pivotX="256" android:pivotY="256" android:scaleX="0.54" android:scaleY="0.54">
        <path android:fillColor="#FFFF168F" android:pathData="M110,90h178c56,0 101,45 101,101v59c0,56 -45,101 -101,101h-55l-78,65 21,-65h-66C54,351 9,306 9,250v-59C9,135 54,90 110,90z" />
        <path android:fillColor="#FF1478FF" android:pathData="M232,190h151c56,0 101,45 101,101v54c0,56 -45,101 -101,101h-35l-72,58 19,-58h-63c-56,0 -101,-45 -101,-101v-54c0,-56 45,-101 101,-101z" />
        <path android:fillColor="#FF08060D" android:pathData="M256,210c-24,0 -44,20 -44,44 0,24 20,44 44,44s44,-20 44,-44c0,-24 -20,-44 -44,-44z" />
        <path android:fillColor="#FFFF168F" android:pathData="M256,211c11,27 23,39 50,50 -27,11 -39,23 -50,50 -11,-27 -23,-39 -50,-50 27,-11 39,-23 50,-50z" />
    </group>
</vector>
`;

const adaptiveIcon = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/lovers_icon_background" />
    <foreground android:drawable="@drawable/lovers_launcher_foreground" />
</adaptive-icon>
`;

const iconColors = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="lovers_icon_background">#08060D</color>
</resources>
`;

await Promise.all([
  writeFile(path.join(mipmapAnyDpi, "ic_launcher.xml"), launcherVector, "utf8"),
  writeFile(path.join(mipmapAnyDpi, "ic_launcher_round.xml"), launcherVector, "utf8"),
  writeFile(path.join(mipmapV26, "ic_launcher.xml"), adaptiveIcon, "utf8"),
  writeFile(path.join(mipmapV26, "ic_launcher_round.xml"), adaptiveIcon, "utf8"),
  writeFile(path.join(drawableDirectory, "lovers_launcher_foreground.xml"), launcherForeground, "utf8"),
  writeFile(path.join(valuesDirectory, "lovers_icon_colors.xml"), iconColors, "utf8"),
]);

console.log("Lovers launcher icon generated for legacy and adaptive Android launchers.");
console.log("Android permission, keyboard resize and notification defaults configured.");
for (const permission of permissions) {
  console.log(" - " + permission);
}
console.log(" - keyboard: adjustResize");
console.log(" - notification channel: lovers-messages");
console.log(" - notification icon: @drawable/lovers_notification_icon");
