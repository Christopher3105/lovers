/**
 * Build the small local website bundle that Capacitor places inside the APK.
 *
 * The main website files remain in the repository root. This script copies
 * only the files and folders the website needs, so the APK does not include
 * Git metadata, SQL files, documentation, or development dependencies.
 */

import { cp, copyFile, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
  "style.css",
  "features.css",
  "logo.svg",
  "favicon.svg",
  "manifest.webmanifest",
  "service-worker.js"
];

const requiredDirectories = ["icons", "stickers"];

async function assertExists(relativePath) {
  try {
    await stat(path.join(projectRoot, relativePath));
  } catch {
    throw new Error(`Required website asset is missing: ${relativePath}`);
  }
}

async function main() {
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

  console.log("Lovers web files copied to ./www");
}

main().catch((error) => {
  console.error("Android web bundle could not be prepared:", error);
  process.exitCode = 1;
});
