import type { Request, Response } from "express";
import { AppError } from "../utils/AppError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { extractPromptText } from "../utils/extractPromptText.js";
import { sendPromptToClaude } from "../services/claude-automation.service.js";
import { getSessionStatus } from "../services/session.service.js";

export const getClaudeAutomationStatus = asyncHandler(
  async (_req: Request, res: Response) => {
    const session = getSessionStatus();

    res.status(200).json({
      success: true,
      message: session.ready
        ? "Chrome session is ready for Claude automation"
        : "Chrome session not found. Run npm run login first.",
      data: session,
    });
  },
);

export const runClaudeAutomation = asyncHandler(
  async (req: Request, res: Response) => {
    const session = getSessionStatus();

    if (!session.ready) {
      throw new AppError(
        "Chrome session not ready. Run npm run login before automation.",
        401,
      );
    }

    const text = extractPromptText(req);

    if (!text.trim()) {
      throw new AppError(
        'Send long text using JSON {"text":"..."}, form field text=..., or raw text/plain body.',
        400,
      );
    }

    const result = await sendPromptToClaude(text);

    res.status(200).json({
      success: true,
      message: "Claude response generated and extracted successfully.",
      data: result,
    });
  },
);
