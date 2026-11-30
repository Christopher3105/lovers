/**
 * Add only the Android runtime permissions that Lovers actually uses.
 * Run after "npx cap add android" has generated the native project.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const manifestPath = path.resolve(
  process.cwd(),
  "android",
  "app",
  "src",
  "main",
  "AndroidManifest.xml"
);

const permissions = [
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.POST_NOTIFICATIONS",
];

let xml = await readFile(manifestPath, "utf8");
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

  await writeFile(manifestPath, xml, "utf8");
}

console.log("Android permissions declared:");
for (const permission of permissions) {
  console.log(" - " + permission);
}
