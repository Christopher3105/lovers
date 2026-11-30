/**
 * Add only the Android permissions and notification defaults that Lovers uses.
 * Run after "npx cap add android" has generated the native project.
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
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

// Use a transparent native vector so Android has the same artwork as the webpage.
const mipmapAnyDpi = path.join(androidRoot, "res", "mipmap-anydpi");
const mipmapV26 = path.join(androidRoot, "res", "mipmap-anydpi-v26");
const valuesDirectory = path.join(androidRoot, "res", "values");

await Promise.all([
  mkdir(mipmapAnyDpi, { recursive: true }),
  mkdir(mipmapV26, { recursive: true }),
  mkdir(valuesDirectory, { recursive: true }),
]);

const foregroundVector = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="512"
    android:viewportHeight="512">
    <group android:pivotX="256" android:pivotY="256" android:scaleX="0.88" android:scaleY="0.88">
        <path android:fillColor="#FFF80080" android:strokeColor="#FF000000" android:strokeWidth="8.8" android:strokeLineJoin="round" android:strokeLineCap="round" android:pathData="M223.2,146.6 L220.8,155.8 L217.2,163.4 L208.4,173.4 L198.0,179.4 L187.6,181.8 L198.0,185.0 L204.4,188.2 L214.0,196.6 L219.6,205.8 L223.2,218.2 L226.8,205.8 L232.8,196.2 L237.6,191.4 L244.8,186.6 L258.8,182.2 L247.6,179.0 L236.8,172.2 L229.6,163.8 L226.0,156.6 M272.4,76.6 L262.0,65.8 L248.4,56.2 L232.8,49.4 L215.6,45.8 L116.4,46.2 L104.8,48.6 L92.4,53.0 L79.6,59.8 L71.2,65.8 L57.6,79.4 L48.8,92.2 L42.0,106.6 L36.8,126.6 L36.0,134.2 L36.4,151.8 L38.4,164.2 L42.4,177.0 L52.8,196.2 L58.8,203.8 L69.6,214.2 L65.2,228.2 L60.4,237.0 L51.6,249.0 L42.0,258.6 L41.6,262.2 L42.8,264.6 L44.8,265.8 L54.8,265.0 L68.0,262.2 L80.8,258.2 L100.0,249.4 L119.6,236.2 L152.8,236.2 L152.0,231.0 L152.4,210.6 L154.0,200.6 L158.0,187.0 L164.4,173.0 L169.6,164.6 L178.4,153.4 L188.8,143.0 L197.2,136.2 L208.4,129.0 L223.2,121.8 L236.0,117.4 L258.4,113.0 L288.8,111.8 L283.2,94.2Z" />
        <path android:fillColor="#FF1269FF" android:strokeColor="#FF000000" android:strokeWidth="8.8" android:strokeLineJoin="round" android:strokeLineCap="round" android:pathData="M157.6,242.2 L159.2,249.4 L162.8,259.0 L168.0,268.6 L174.8,277.8 L182.8,285.8 L189.6,291.0 L205.6,299.4 L216.4,302.6 L228.4,304.2 L298.4,304.2 L315.6,315.0 L331.6,322.6 L344.8,327.4 L356.4,330.6 L376.8,333.8 L379.2,333.4 L381.6,331.0 L382.0,327.8 L381.2,325.8 L368.8,313.8 L359.6,301.8 L353.6,290.2 L351.2,281.8 L363.2,272.2 L370.8,264.2 L378.4,253.8 L385.6,239.4 L389.6,226.6 L391.6,211.4 L391.6,198.2 L389.6,183.4 L385.6,170.2 L382.0,162.2 L371.6,146.6 L364.4,139.0 L356.0,132.2 L348.4,127.4 L336.4,121.8 L316.8,117.0 L296.0,116.6 L296.8,128.2 L296.4,148.6 L294.4,161.8 L290.4,175.0 L282.8,190.6 L275.6,201.0 L262.4,215.0 L254.0,221.8 L234.4,233.0 L223.6,237.0 L212.4,239.8 L197.6,241.8Z" />
        <path android:fillColor="#FF000000" android:fillType="evenOdd" android:pathData="M48.4,80.2 L43.2,88.2 L37.6,99.4 L32.0,115.8 L29.6,130.6 L30.0,156.2 L33.2,171.8 L38.8,186.2 L50.0,204.2 L62.4,217.4 L58.8,226.6 L52.8,236.6 L45.2,246.2 L37.2,254.2 L35.6,257.4 L35.6,265.0 L38.8,269.8 L44.0,272.2 L48.8,272.2 L61.2,270.6 L73.2,267.8 L87.2,263.0 L103.2,255.4 L121.6,243.0 L150.8,243.0 L152.4,250.2 L158.0,264.6 L162.0,271.8 L169.6,282.2 L179.6,292.2 L185.6,296.6 L201.2,305.0 L212.8,308.6 L224.8,310.6 L296.4,310.6 L306.4,317.4 L321.6,325.4 L344.8,334.2 L362.8,338.6 L375.6,340.2 L381.6,339.4 L386.4,335.8 L388.4,331.4 L388.4,326.6 L386.8,322.6 L369.2,304.2 L362.4,293.8 L358.8,284.2 L366.0,278.6 L378.4,265.4 L384.8,256.2 L390.4,245.4 L394.4,234.6 L397.2,221.0 L398.0,212.6 L397.6,191.4 L394.4,174.6 L387.6,157.8 L377.6,143.0 L364.0,129.8 L351.6,121.4 L333.6,113.8 L316.4,110.2 L295.6,109.8 L292.0,97.0 L286.8,85.4 L278.8,73.0 L268.8,62.2 L260.0,55.0 L245.2,46.6 L234.8,42.6 L223.2,39.8 L208.4,38.6 L127.2,38.6 L108.0,40.6 L90.0,46.6 L75.2,54.6 L61.6,65.4 M223.2,145.8 L227.2,158.2 L232.8,167.4 L238.0,172.6 L243.2,176.2 L250.0,179.4 L259.6,182.2 L246.8,186.2 L236.4,193.0 L229.6,201.4 L226.0,209.0 L223.2,218.6 L218.4,204.2 L212.8,195.8 L202.8,187.8 L194.4,184.2 L186.8,182.2 L199.6,178.2 L209.2,172.2 L217.2,162.6 L220.0,156.6 M157.2,241.8 L195.2,241.4 L215.2,238.6 L234.0,232.6 L241.6,229.0 L253.2,221.8 L264.0,213.0 L276.0,199.8 L283.6,188.2 L290.0,174.6 L294.0,161.4 L296.0,147.4 L296.0,123.0 L295.2,116.6 L314.0,116.2 L324.4,117.8 L335.6,121.0 L345.6,125.4 L355.6,131.4 L363.2,137.4 L370.4,144.6 L381.2,159.8 L386.4,171.0 L390.0,183.0 L392.0,196.6 L392.0,213.0 L390.0,227.0 L387.2,236.6 L381.2,249.8 L374.8,259.8 L362.0,273.8 L351.6,282.2 L354.8,291.8 L360.4,302.2 L367.2,311.4 L381.6,325.8 L382.4,327.4 L382.0,331.4 L379.2,333.8 L375.6,334.2 L363.6,332.6 L345.6,328.2 L325.6,320.6 L312.4,313.8 L298.0,304.6 L226.4,304.6 L216.0,303.0 L206.4,300.2 L195.2,295.0 L188.8,291.0 L180.8,284.6 L173.2,276.6 L167.2,268.2 L162.8,260.2 L159.2,251.0 M271.2,74.6 L280.0,87.0 L284.4,95.8 L288.4,107.0 L289.2,112.2 L259.2,113.4 L242.8,116.2 L230.0,119.8 L218.0,124.6 L207.2,130.2 L198.0,136.2 L188.0,144.2 L177.2,155.4 L168.8,166.6 L158.4,187.4 L155.6,196.2 L153.2,208.2 L152.4,216.6 L152.8,236.6 L119.2,237.0 L99.6,250.2 L80.0,259.0 L68.4,262.6 L52.8,265.8 L44.4,266.2 L42.0,264.2 L41.2,262.6 L42.0,257.8 L50.0,250.2 L59.6,237.4 L65.2,227.0 L69.2,214.6 L60.4,206.2 L53.2,197.4 L46.4,186.6 L41.6,176.2 L38.0,164.6 L36.0,153.0 L35.6,132.6 L36.4,125.8 L41.2,107.4 L47.6,93.4 L58.4,77.8 L72.0,64.6 L80.0,59.0 L91.2,53.0 L100.4,49.4 L115.6,45.8 L124.4,45.0 L210.4,45.0 L226.0,47.0 L242.4,52.6 L257.2,61.4Z" />
    </group>
</vector>
`;
const iconColors = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="lovers_icon_background">#00000000</color>
</resources>
`;
const legacyLauncherIcon = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@color/lovers_icon_background" />
    <item android:drawable="@drawable/lovers_launcher_foreground" />
</layer-list>
`;
const adaptiveLauncherIcon = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/lovers_icon_background" />
    <foreground android:drawable="@drawable/lovers_launcher_foreground" />
</adaptive-icon>
`;

await Promise.all([
  writeFile(path.join(drawableDirectory, "lovers_launcher_foreground.xml"), foregroundVector, "utf8"),
  writeFile(path.join(valuesDirectory, "lovers_icon_colors.xml"), iconColors, "utf8"),
  writeFile(path.join(mipmapAnyDpi, "ic_launcher.xml"), legacyLauncherIcon, "utf8"),
  writeFile(path.join(mipmapAnyDpi, "ic_launcher_round.xml"), legacyLauncherIcon, "utf8"),
  writeFile(path.join(mipmapV26, "ic_launcher.xml"), adaptiveLauncherIcon, "utf8"),
  writeFile(path.join(mipmapV26, "ic_launcher_round.xml"), adaptiveLauncherIcon, "utf8"),
]);

console.log("Lovers launcher icon generated with transparent background and black outlines.");
console.log("Android permission, keyboard resize and notification defaults configured.");
for (const permission of permissions) console.log(" - " + permission);
console.log(" - launcher icon: transparent vector foreground, no square background");
console.log(" - keyboard: adjustResize");
console.log(" - notification channel: lovers-messages");
console.log(" - notification icon: @drawable/lovers_notification_icon");
