import { ipcInvoke } from "./ipc";

export interface UpdateInfo {
  version: string;
  date: string;
  body: string;
}

export async function checkForUpdate(): Promise<UpdateInfo | null> {
  try {
    const result = await ipcInvoke<UpdateInfo | null>("plugin:updater|check");
    return result;
  } catch {
    return null;
  }
}

export async function installUpdate(): Promise<void> {
  await ipcInvoke("plugin:updater|install");
}
