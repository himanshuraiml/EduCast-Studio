/**
 * WebdriverIO configuration for Tauri E2E tests.
 *
 * Prerequisites (run once):
 *   cargo install tauri-driver
 *
 * macOS also requires:
 *   safaridriver --enable          (Safari WebDriver)
 *
 * Windows requires:
 *   Microsoft Edge WebDriver matching your Edge version
 *
 * Linux requires:
 *   apt install webkit2gtk-driver   (WebKitWebDriver)
 *
 * Usage:
 *   npm run tauri build             # build the app first
 *   npm run test:e2e                # run E2E suite
 */
import os from "os";
import path from "path";
import { spawn, type ChildProcess } from "child_process";
import type { Options } from "@wdio/types";

const platform = os.platform();

/** Path to the compiled Tauri binary after `npm run tauri build` */
function appBinaryPath(): string {
  const name = "educast-studio";
  if (platform === "win32") {
    return path.resolve(`src-tauri/target/release/${name}.exe`);
  }
  if (platform === "darwin") {
    return path.resolve(`src-tauri/target/release/bundle/macos/${name}.app/Contents/MacOS/${name}`);
  }
  return path.resolve(`src-tauri/target/release/${name}`);
}

/** Native WebDriver capabilities per platform */
function capabilities(): WebdriverIO.Capabilities {
  if (platform === "win32") {
    return {
      browserName: "wry",
      "tauri:options": { application: appBinaryPath() },
      "ms:edgeOptions": { binary: "msedgedriver" },
    } as WebdriverIO.Capabilities;
  }
  if (platform === "darwin") {
    return {
      browserName: "wry",
      "tauri:options": { application: appBinaryPath() },
    } as WebdriverIO.Capabilities;
  }
  // Linux
  return {
    browserName: "wry",
    "tauri:options": { application: appBinaryPath() },
  } as WebdriverIO.Capabilities;
}

let tauriDriver: ChildProcess | undefined;

export const config: Options.Testrunner = {
  runner: "local",
  specs: ["./e2e/**/*.spec.ts"],
  exclude: [],
  maxInstances: 1,

  capabilities: [capabilities()],

  logLevel: "warn",
  bail: 0,
  waitforTimeout: 10_000,
  connectionRetryTimeout: 120_000,
  connectionRetryCount: 3,

  // tauri-driver acts as the WebDriver server
  port: 4445,
  services: [],

  framework: "mocha",
  reporters: ["spec"],
  mochaOpts: {
    ui: "bdd",
    timeout: 60_000,
  },

  // Start tauri-driver before the session and kill it after
  onPrepare: () => {
    tauriDriver = spawn("tauri-driver", [], { stdio: "inherit" });
  },
  onComplete: () => {
    tauriDriver?.kill();
  },
};
