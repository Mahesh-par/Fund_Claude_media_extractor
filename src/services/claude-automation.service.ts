import type { Browser, Page } from "puppeteer";
import { claudeProjectUrl } from "../config/browser.config.js";
import { AppError } from "../utils/AppError.js";
import { automationLog } from "../utils/automationLogger.js";
import { launchBrowser, preparePage } from "./browser.service.js";

const CHAT_INPUT_SELECTOR = '[data-testid="chat-input"]';
const SEND_BUTTON_SELECTOR = 'button[aria-label="Send message"]';
const STOP_RESPONSE_SELECTOR = 'button[aria-label="Stop response"]';
const CODE_BLOCK_SELECTOR = "pre.code-block__code";

let browserInstance: Browser | null = null;
let automationInProgress = false;

const getHeadlessOption = (): boolean => {
  return process.env.HEADLESS_BROWSER === "true";
};

export const getOrLaunchBrowser = async (): Promise<Browser> => {
  if (browserInstance?.connected) {
    return browserInstance;
  }

  browserInstance = await launchBrowser({ headless: getHeadlessOption() });
  return browserInstance;
};

export const closeBrowser = async (): Promise<void> => {
  if (browserInstance) {
    await browserInstance.close();
    browserInstance = null;
  }
};

const waitForChatInput = async (page: Page): Promise<void> => {
  await page.waitForSelector(CHAT_INPUT_SELECTOR, {
    visible: true,
    timeout: 90_000,
  });
};

const getComposerContentLength = async (page: Page): Promise<number> => {
  return page.evaluate((selector) => {
    const input = document.querySelector(selector);

    if (!(input instanceof HTMLElement)) {
      return 0;
    }

    let node: HTMLElement | null = input;

    for (let depth = 0; depth < 10 && node; depth += 1) {
      const text = (node.innerText ?? node.textContent ?? "").trim();

      if (text.length > 0) {
        return text.length;
      }

      node = node.parentElement;
    }

    return (input.innerText ?? input.textContent ?? "").trim().length;
  }, CHAT_INPUT_SELECTOR);
};

const isPasteSuccessful = async (
  page: Page,
  text: string,
): Promise<boolean> => {
  return page.evaluate(
    (selector, expectedLength) => {
      const input = document.querySelector(selector);

      if (!(input instanceof HTMLElement)) {
        return false;
      }

      const minLength = Math.min(expectedLength, 20);
      const inputLength = (input.innerText ?? input.textContent ?? "").trim().length;

      if (inputLength >= minLength) {
        return true;
      }

      let node: HTMLElement | null = input;

      for (let depth = 0; depth < 10 && node; depth += 1) {
        const composerText = (node.innerText ?? node.textContent ?? "").trim();

        if (composerText.includes("PASTED")) {
          return true;
        }

        node = node.parentElement;
      }

      return false;
    },
    CHAT_INPUT_SELECTOR,
    text.length,
  );
};

const clearChatInput = async (page: Page): Promise<void> => {
  await page.click(CHAT_INPUT_SELECTOR);
  await page.focus(CHAT_INPUT_SELECTOR);

  await page.evaluate((selector) => {
    const input = document.querySelector(selector);

    if (!(input instanceof HTMLElement)) {
      throw new Error("Chat input not found");
    }

    input.focus();
    input.textContent = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, CHAT_INPUT_SELECTOR);
};

const pasteViaSyntheticEvent = async (
  page: Page,
  text: string,
): Promise<boolean> => {
  return page.evaluate(
    (selector, promptText) => {
      const input = document.querySelector(selector);

      if (!(input instanceof HTMLElement)) {
        return false;
      }

      input.focus();

      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/plain", promptText);

      const pasteEvent = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: dataTransfer,
      });

      input.dispatchEvent(pasteEvent);

      const content = (input.innerText ?? input.textContent ?? "").trim();
      return content.length > 0;
    },
    CHAT_INPUT_SELECTOR,
    text,
  );
};

const pasteViaCdp = async (page: Page, text: string): Promise<void> => {
  await page.click(CHAT_INPUT_SELECTOR);
  await page.focus(CHAT_INPUT_SELECTOR);

  const client = await page.createCDPSession();
  await client.send("Input.insertText", { text });
};

const pasteViaDom = async (page: Page, text: string): Promise<void> => {
  await page.evaluate(
    (selector, promptText) => {
      const input = document.querySelector(selector);

      if (!(input instanceof HTMLElement)) {
        throw new Error("Chat input not found");
      }

      input.focus();
      input.textContent = promptText;
      input.dispatchEvent(
        new InputEvent("input", { bubbles: true, data: promptText }),
      );
      input.dispatchEvent(new Event("change", { bubbles: true }));
    },
    CHAT_INPUT_SELECTOR,
    text,
  );
};

const pastePromptIntoInput = async (page: Page, text: string): Promise<void> => {
  automationLog.step("Pasting in Claude...");

  await clearChatInput(page);
  await pasteViaSyntheticEvent(page, text);

  if (await isPasteSuccessful(page, text)) {
    automationLog.step("Prompt pasted successfully.");
    return;
  }

  automationLog.step("Retrying paste with fallback method...");
  await clearChatInput(page);
  await pasteViaCdp(page, text);

  if (await isPasteSuccessful(page, text)) {
    automationLog.step("Prompt pasted successfully.");
    return;
  }

  await clearChatInput(page);
  await pasteViaDom(page, text);

  const hasContent = (await getComposerContentLength(page)) > 0;

  if (!hasContent) {
    throw new AppError("Failed to paste prompt into Claude input.", 500);
  }

  automationLog.step("Prompt pasted successfully.");
};

const clickSendButton = async (page: Page): Promise<void> => {
  automationLog.step("Clicking send button...");

  await page.waitForSelector(SEND_BUTTON_SELECTOR, {
    visible: true,
    timeout: 15_000,
  });

  await page.waitForFunction(
    (selector) => {
      const button = document.querySelector(selector);

      if (!(button instanceof HTMLButtonElement)) {
        return false;
      }

      return !button.disabled;
    },
    { timeout: 15_000 },
    SEND_BUTTON_SELECTOR,
  );

  await page.click(SEND_BUTTON_SELECTOR);
  automationLog.step("Send button clicked.");
};

const getResponseTimeoutMs = (): number => {
  const configured = Number(process.env.CLAUDE_RESPONSE_TIMEOUT_MS ?? 600_000);

  return Number.isNaN(configured) || configured <= 0 ? 600_000 : configured;
};

const waitForClaudeResponse = async (page: Page): Promise<void> => {
  const timeout = getResponseTimeoutMs();

  automationLog.step("Waiting for Claude to generate...");

  const generationStarted = await page
    .waitForSelector(STOP_RESPONSE_SELECTOR, {
      visible: true,
      timeout: 60_000,
    })
    .then(() => true)
    .catch(() => false);

  if (generationStarted) {
    automationLog.step("Claude started generating response.");
  }

  await page.waitForFunction(
    (stopSelector) => {
      const stopButton = document.querySelector(stopSelector);
      return !(stopButton instanceof HTMLButtonElement);
    },
    { timeout, polling: 1000 },
    STOP_RESPONSE_SELECTOR,
  );

  automationLog.step("Claude finished generating response.");

  automationLog.step("Waiting for code block to appear...");

  await page.waitForFunction(
    (codeSelector) => {
      const codeBlocks = document.querySelectorAll(codeSelector);
      const lastBlock = codeBlocks[codeBlocks.length - 1];
      return Boolean(lastBlock?.textContent?.trim());
    },
    { timeout: 30_000, polling: 500 },
    CODE_BLOCK_SELECTOR,
  );

  automationLog.step("Code block is ready.");
};

const extractClaudeResponse = async (page: Page): Promise<string> => {
  automationLog.step("Copying response from Claude...");

  const response = await page.evaluate(
    (codeSelector) => {
      const codeBlocks = Array.from(document.querySelectorAll(codeSelector));

      if (codeBlocks.length > 0) {
        const lastBlock = codeBlocks[codeBlocks.length - 1];
        return (lastBlock.textContent ?? "").trim();
      }

      const codeGroups = Array.from(
        document.querySelectorAll('[role="group"][aria-label*="code"]'),
      );

      for (let index = codeGroups.length - 1; index >= 0; index -= 1) {
        const pre = codeGroups[index]?.querySelector("pre");

        if (pre) {
          const text = (pre.textContent ?? "").trim();

          if (text) {
            return text;
          }
        }
      }

      return "";
    },
    CODE_BLOCK_SELECTOR,
  );

  if (!response) {
    throw new AppError(
      "Claude response not found. Expected content in pre.code-block__code.",
      500,
    );
  }

  automationLog.step(
    `Response copied successfully (${response.length.toLocaleString()} chars).`,
  );

  return response;
};

const tryParseResponseJson = (response: string): unknown | undefined => {
  try {
    return JSON.parse(response) as unknown;
  } catch {
    return undefined;
  }
};

export interface SendPromptResult {
  projectUrl: string;
  sentAt: string;
  promptLength: number;
  responseCompletedAt: string;
  response: string;
  responseJson?: unknown;
}

export const sendPromptToClaude = async (text: string): Promise<SendPromptResult> => {
  if (automationInProgress) {
    throw new AppError("Another Claude automation request is already running", 409);
  }

  automationInProgress = true;

  let page: Page | null = null;

  automationLog.requestStart(text.length);

  try {
    automationLog.step("Launching browser session...");
    const browser = await getOrLaunchBrowser();
    page = await browser.newPage();

    await preparePage(page);

    automationLog.step(`Opening Claude project: ${claudeProjectUrl}`);
    await page.goto(claudeProjectUrl, {
      waitUntil: "domcontentloaded",
      timeout: 120_000,
    });

    automationLog.step("Waiting for chat input...");
    await waitForChatInput(page);
    automationLog.step("Chat input is ready.");

    await pastePromptIntoInput(page, text);
    await clickSendButton(page);
    await waitForClaudeResponse(page);

    const response = await extractClaudeResponse(page);
    const responseJson = tryParseResponseJson(response);

    automationLog.requestComplete();

    return {
      projectUrl: claudeProjectUrl,
      sentAt: new Date().toISOString(),
      promptLength: text.length,
      responseCompletedAt: new Date().toISOString(),
      response,
      ...(responseJson !== undefined ? { responseJson } : {}),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    automationLog.requestFailed(message);
    throw error;
  } finally {
    if (page) {
      await page.close().catch(() => undefined);
    }

    automationInProgress = false;
  }
};
