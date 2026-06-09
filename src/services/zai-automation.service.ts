import type { Browser, Page } from "puppeteer";
import { getProtocolTimeoutMs, zaiChatUrl } from "../config/browser.config.js";
import { AppError } from "../utils/AppError.js";
import { automationLog } from "../utils/automationLogger.js";
import { launchBrowser, preparePage } from "./browser.service.js";

const CHAT_INPUT_SELECTOR = "#chat-input";
const SEND_BUTTON_SELECTOR = "#send-message-button";
const MESSAGE_INPUT_CONTAINER_SELECTOR =
  '.messageInputContainer, [class*="messageInputContainer"]';

const getDeepThinkButtonState = async (
  page: Page,
): Promise<{ found: boolean; enabled: boolean }> => {
  return page.evaluate((containerSelector) => {
    const container = document.querySelector(containerSelector);

    const button =
      container?.querySelector('button[data-autothink], button[data-autoThink]') ??
      document.querySelector('button[data-autothink], button[data-autoThink]');

    if (!(button instanceof HTMLButtonElement)) {
      return { found: false, enabled: false };
    }

    const autoThink =
      button.getAttribute("data-autothink") ??
      button.getAttribute("data-autoThink");

    return {
      found: true,
      enabled: autoThink?.toLowerCase() === "true",
    };
  }, MESSAGE_INPUT_CONTAINER_SELECTOR);
};

const getWebSearchButtonState = async (
  page: Page,
): Promise<{ found: boolean; enabled: boolean }> => {
  return page.evaluate((containerSelector) => {
    const container = document.querySelector(containerSelector);
    const button = container?.querySelector("button[data-active]");

    if (!(button instanceof HTMLButtonElement)) {
      return { found: false, enabled: false };
    }

    return {
      found: true,
      enabled: button.getAttribute("data-active")?.toLowerCase() === "true",
    };
  }, MESSAGE_INPUT_CONTAINER_SELECTOR);
};

const clickDeepThinkToggle = async (page: Page): Promise<void> => {
  await page.evaluate((containerSelector) => {
    const container = document.querySelector(containerSelector);

    const button =
      container?.querySelector('button[data-autothink="true"], button[data-autoThink="true"]') ??
      document.querySelector('button[data-autothink="true"], button[data-autoThink="true"]');

    if (!(button instanceof HTMLButtonElement)) {
      throw new Error("Deep Think toggle button not found");
    }

    button.scrollIntoView({ block: "center", inline: "center" });
    button.click();
  }, MESSAGE_INPUT_CONTAINER_SELECTOR);
};

const clickWebSearchToggle = async (page: Page): Promise<void> => {
  await page.evaluate((containerSelector) => {
    const container = document.querySelector(containerSelector);
    const button = container?.querySelector('button[data-active="false"]');

    if (!(button instanceof HTMLButtonElement)) {
      throw new Error("Web Search toggle button not found");
    }

    button.scrollIntoView({ block: "center", inline: "center" });
    button.click();
  }, MESSAGE_INPUT_CONTAINER_SELECTOR);
};

let browserInstance: Browser | null = null;
let automationInProgress = false;

const DUMMY_ZAI_RESPONSE = [
  {
    full_name: null,
    role_title: null,
    company_name: null,
    linkedin_url: null,
    website_url: null,
    funding_info: null,
    email: null,
    mobile_number: null,
    facebook_url: null,
    instagram_url: null,
    twitter_url: null,
    location: null,
  },
];

const getHeadlessOption = (): boolean => {
  return process.env.HEADLESS_BROWSER === "true";
};

export const getOrLaunchZaiBrowser = async (): Promise<Browser> => {
  if (browserInstance?.connected) {
    return browserInstance;
  }

  browserInstance = await launchBrowser({ headless: getHeadlessOption() });
  return browserInstance;
};

export const closeZaiBrowser = async (): Promise<void> => {
  if (browserInstance) {
    await browserInstance.close();
    browserInstance = null;
  }
};

const buildCombinedPrompt = (prompt: string, instruction: string): string => {
  const trimmedInstruction = instruction.trim();
  const trimmedPrompt = prompt.trim();

  if (trimmedInstruction && trimmedPrompt) {
    return `${trimmedInstruction}\n\n${trimmedPrompt}`;
  }

  return trimmedPrompt || trimmedInstruction;
};

const waitForChatInput = async (page: Page): Promise<void> => {
  await page.waitForSelector(CHAT_INPUT_SELECTOR, {
    visible: true,
    timeout: 90_000,
  });
};

const disableDeepThinkIfEnabled = async (page: Page): Promise<void> => {
  automationLog.step("Checking Deep Think toggle...");

  const initialState = await getDeepThinkButtonState(page);

  if (!initialState.found || !initialState.enabled) {
    automationLog.step("Deep Think is already disabled.");
    return;
  }

  automationLog.step("Disabling Deep Think...");

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await clickDeepThinkToggle(page);
    await new Promise((resolve) => setTimeout(resolve, 800));

    const state = await getDeepThinkButtonState(page);

    if (!state.enabled) {
      automationLog.step("Deep Think disabled.");
      return;
    }

    automationLog.step(`Deep Think still enabled, retry ${attempt}/3...`);
  }

  throw new AppError("Failed to disable Deep Think toggle.", 500);
};

const enableWebSearchIfDisabled = async (page: Page): Promise<void> => {
  automationLog.step("Checking Web Search toggle...");

  const initialState = await getWebSearchButtonState(page);

  if (!initialState.found || initialState.enabled) {
    automationLog.step("Web Search is already enabled.");
    return;
  }

  automationLog.step("Enabling Web Search...");

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await clickWebSearchToggle(page);
    await new Promise((resolve) => setTimeout(resolve, 800));

    const state = await getWebSearchButtonState(page);

    if (state.enabled) {
      automationLog.step("Web Search enabled.");
      return;
    }

    automationLog.step(`Web Search still disabled, retry ${attempt}/3...`);
  }

  throw new AppError("Failed to enable Web Search toggle.", 500);
};

const startNewZaiChat = async (page: Page): Promise<void> => {
  automationLog.step("Starting a new Z.ai chat...");

  const clicked = await page.evaluate(() => {
    const newChatButton =
      document.querySelector('button[aria-label="New Chat"]') ??
      document.querySelector(".navNewChat");

    if (!(newChatButton instanceof HTMLButtonElement)) {
      return false;
    }

    newChatButton.click();
    return true;
  });

  if (!clicked) {
    automationLog.step("New Chat button not found, continuing on current chat.");
    return;
  }

  await page.waitForSelector(CHAT_INPUT_SELECTOR, {
    visible: true,
    timeout: 30_000,
  });

  await new Promise((resolve) => setTimeout(resolve, 1000));
  automationLog.step("New Z.ai chat is ready.");
};

const prepareZaiComposer = async (page: Page): Promise<void> => {
  await startNewZaiChat(page);
  await disableDeepThinkIfEnabled(page);
  await enableWebSearchIfDisabled(page);
};

const getComposerContentLength = async (page: Page): Promise<number> => {
  return page.evaluate((selector) => {
    const input = document.querySelector(selector);

    if (!(input instanceof HTMLTextAreaElement)) {
      return 0;
    }

    return input.value.trim().length;
  }, CHAT_INPUT_SELECTOR);
};

const isPasteSuccessful = async (
  page: Page,
  text: string,
): Promise<boolean> => {
  return page.evaluate(
    (selector, expectedLength) => {
      const input = document.querySelector(selector);

      if (!(input instanceof HTMLTextAreaElement)) {
        return false;
      }

      const minLength = Math.min(expectedLength, 20);
      return input.value.trim().length >= minLength;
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

    if (!(input instanceof HTMLTextAreaElement)) {
      throw new Error("Chat input not found");
    }

    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, CHAT_INPUT_SELECTOR);
};

const pasteViaDom = async (page: Page, text: string): Promise<void> => {
  await page.evaluate(
    (selector, promptText) => {
      const input = document.querySelector(selector);

      if (!(input instanceof HTMLTextAreaElement)) {
        throw new Error("Chat input not found");
      }

      input.focus();
      input.value = promptText;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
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

const pastePromptIntoInput = async (page: Page, text: string): Promise<void> => {
  automationLog.step("Pasting in Z.ai...");

  await clearChatInput(page);

  if (text.length > 3000) {
    automationLog.step("Using CDP paste for large prompt...");
    await pasteViaCdp(page, text);
  } else {
    await pasteViaDom(page, text);
  }

  if (await isPasteSuccessful(page, text)) {
    automationLog.step("Prompt pasted successfully.");
    return;
  }

  automationLog.step("Retrying paste with fallback method...");
  await clearChatInput(page);

  if (text.length > 3000) {
    await pasteViaDom(page, text);
  } else {
    await pasteViaCdp(page, text);
  }

  const hasContent = (await getComposerContentLength(page)) > 0;

  if (!hasContent) {
    throw new AppError("Failed to paste prompt into Z.ai input.", 500);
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
  const configured = Number(process.env.ZAI_RESPONSE_TIMEOUT_MS ?? 600_000);

  return Number.isNaN(configured) || configured <= 0 ? 600_000 : configured;
};

const getMinStableChecks = (): number => {
  const configured = Number(process.env.ZAI_STABLE_CHECKS ?? 8);

  return Number.isNaN(configured) || configured <= 0 ? 8 : configured;
};

const tryParseJsonCandidate = (text: string): unknown | undefined => {
  const candidate = extractJsonCandidate(text);

  if (!candidate || !isCompleteJsonText(candidate)) {
    return undefined;
  }

  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    return undefined;
  }
};

const normalizeZaiResponseText = (text: string): string => {
  let normalized = text.trim();

  const fencedMatch = normalized.match(/```(?:json)?\s*([\s\S]*?)```/i);

  if (fencedMatch?.[1]?.trim()) {
    normalized = fencedMatch[1].trim();
  }

  normalized = normalized
    .replace(/^(json|javascript|typescript|xml|html|css|python|sql)\s*\r?\n/i, "")
    .replace(/^(json|javascript|typescript)\s*(?=[\[{])/i, "")
    .trim();

  return normalized;
};

const extractJsonCandidate = (text: string): string | undefined => {
  const normalized = normalizeZaiResponseText(text);

  if (!normalized) {
    return undefined;
  }

  if (normalized.startsWith("[") || normalized.startsWith("{")) {
    return normalized;
  }

  const arrayMatch = normalized.match(/\[[\s\S]*\]/);

  if (arrayMatch?.[0]) {
    return arrayMatch[0].trim();
  }

  const objectMatch = normalized.match(/\{[\s\S]*\}/);

  if (objectMatch?.[0]) {
    return objectMatch[0].trim();
  }

  return normalized;
};

const isCompleteJsonText = (text: string): boolean => {
  const candidate = extractJsonCandidate(text);

  if (!candidate) {
    return false;
  }

  const trimmed = candidate.trim();

  if (
    (trimmed.startsWith("[") && !trimmed.endsWith("]")) ||
    (trimmed.startsWith("{") && !trimmed.endsWith("}"))
  ) {
    return false;
  }

  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
};

const hasNonEmptyJsonContent = (parsed: unknown): boolean => {
  if (Array.isArray(parsed)) {
    return parsed.length > 0;
  }

  if (typeof parsed === "object" && parsed !== null) {
    return Object.keys(parsed).length > 0;
  }

  return false;
};

const readZaiJsonFromPage = async (page: Page): Promise<string> => {
  return page.evaluate(() => {
    const normalizeJsonLabel = (text: string): string =>
      text
        .replace(/^(json|javascript|typescript)\s*\r?\n/i, "")
        .replace(/^(json|javascript|typescript)\s*(?=[\[{])/i, "")
        .trim();

    const collectCandidates = (root: Element): string[] => {
      const candidates: string[] = [];

      root.querySelectorAll("pre").forEach((element) => {
        const text = (element.textContent ?? "").trim();

        if (text) {
          candidates.push(text);
        }
      });

      root.querySelectorAll("code").forEach((element) => {
        const text = (element.textContent ?? "").trim();

        if (text.length > 10) {
          candidates.push(text);
        }
      });

      root
        .querySelectorAll('[class*="code"], [class*="Code"], [class*="markdown"]')
        .forEach((element) => {
          const text = (element.textContent ?? "").trim();

          if (text.length > 20) {
            candidates.push(text);
          }
        });

      const prose = root.querySelector(".markdown-prose") ?? root;
      const proseText = normalizeJsonLabel((prose.textContent ?? "").trim());

      if (proseText) {
        candidates.push(proseText);
      }

      return candidates;
    };

    const assistants = Array.from(document.querySelectorAll(".chat-assistant"));

    for (let index = assistants.length - 1; index >= 0; index -= 1) {
      const assistant = assistants[index];

      if (!(assistant instanceof HTMLElement)) {
        continue;
      }

      assistant.scrollIntoView({ block: "center" });

      const candidates = collectCandidates(assistant).sort(
        (left, right) => right.length - left.length,
      );

      for (const candidate of candidates) {
        const normalized = normalizeJsonLabel(candidate);

        if (normalized.startsWith("[") || normalized.startsWith("{")) {
          return normalized;
        }
      }
    }

    const messageBlocks = Array.from(
      document.querySelectorAll('[class*="message-"], [class*="chat-assistant"]'),
    );

    for (let index = messageBlocks.length - 1; index >= 0; index -= 1) {
      const block = messageBlocks[index];

      if (!(block instanceof HTMLElement)) {
        continue;
      }

      const candidates = collectCandidates(block).sort(
        (left, right) => right.length - left.length,
      );

      for (const candidate of candidates) {
        const normalized = normalizeJsonLabel(candidate);

        if (normalized.startsWith("[") || normalized.startsWith("{")) {
          return normalized;
        }
      }
    }

    return "";
  });
};

const getZaiGenerationSnapshot = async (page: Page) => {
  const jsonText = await readZaiJsonFromPage(page);

  const generatingButtonVisible = await page.evaluate(() => {
    const container =
      document.querySelector(".messageInputContainer") ??
      document.querySelector('[class*="messageInputContainer"]');

    const isVisible = (element: Element | null | undefined): boolean => {
      if (!(element instanceof HTMLElement)) {
        return false;
      }

      const style = window.getComputedStyle(element);

      return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        element.offsetParent !== null
      );
    };

    const generatingButtons = [
      container?.querySelector(".relative.size-7 button"),
      container?.querySelector("button.bg-black.rounded-full"),
      container?.querySelector("button.rounded-full.bg-black"),
    ];

    if (generatingButtons.some((button) => isVisible(button))) {
      return true;
    }

    return Array.from(document.querySelectorAll("button")).some((button) => {
      const label = (button.getAttribute("aria-label") ?? "").toLowerCase();
      const buttonText = (button.textContent ?? "").trim().toLowerCase();

      return (
        isVisible(button) &&
        (label.includes("stop") || buttonText === "stop")
      );
    });
  });

  return {
    jsonText,
    generatingButtonVisible,
    generationStopped: !generatingButtonVisible,
  };
};

const isReadyToExtract = (jsonText: string): boolean => {
  const parsed = tryParseJsonCandidate(jsonText);

  return parsed !== undefined && hasNonEmptyJsonContent(parsed);
};

const waitForZaiResponse = async (page: Page): Promise<void> => {
  const timeout = getResponseTimeoutMs();
  const deadline = Date.now() + timeout;
  const requiredStableChecks = getMinStableChecks();

  automationLog.step("Waiting for Z.ai to generate...");

  await page
    .waitForFunction(() => {
      const container =
        document.querySelector(".messageInputContainer") ??
        document.querySelector('[class*="messageInputContainer"]');

      const isVisible = (element: Element | null | undefined): boolean => {
        if (!(element instanceof HTMLElement)) {
          return false;
        }

        const style = window.getComputedStyle(element);

        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          element.offsetParent !== null
        );
      };

      const generatingButtons = [
        container?.querySelector(".relative.size-7 button"),
        container?.querySelector("button.bg-black.rounded-full"),
        container?.querySelector("button.rounded-full.bg-black"),
      ];

      if (generatingButtons.some((button) => isVisible(button))) {
        return true;
      }

      return Array.from(document.querySelectorAll("button")).some((button) => {
        const label = (button.getAttribute("aria-label") ?? "").toLowerCase();
        const buttonText = (button.textContent ?? "").trim().toLowerCase();

        return (
          isVisible(button) &&
          (label.includes("stop") || buttonText === "stop")
        );
      });
    }, { timeout, polling: 500 })
    .then(() => {
      automationLog.step("Generating button appeared.");
    })
    .catch(() => {
      automationLog.step("Generating button not detected, continuing...");
    });

  automationLog.step("Z.ai started generating response.");

  await page.waitForFunction(
    () => {
      const container =
        document.querySelector(".messageInputContainer") ??
        document.querySelector('[class*="messageInputContainer"]');

      const isVisible = (element: Element | null | undefined): boolean => {
        if (!(element instanceof HTMLElement)) {
          return false;
        }

        const style = window.getComputedStyle(element);

        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          element.offsetParent !== null
        );
      };

      const generatingButtons = [
        container?.querySelector(".relative.size-7 button"),
        container?.querySelector("button.bg-black.rounded-full"),
        container?.querySelector("button.rounded-full.bg-black"),
      ];

      if (generatingButtons.some((button) => isVisible(button))) {
        return false;
      }

      const stopVisible = Array.from(document.querySelectorAll("button")).some((button) => {
        const label = (button.getAttribute("aria-label") ?? "").toLowerCase();
        const buttonText = (button.textContent ?? "").trim().toLowerCase();

        return (
          isVisible(button) &&
          (label.includes("stop") || buttonText === "stop")
        );
      });

      return !stopVisible;
    },
    { timeout, polling: 500 },
  );

  automationLog.step("Generating button disappeared.");

  let previousJson = "";
  let stableChecks = 0;
  let lastProgressLogAt = Date.now();

  while (Date.now() < deadline) {
    const snapshot = await getZaiGenerationSnapshot(page);

    if (Date.now() - lastProgressLogAt >= 15_000) {
      automationLog.step(
        `Waiting for JSON... (${snapshot.jsonText.length.toLocaleString()} chars)`,
      );
      lastProgressLogAt = Date.now();
    }

    if (snapshot.generatingButtonVisible) {
      stableChecks = 0;
      previousJson = snapshot.jsonText;
    } else if (
      isReadyToExtract(snapshot.jsonText) &&
      snapshot.jsonText === previousJson
    ) {
      stableChecks += 1;

      if (stableChecks >= requiredStableChecks) {
        automationLog.step(
          "Z.ai finished generating response (generating button is gone).",
        );
        return;
      }
    } else {
      stableChecks = 0;
      previousJson = snapshot.jsonText;
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new AppError("Timed out waiting for Z.ai response.", 504);
};

const extractZaiResponse = async (page: Page): Promise<string> => {
  automationLog.step("Copying response from Z.ai...");

  const response = await readZaiJsonFromPage(page);

  if (!response) {
    throw new AppError(
      "Z.ai response not found. Expected assistant message content.",
      500,
    );
  }

  const cleanedResponse = normalizeZaiResponseText(response);

  automationLog.step(
    `Response copied successfully (${cleanedResponse.length.toLocaleString()} chars).`,
  );

  return cleanedResponse;
};

const tryParseResponseJson = (response: string): unknown => {
  const parsed = tryParseJsonCandidate(response);

  if (parsed === undefined) {
    throw new AppError(
      "Z.ai response is incomplete or invalid. JSON generation may still be in progress or stopped early.",
      500,
    );
  }

  if (!hasNonEmptyJsonContent(parsed)) {
    throw new AppError(
      "Z.ai returned empty JSON ([] or {}). Response generation may have stopped before data was extracted.",
      500,
    );
  }

  return parsed;
};

export interface SendZaiPromptResult {
  chatUrl: string;
  sentAt: string;
  promptLength: number;
  instructionLength: number;
  responseCompletedAt: string;
  response: unknown;
}

const buildDummyZaiPromptResult = (
  prompt: string,
  instruction: string,
): SendZaiPromptResult => {
  const completedAt = new Date().toISOString();

  return {
    chatUrl: zaiChatUrl,
    sentAt: completedAt,
    promptLength: prompt.trim().length,
    instructionLength: instruction.trim().length,
    responseCompletedAt: completedAt,
    response: DUMMY_ZAI_RESPONSE,
  };
};

const shouldReturnDummyZaiResponse = (error: unknown): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = error.message.toLowerCase();
  const statusCode = error instanceof AppError ? error.statusCode : undefined;

  return (
    statusCode === 504 ||
    message.includes("timed out waiting for z.ai response") ||
    message.includes("generation may still be in progress or stopped early") ||
    message.includes("response generation may have stopped") ||
    message.includes("z.ai response not found")
  );
};

export const sendPromptToZai = async (
  prompt: string,
  instruction: string,
): Promise<SendZaiPromptResult> => {
  if (automationInProgress) {
    throw new AppError("Another Z.ai automation request is already running", 409);
  }

  const combinedPrompt = buildCombinedPrompt(prompt, instruction);

  if (!combinedPrompt.trim()) {
    throw new AppError("Prompt or instruction is required.", 400);
  }

  automationInProgress = true;

  let page: Page | null = null;

  automationLog.requestStart(combinedPrompt.length);

  try {
    automationLog.step("Launching browser session...");
    const browser = await getOrLaunchZaiBrowser();
    page = await browser.newPage();
    page.setDefaultTimeout(getProtocolTimeoutMs());

    await preparePage(page);

    automationLog.step(`Opening Z.ai chat: ${zaiChatUrl}`);
    await page.goto(zaiChatUrl, {
      waitUntil: "domcontentloaded",
      timeout: 120_000,
    });

    automationLog.step("Waiting for chat input...");
    await waitForChatInput(page);
    automationLog.step("Chat input is ready.");

    await prepareZaiComposer(page);
    await pastePromptIntoInput(page, combinedPrompt);
    await clickSendButton(page);
    await waitForZaiResponse(page);

    const responseText = await extractZaiResponse(page);
    const response = tryParseResponseJson(responseText);

    automationLog.requestComplete();

    return {
      chatUrl: zaiChatUrl,
      sentAt: new Date().toISOString(),
      promptLength: prompt.trim().length,
      instructionLength: instruction.trim().length,
      responseCompletedAt: new Date().toISOString(),
      response,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    automationLog.requestFailed(message);

    if (shouldReturnDummyZaiResponse(error)) {
      automationLog.step("Returning dummy Z.ai response after generation failure.");
      return buildDummyZaiPromptResult(prompt, instruction);
    }

    throw error;
  } finally {
    if (page) {
      await page.close().catch(() => undefined);
    }

    automationInProgress = false;
  }
};
