import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { LaunchOptions } from "puppeteer";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

const defaultChromePaths = [
  process.env.CHROME_EXECUTABLE_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter((value): value is string => Boolean(value));

export const browserPaths = {
  projectRoot,
  userDataDir:
    process.env.BROWSER_DATA_DIR ??
    path.join(projectRoot, ".browser-data", "chrome-profile"),
  sessionMetaFile:
    process.env.SESSION_META_FILE ??
    path.join(projectRoot, ".browser-data", "session.meta.json"),
  downloadsDir:
    process.env.DOWNLOADS_DIR ??
    path.join(projectRoot, ".browser-data", "downloads"),
};

export const claudeUrl =
  process.env.CLAUDE_URL ?? "https://claude.ai/login";

export const claudeProjectUrl =
  process.env.CLAUDE_PROJECT_URL ??
  "https://claude.ai/project/019e7799-f59a-764f-9bff-50d97a083c30";

export const zaiChatUrl = process.env.ZAI_CHAT_URL ?? "https://chat.z.ai/";

export const getProtocolTimeoutMs = (): number => {
  const configured = Number(process.env.BROWSER_PROTOCOL_TIMEOUT_MS ?? 900_000);

  return Number.isNaN(configured) || configured <= 0 ? 900_000 : configured;
};

export const resolveChromeExecutable = (): string | undefined => {
  for (const chromePath of defaultChromePaths) {
    if (existsSync(chromePath)) {
      return chromePath;
    }
  }

  return undefined;
};

export const getBrowserLaunchOptions = (
  options: { headless?: boolean } = {},
): LaunchOptions => {
  const executablePath = resolveChromeExecutable();
  const headless = options.headless ?? false;

  const launchOptions: LaunchOptions = {
    headless,
    userDataDir: browserPaths.userDataDir,
    defaultViewport: null,
    protocolTimeout: getProtocolTimeoutMs(),
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-blink-features=AutomationControlled",
      "--disable-infobars",
      "--window-size=1366,768",
      "--start-maximized",
    ],
    ignoreDefaultArgs: ["--enable-automation"],
  };

  if (executablePath) {
    launchOptions.executablePath = executablePath;
  }

  return launchOptions;
};
