import type { Request, Response } from "express";
import { AppError } from "../utils/AppError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendPromptToZai } from "../services/zai-automation.service.js";
import { getSessionStatus } from "../services/session.service.js";

const getRouteTimeoutMs = (): number => {
  const configured = Number(process.env.ZAI_RESPONSE_TIMEOUT_MS ?? 600_000);

  return Number.isNaN(configured) || configured <= 0 ? 600_000 : configured;
};

const extractZaiInputs = (
  req: Request,
): { prompt: string; instruction: string } => {
  if (typeof req.body === "string") {
    return { prompt: req.body, instruction: "" };
  }

  const prompt =
    typeof req.body?.prompt === "string"
      ? req.body.prompt
      : typeof req.body?.Prompt === "string"
        ? req.body.Prompt
        : "";

  const instruction =
    typeof req.body?.instruction === "string"
      ? req.body.instruction
      : typeof req.body?.Instruction === "string"
        ? req.body.Instruction
        : typeof req.body?.instraction === "string"
          ? req.body.instraction
          : "";

  return { prompt, instruction };
};

export const getZaiAutomationStatus = asyncHandler(
  async (_req: Request, res: Response) => {
    const session = getSessionStatus();

    res.status(200).json({
      success: true,
      message: session.ready
        ? "Chrome session is ready for Z.ai automation"
        : "Chrome session not found. Run npm run login first.",
      data: session,
    });
  },
);

export const runZaiAutomation = asyncHandler(
  async (req: Request, res: Response) => {
    const routeTimeoutMs = getRouteTimeoutMs() + 120_000;

    req.setTimeout(routeTimeoutMs);
    res.setTimeout(routeTimeoutMs);

    const session = getSessionStatus();

    if (!session.ready) {
      throw new AppError(
        "Chrome session not ready. Run npm run login before automation.",
        401,
      );
    }

    const { prompt, instruction } = extractZaiInputs(req);

    if (!prompt.trim() && !instruction.trim()) {
      throw new AppError(
        'Send JSON with "prompt" and "instruction" fields, or at least one of them.',
        400,
      );
    }

    const result = await sendPromptToZai(prompt, instruction);

    res.status(200).json({
      success: true,
      message: "Z.ai response generated and extracted successfully.",
      data: result,
    });
  },
);
