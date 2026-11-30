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
const currentApplication = xml.match(/<application\b[^>]*>/s)?.[0];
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

// Generate a safe, compact Lovers icon for both legacy and adaptive Android launchers.
const mipmapAnyDpi = path.join(androidRoot, "res", "mipmap-anydpi");
const mipmapV26 = path.join(androidRoot, "res", "mipmap-anydpi-v26");

await Promise.all([
  mkdir(mipmapAnyDpi, { recursive: true }),
  mkdir(mipmapV26, { recursive: true }),
]);

// Draw the blue bubble first, then pink, with a white sparkle at their overlap.
const blueBubblePath = "M236,204h123c52,0 93,41 93,93v60c0,52 -41,93 -93,93h-32l44,36 -98,-36h-37c-52,0 -93,-41 -93,-93v-60c0,-52 41,-93 93,-93z";
const pinkBubblePath = "M137,64h149c54,0 96,42 96,96v69c0,54 -42,96 -96,96H184l-82,43 22,-49c-36,-14 -60,-49 -60,-90v-69c0,-54 42,-96 96,-96z";
const sparklePath = "M256,210c11,34 22,45 56,57 -34,12 -45,23 -56,57 -11,-34 -22,-45 -56,-57 34,-12 45,-23 56,-57z";

const pathElements = [
  { color: "#FF1768FF", path: blueBubblePath },
  { color: "#FFFF1F8A", path: pinkBubblePath },
  { color: "#FFFFFFFF", path: sparklePath },
]
  .map(({ color, path: pathData }) =>
    '        <path android:fillColor="' + color + '" android:pathData="' + pathData + '" />'
  )
  .join("\n");

const launcherForeground = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="512"
    android:viewportHeight="512">
    <group
        android:pivotX="256"
        android:pivotY="256"
        android:scaleX="0.78"
        android:scaleY="0.78">
${pathElements}
    </group>
</vector>
`;

const iconBackground = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient
        android:type="linear"
        android:angle="315"
        android:startColor="#FF371D3B"
        android:endColor="#FF1A315D" />
</shape>
`;

const legacyLauncherIcon = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@drawable/lovers_icon_background" />
    <item android:drawable="@drawable/lovers_launcher_foreground" />
</layer-list>
`;

const adaptiveLauncherIcon = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/lovers_icon_background" />
    <foreground android:drawable="@drawable/lovers_launcher_foreground" />
</adaptive-icon>
`;

await Promise.all([
  writeFile(path.join(drawableDirectory, "lovers_icon_background.xml"), iconBackground, "utf8"),
  writeFile(path.join(drawableDirectory, "lovers_launcher_foreground.xml"), launcherForeground, "utf8"),
  writeFile(path.join(mipmapAnyDpi, "ic_launcher.xml"), legacyLauncherIcon, "utf8"),
  writeFile(path.join(mipmapAnyDpi, "ic_launcher_round.xml"), legacyLauncherIcon, "utf8"),
  writeFile(path.join(mipmapV26, "ic_launcher.xml"), adaptiveLauncherIcon, "utf8"),
  writeFile(path.join(mipmapV26, "ic_launcher_round.xml"), adaptiveLauncherIcon, "utf8"),
]);

console.log("Lovers launcher icon generated with a smaller safe-area mark and plum/blue background.");
console.log("Android permission, keyboard resize and notification defaults configured.");
for (const permission of permissions) console.log(" - " + permission);
console.log(" - launcher icon: @mipmap/ic_launcher (adaptive and legacy)");
console.log(" - keyboard: adjustResize");
console.log(" - notification channel: lovers-messages");
console.log(" - notification icon: @drawable/lovers_notification_icon");
