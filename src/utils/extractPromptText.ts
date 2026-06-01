import type { Request } from "express";

export const extractPromptText = (req: Request): string => {
  if (typeof req.body === "string") {
    return req.body;
  }

  if (typeof req.body?.text === "string") {
    return req.body.text;
  }

  if (typeof req.body?.prompt === "string") {
    return req.body.prompt;
  }

  return "";
};
