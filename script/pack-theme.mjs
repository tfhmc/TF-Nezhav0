import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

const distDir = path.join(rootDir, "dist");
const manifestFile = path.join(rootDir, "komari-theme.json");
const previewFile = path.join(rootDir, "preview.png");
const stageDir = path.join(rootDir, ".theme-package-temp");
const outZip = path.join(distDir, "theme.zip");

function ensureExists(target, label) {
  if (!fs.existsSync(target)) {
    throw new Error(`${label} not found: ${target}`);
  }
}

function safeRm(target) {
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true });
  }
}

function copyIfExists(src, dst) {
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dst);
  }
}

function zipWithTar(stagePath, outputZip) {
  const includeList = ["komari-theme.json", "dist"];
  if (fs.existsSync(path.join(stagePath, "preview.png"))) {
    includeList.push("preview.png");
  }
  execFileSync("tar", ["-a", "-c", "-f", outputZip, ...includeList], {
    cwd: stagePath,
    stdio: "inherit",
  });
}

function main() {
  ensureExists(distDir, "dist directory");
  ensureExists(manifestFile, "komari-theme.json");

  safeRm(stageDir);
  fs.mkdirSync(stageDir, { recursive: true });
  safeRm(outZip);

  fs.copyFileSync(manifestFile, path.join(stageDir, "komari-theme.json"));
  copyIfExists(previewFile, path.join(stageDir, "preview.png"));

  fs.cpSync(distDir, path.join(stageDir, "dist"), { recursive: true });
  zipWithTar(stageDir, outZip);

  safeRm(stageDir);
  console.log(`Theme package created: ${outZip}`);
}

main();
