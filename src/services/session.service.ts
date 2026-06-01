import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { browserPaths } from "../config/browser.config.js";

export interface SessionMeta {
  isLoggedIn: boolean;
  lastSavedAt: string;
  lastUrl?: string;
  note?: string;
}

const ensureBrowserDataDir = (): void => {
  mkdirSync(path.dirname(browserPaths.sessionMetaFile), { recursive: true });
};

export const hasChromeProfile = (): boolean => {
  return existsSync(browserPaths.userDataDir);
};

export const readSessionMeta = (): SessionMeta | null => {
  if (!existsSync(browserPaths.sessionMetaFile)) {
    return null;
  }

  try {
    const raw = readFileSync(browserPaths.sessionMetaFile, "utf-8");
    return JSON.parse(raw) as SessionMeta;
  } catch {
    return null;
  }
};

export const saveSessionMeta = (meta: SessionMeta): void => {
  ensureBrowserDataDir();
  writeFileSync(browserPaths.sessionMetaFile, JSON.stringify(meta, null, 2), "utf-8");
};

export const isSessionReady = (): boolean => {
  const meta = readSessionMeta();
  return Boolean(meta?.isLoggedIn && hasChromeProfile());
};

export const getSessionStatus = () => {
  const meta = readSessionMeta();

  return {
    ready: isSessionReady(),
    hasChromeProfile: hasChromeProfile(),
    meta,
    profilePath: browserPaths.userDataDir,
  };
};
