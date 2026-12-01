/**
 * Build the small local website bundle that Capacitor places inside the APK.
 *
 * The main website files remain in the repository root. This script copies
 * only the files and folders the website needs, so the APK does not include
 * Git metadata, SQL files, documentation, or development dependencies.
 */

import { cp, copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const webDirectory = path.join(projectRoot, "www");

const requiredFiles = [
  "index.html",
  "app.js",
  "features.js",
  "config.js",
  "supabase-client.js",
  "style.css",
  "features.css",
  "theme.css",
  "android-layout.css",
  "logo.svg",
  "favicon.svg",
  "manifest.webmanifest",
  "service-worker.js"
];

const requiredDirectories = ["icons"];

async function assertExists(relativePath) {
  try {
    await stat(path.join(projectRoot, relativePath));
  } catch {
    throw new Error(`Required website asset is missing: ${relativePath}`);
  }
}

async function main() {
  // The helper is a build input, but its unbundled source should not ship in the APK.
  await assertExists("native-permissions-entry.js");

  // Fail early if one of the files required by the website is missing.
  for (const file of requiredFiles) {
    await assertExists(file);
  }

  for (const directory of requiredDirectories) {
    await assertExists(directory);
  }

  // Re-create the output folder to avoid packaging stale files.
  await rm(webDirectory, { recursive: true, force: true });
  await mkdir(webDirectory, { recursive: true });

  for (const file of requiredFiles) {
    await copyFile(
      path.join(projectRoot, file),
      path.join(webDirectory, file)
    );
  }

  for (const directory of requiredDirectories) {
    await cp(
      path.join(projectRoot, directory),
      path.join(webDirectory, directory),
      { recursive: true }
    );
  }

  // Load the Android-only CSS after the website's regular stylesheets.
  // Keeping this link in the generated bundle avoids changing the web version.
  const bundledIndex = path.join(webDirectory, "index.html");
  let html = await readFile(bundledIndex, "utf8");
  if (!html.includes('href="android-layout.css"')) {
    if (!html.includes("</head>")) {
      throw new Error("index.html is missing its closing </head> tag");
    }
    html = html.replace(
      "</head>",
      '  <link rel="stylesheet" href="android-layout.css">\n</head>'
    );
    await writeFile(bundledIndex, html, "utf8");
  }

  // Bundle Supabase locally so the website does not rely on an external CDN at startup.
  await build({
    entryPoints: [path.join(projectRoot, "supabase-sdk-entry.js")],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    legalComments: "inline",
    outfile: path.join(webDirectory, "supabase-sdk.js"),
  });

  // Bundle the native permission helper and its Capacitor bridge dependencies.
  // This generated module is included only in the APK's local web bundle.
  // Only enable the native FCM code when the build receives a valid
  // google-services.json for this exact Android application ID.
  let firebasePushConfigured = false;
  const googleServicesJson = process.env.GOOGLE_SERVICES_JSON || "";
  if (googleServicesJson.trim()) {
    try {
      const firebaseConfig = JSON.parse(googleServicesJson);
      firebasePushConfigured = Boolean(
        firebaseConfig.project_info?.project_id &&
        firebaseConfig.client?.some((client) =>
          client.client_info?.android_client_info?.package_name === "com.christopher3105.lovers"
        )
      );
    } catch {
      firebasePushConfigured = false;
    }
  }

  // Bundle the native permission helper and its Capacitor bridge dependencies.
  // The compile-time flag prevents a missing/mismatched Firebase config from
  // reaching PushNotifications.register() on Android.
  await build({
    entryPoints: [path.join(projectRoot, "native-permissions-entry.js")],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    define: {
      __LOVERS_FIREBASE_PUSH_CONFIGURED__: JSON.stringify(firebasePushConfigured),
    },
    outfile: path.join(webDirectory, "native-permissions.js"),
  });

  console.log(
    firebasePushConfigured
      ? "Native Firebase push notifications enabled for the matching Android app."
      : "Native Firebase push notifications safely disabled: matching google-services.json was not supplied."
  );

  console.log("Lovers web files copied to ./www");
  console.log("Android safe-area styles added to the APK bundle");
  console.log("Native microphone and notification permission helper bundled");
}

main().catch((error) => {
  console.error("Android web bundle could not be prepared:", error);
  process.exitCode = 1;
});
