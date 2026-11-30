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

// Generate the selected overlapping-bubbles icon for every Android launcher build.
const mipmapAnyDpi = path.join(androidRoot, "res", "mipmap-anydpi");
const mipmapV26 = path.join(androidRoot, "res", "mipmap-anydpi-v26");
const valuesDirectory = path.join(androidRoot, "res", "values");
await Promise.all([
  mkdir(mipmapAnyDpi, { recursive: true }),
  mkdir(mipmapV26, { recursive: true }),
  mkdir(valuesDirectory, { recursive: true }),
]);

// These paths are traced from the approved pink-and-blue chat-bubble icon.
const pinkBubblePath = "M 752,362 731,342 711,328 709,328 696,320 663,308 659,308 655,306 645,304 631,303 630,302 416,302 407,304 398,304 378,308 353,316 332,326 330,328 328,328 301,347 275,373 256,400 256,402 248,416 242,431 242,434 240,437 240,441 238,444 234,462 234,471 233,472 233,551 234,552 234,559 241,587 254,615 270,639 289,659 305,671 311,678 310,687 308,690 304,704 296,720 284,739 268,759 266,760 264,764 264,771 266,774 270,777 280,777 286,775 291,775 311,770 346,757 357,751 359,751 391,732 414,715 420,709 505,709 506,705 504,699 503,687 502,686 502,676 501,675 501,640 502,639 505,609 507,605 507,600 509,596 509,593 511,590 513,580 519,566 534,539 547,522 566,503 578,493 606,475 631,463 649,457 652,455 661,453 664,451 668,451 688,445 693,445 698,443 703,443 716,440 723,440 724,439 754,438 755,437 791,437 789,435 789,429 785,417 775,395 766,380 Z";
const blueBubblePath = "M 508,710 510,718 512,721 512,724 524,750 539,771 564,795 579,805 609,819 632,825 638,825 645,827 660,827 661,828 825,828 842,842 862,856 888,871 899,875 901,877 942,891 947,891 960,895 979,897 986,892 987,884 985,880 966,858 955,841 955,839 953,837 943,815 940,803 941,800 945,796 957,789 967,781 991,756 1005,735 1014,716 1017,705 1019,702 1023,687 1023,682 1025,675 1025,664 1026,663 1026,593 1025,592 1025,583 1020,560 1009,532 991,504 975,487 951,468 933,458 903,446 876,440 866,440 865,439 792,439 796,460 796,475 797,476 797,536 796,537 796,548 795,549 794,560 786,587 775,610 760,632 743,651 728,664 705,680 685,690 683,690 681,692 663,699 656,700 653,702 649,702 645,704 635,706 630,706 625,708 616,708 615,709 606,709 605,710 Z";
const sparklePath = "M 649,519 648,525 644,535 642,537 640,543 630,557 620,566 611,572 598,578 587,581 603,586 613,591 624,599 631,606 642,622 648,638 649,644 650,644 651,638 657,623 668,606 676,598 686,591 698,585 712,581 701,578 690,572 688,572 672,560 659,543 653,530 651,521 Z";
const backgroundPath = "M 0,0 1254,0 1254,1254 0,1254 Z";
const vectorPaths = [
  { color: "#FFFD0A8E", path: pinkBubblePath },
  { color: "#FF206FFD", path: blueBubblePath },
  { color: "#FFFD0A8E", path: sparklePath },
];

const pathElements = vectorPaths
  .map(({ color, path: pathData }) => `    <path android:fillColor="${color}" android:pathData="${pathData}" />`)
  .join("\\n");

const launcherVector = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="1254"
    android:viewportHeight="1254">
    <path android:fillColor="#FF050206" android:pathData="${backgroundPath}" />
${pathElements}
</vector>
`;

const launcherForeground = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="1254"
    android:viewportHeight="1254">
${pathElements}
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
    <color name="lovers_icon_background">#050206</color>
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

console.log("Selected Lovers chat-bubble launcher icon generated for legacy and adaptive Android launchers.");console.log("Android permission, keyboard resize and notification defaults configured.");
for (const permission of permissions) {
  console.log(" - " + permission);
}
console.log(" - keyboard: adjustResize");
console.log(" - notification channel: lovers-messages");
console.log(" - notification icon: @drawable/lovers_notification_icon");
