import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { claudeUrl } from "../config/browser.config.js";
import { openAuthenticatedPage } from "../services/browser.service.js";
import { saveSessionMeta } from "../services/session.service.js";

const waitForEnter = async (message: string): Promise<void> => {
  const rl = readline.createInterface({ input, output });

  try {
    await rl.question(message);
  } finally {
    rl.close();
  }
};

const runLogin = async (): Promise<void> => {
  console.log("Starting Chrome login session...");
  console.log("Your Chrome profile will be saved for future automation.\n");

  const { browser, page } = await openAuthenticatedPage({ headless: false });

  try {
    console.log(`Opening: ${claudeUrl}`);
    console.log(
      "1. Log in through Chrome (Google sign-in is supported).\n" +
        "2. Navigate to Claude after Google login if needed.\n" +
        "3. When Claude is ready, return here and press Enter to save the session.\n",
    );

    await page.goto(claudeUrl, {
      waitUntil: "domcontentloaded",
      timeout: 120_000,
    });

    await waitForEnter(
      "\nPress Enter after you have logged in and Claude is open... ",
    );

    const currentUrl = page.url();

    saveSessionMeta({
      isLoggedIn: true,
      lastSavedAt: new Date().toISOString(),
      lastUrl: currentUrl,
      note: "Session saved from npm run login",
    });

    console.log("\nSession saved successfully.");
    console.log(`Last URL: ${currentUrl}`);
    console.log("You can now run: npm run dev");
  } catch (error) {
    console.error("Login flow failed:", error);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
};

runLogin();
