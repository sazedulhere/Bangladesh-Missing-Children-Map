#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

const ROOT = process.cwd();
const NO_START = process.argv.includes("--no-start");
const FORCE_GEO = process.argv.includes("--force-geo");
const IS_WIN = process.platform === "win32";
const NPM_CMD = IS_WIN ? "npm.cmd" : "npm";

function logStep(step, msg) {
  console.log(`\n==> [${step}] ${msg}`);
}

function runSync(cmd, args, opts = {}) {
  const useCmd = IS_WIN && cmd.endsWith(".cmd");
  const finalCmd = useCmd ? "cmd.exe" : cmd;
  const finalArgs = useCmd ? ["/c", cmd, ...args] : args;
  const res = spawnSync(finalCmd, finalArgs, {
    cwd: ROOT,
    stdio: "inherit",
    ...opts,
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${cmd} ${args.join(" ")}), exit ${res.status}`);
  }
}

function commandExists(cmd, args = ["--version"]) {
  const useCmd = IS_WIN && cmd.endsWith(".cmd");
  const finalCmd = useCmd ? "cmd.exe" : cmd;
  const finalArgs = useCmd ? ["/c", cmd, ...args] : args;
  const res = spawnSync(finalCmd, finalArgs, {
    cwd: ROOT,
    stdio: "pipe",
  });
  return res.status === 0;
}

function parseDotEnv(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function ensureEnvFile() {
  const envPath = path.join(ROOT, ".env");
  const examplePath = path.join(ROOT, ".env.example");

  if (!fs.existsSync(envPath)) {
    if (!fs.existsSync(examplePath)) {
      throw new Error(".env.example is missing.");
    }
    let content = fs.readFileSync(examplePath, "utf8");
    const randomSecret = crypto.randomBytes(32).toString("hex");
    content = content.replace(
      /^AUTH_SECRET=.*$/m,
      `AUTH_SECRET="${randomSecret}"`
    );
    fs.writeFileSync(envPath, content, "utf8");
    console.log("Created .env from .env.example with a fresh random AUTH_SECRET.");
  } else {
    console.log("Using existing .env configuration.");
  }

  const parsed = parseDotEnv(envPath);
  for (const [k, v] of Object.entries(parsed)) {
    if (!process.env[k]) process.env[k] = v;
  }
  return envPath;
}

function updateDatabaseUrlPort(envPath, newPort) {
  let content = fs.readFileSync(envPath, "utf8");
  content = content.replace(
    /^(DATABASE_URL="postgresql:\/\/[^:]+:[^@]+@[^:]+:)\d+(\/[^"]*")/m,
    `$1${newPort}$2`
  );
  fs.writeFileSync(envPath, content, "utf8");
  const parsed = parseDotEnv(envPath);
  process.env.DATABASE_URL = parsed.DATABASE_URL;
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => {
      server.close(() => resolve(true));
    });
    server.listen(port, "127.0.0.1");
  });
}

async function findFreePort(start = 5432, end = 5445) {
  for (let p = start; p <= end; p += 1) {
    if (await isPortAvailable(p)) return p;
  }
  return start;
}

async function canConnectDb(databaseUrl) {
  const { Pool } = await import("pg");
  const pool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 3000,
  });
  try {
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  } finally {
    await pool.end().catch(() => {});
  }
}

function printDockerHelp() {
  console.error("\nDocker is required to auto-start PostgreSQL 16 + PostGIS when no database is running.");
  if (IS_WIN) {
    console.error("  Windows: Install Docker Desktop -> https://docs.docker.com/desktop/install/windows-install/");
    console.error("  Or install via winget: winget install Docker.DockerDesktop");
  } else if (process.platform === "darwin") {
    console.error("  macOS: Install Docker Desktop -> https://docs.docker.com/desktop/install/mac-install/");
  } else {
    console.error("  Linux: Install Docker Engine & Compose -> https://docs.docker.com/engine/install/");
  }
  console.error("  Alternatively, start PostgreSQL 16 + PostGIS manually and set DATABASE_URL in .env, then re-run: npm run setup\n");
}

async function ensureDatabase(envPath) {
  const dbUrl = process.env.DATABASE_URL;
  if (dbUrl && (await canConnectDb(dbUrl))) {
    console.log("Connected to existing PostgreSQL database via DATABASE_URL.");
    return;
  }

  if (!commandExists("docker", ["--version"])) {
    printDockerHelp();
    process.exit(1);
  }

  const dockerInfo = spawnSync("docker", ["info"], { cwd: ROOT, stdio: "pipe" });
  if (dockerInfo.status !== 0) {
    console.error("\nDocker is installed, but the Docker daemon is not running.");
    console.error("Please start Docker Desktop (or the docker service) and re-run: npm run setup\n");
    process.exit(1);
  }

  // Pick host port (prefer 5432, fallback to free port if 5432 is busy)
  const existingContainer = spawnSync(
    "docker",
    ["ps", "-a", "--filter", "name=^bd_missing_map_db$", "--format", "{{.Ports}}"],
    { cwd: ROOT, stdio: "pipe", encoding: "utf8" }
  );
  let pgPort = 5432;
  const portMatch = existingContainer.stdout?.match(/:(\d+)->5432/);
  if (portMatch) {
    pgPort = Number(portMatch[1]);
  } else {
    pgPort = await findFreePort(5432, 5445);
  }

  updateDatabaseUrlPort(envPath, pgPort);
  console.log(`Starting PostgreSQL 16 + PostGIS via Docker Compose on port ${pgPort}...`);
  runSync("docker", ["compose", "up", "-d"], {
    env: { ...process.env, PG_PORT: String(pgPort) },
  });

  // Wait until PostgreSQL is ready
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    const ready = spawnSync(
      "docker",
      ["compose", "exec", "-T", "db", "pg_isready", "-U", "postgres", "-d", "bd_missing_map"],
      { cwd: ROOT, stdio: "pipe" }
    );
    if (ready.status === 0 && (await canConnectDb(process.env.DATABASE_URL))) {
      console.log("PostgreSQL 16 + PostGIS is ready.");
      return;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Timed out waiting for PostgreSQL + PostGIS container to become ready.");
}

async function downloadFile(url, destPath) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
}

async function ensureGeoDatasets() {
  const rawDir = path.join(ROOT, "data", "raw");
  fs.mkdirSync(rawDir, { recursive: true });

  const geocodeDir = path.join(rawDir, "bangladesh-geocode");
  if (!fs.existsSync(path.join(geocodeDir, "divisions", "divisions.json"))) {
    console.log("Cloning nuhil/bangladesh-geocode dataset...");
    if (fs.existsSync(geocodeDir)) fs.rmSync(geocodeDir, { recursive: true, force: true });
    runSync("git", [
      "clone",
      "--depth",
      "1",
      "https://github.com/nuhil/bangladesh-geocode.git",
      geocodeDir,
    ]);
  }

  const bgGeoDir = path.join(rawDir, "bangladesh-geojson");
  if (!fs.existsSync(path.join(bgGeoDir, "src", "data", "bangladesh.geojson"))) {
    console.log("Cloning ifahimreza/bangladesh-geojson dataset...");
    if (fs.existsSync(bgGeoDir)) fs.rmSync(bgGeoDir, { recursive: true, force: true });
    runSync("git", [
      "clone",
      "--depth",
      "1",
      "https://github.com/ifahimreza/bangladesh-geojson.git",
      bgGeoDir,
    ]);
  }

  const gbDir = path.join(rawDir, "geoboundaries");
  fs.mkdirSync(gbDir, { recursive: true });
  for (const lvl of ["ADM1", "ADM2", "ADM3", "ADM4"]) {
    const target = path.join(gbDir, `BGD-${lvl}.geojson`);
    if (!fs.existsSync(target)) {
      console.log(`Downloading geoBoundaries BGD ${lvl} polygons...`);
      const metaRes = await fetch(
        `https://www.geoboundaries.org/api/current/gbOpen/BGD/${lvl}/`
      );
      if (!metaRes.ok) throw new Error(`geoBoundaries API error for ${lvl}`);
      const meta = await metaRes.json();
      const dlUrl = meta.simplifiedGeometryGeoJSON || meta.gjDownloadURL;
      await downloadFile(dlUrl, target);
    }
  }

  const hdxDir = path.join(rawDir, "hdx");
  const popGeojson = path.join(hdxDir, "populated_places.geojson");
  if (!fs.existsSync(popGeojson)) {
    fs.mkdirSync(hdxDir, { recursive: true });
    console.log("Fetching HDX OpenStreetMap Bangladesh populated places (villages)...");
    const pkgRes = await fetch(
      "https://data.humdata.org/api/3/action/package_show?id=hotosm_bgd_populated_places"
    );
    if (!pkgRes.ok) throw new Error("HDX API error for hotosm_bgd_populated_places");
    const pkg = await pkgRes.json();
    const geoRes = pkg.result.resources.find((r) => r.format === "GeoJSON");
    if (!geoRes?.url) throw new Error("HDX GeoJSON resource URL not found.");
    const zipPath = path.join(hdxDir, "populated_places.zip");
    await downloadFile(geoRes.url, zipPath);

    if (commandExists("tar", ["--version"])) {
      runSync("tar", ["-xf", zipPath, "-C", hdxDir]);
    } else if (commandExists("unzip", ["-v"])) {
      runSync("unzip", ["-o", zipPath, "-d", hdxDir]);
    } else if (IS_WIN) {
      runSync("powershell", [
        "-NoProfile",
        "-Command",
        `Expand-Archive -Force -Path '${zipPath}' -DestinationPath '${hdxDir}'`,
      ]);
    } else {
      throw new Error("Neither tar nor unzip is available to extract populated_places.zip");
    }
  }

  console.log("All Bangladesh geographical datasets are present in data/raw/.");
}

async function shouldSeedGeo() {
  if (FORCE_GEO) return true;
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM admin_divisions) AS divs,
        (SELECT COUNT(*)::int FROM admin_unions) AS unions,
        (SELECT COUNT(*)::int FROM geo_places) AS places
    `);
    const row = res.rows[0];
    return !row || row.divs < 8 || row.unions < 4000 || row.places < 5000;
  } catch {
    return true;
  } finally {
    await pool.end().catch(() => {});
  }
}

async function main() {
  console.log("==============================================================");
  console.log("  Bangladesh Interactive Map & Missing Children Platform");
  console.log("  Automated Setup & Startup");
  console.log("==============================================================");

  logStep("1/7", "Checking runtime prerequisites (Node.js, npm, Git)...");
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  if (nodeMajor < 20) {
    throw new Error(`Node.js 20+ is required (detected v${process.versions.node}).`);
  }
  if (!commandExists("git", ["--version"])) {
    throw new Error("Git is required. Please install Git and re-run npm run setup.");
  }

  logStep("2/7", "Installing npm dependencies...");
  runSync(NPM_CMD, ["install"]);

  logStep("3/7", "Preparing local .env configuration...");
  const envPath = ensureEnvFile();

  logStep("4/7", "Ensuring PostgreSQL 16 + PostGIS database is running...");
  await ensureDatabase(envPath);

  logStep("5/7", "Applying PostGIS database migrations...");
  runSync(NPM_CMD, ["run", "db:migrate"]);

  logStep("6/7", "Downloading & importing Bangladesh geographical datasets...");
  await ensureGeoDatasets();
  if (await shouldSeedGeo()) {
    runSync(NPM_CMD, ["run", "db:seed-geo"]);
  } else {
    console.log("[skip] Bangladesh geographical database already populated (pass --force-geo to re-import).");
  }
  runSync(NPM_CMD, ["run", "db:seed-demo"]);

  logStep("7/7", "Building production application...");
  runSync(NPM_CMD, ["run", "build"]);

  console.log("\n==============================================================");
  console.log("  Setup Complete!");
  console.log("  Public Interactive Map : http://localhost:3000");
  console.log("  Map-First Admin Panel  : http://localhost:3000/admin");
  console.log("  Demo Admin Login       : admin@bdchildmap.org / ChangeMeAdmin!2026");
  console.log("  Demo Reporter Login    : reporter@bdchildmap.org / ReporterDemo!2026");
  console.log("==============================================================\n");

  if (NO_START) {
    console.log("Skipping server start (--no-start). Run `npm run start` or `npm run dev` when ready.");
    return;
  }

  console.log("Starting Next.js server on http://localhost:3000 ...\n");
  const finalCmd = IS_WIN ? "cmd.exe" : NPM_CMD;
  const finalArgs = IS_WIN ? ["/c", NPM_CMD, "run", "start"] : ["run", "start"];
  const child = spawn(finalCmd, finalArgs, {
    cwd: ROOT,
    stdio: "inherit",
  });
  child.on("exit", (code) => process.exit(code ?? 0));
}

main().catch((err) => {
  console.error("\n[setup failed]", err instanceof Error ? err.message : err);
  process.exit(1);
});
