import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import type { Browser, Page } from "puppeteer";
import {
  browserPaths,
  getBrowserLaunchOptions,
} from "../config/browser.config.js";

puppeteer.use(StealthPlugin());

const ensureBrowserDirectories = (): void => {
  mkdirSync(browserPaths.userDataDir, { recursive: true });
  mkdirSync(browserPaths.downloadsDir, { recursive: true });
};

export const launchBrowser = async (options?: {
  headless?: boolean;
}): Promise<Browser> => {
  ensureBrowserDirectories();

  return puppeteer.launch(getBrowserLaunchOptions(options));
};

export const preparePage = async (page: Page): Promise<void> => {
  await page.setUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  );

  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", {
      get: () => undefined,
    });
  });
};

export const openAuthenticatedPage = async (options?: {
  headless?: boolean;
}): Promise<{ browser: Browser; page: Page }> => {
  const browser = await launchBrowser(options);
  const page = await browser.newPage();

  await preparePage(page);

  return { browser, page };
};
