import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";

interface ErrorResponse {
  success: false;
  message: string;
  stack?: string;
}

const handleMongooseError = (error: Error): AppError => {
  if (error instanceof mongoose.Error.ValidationError) {
    const messages = Object.values(error.errors).map((item) => item.message);
    return new AppError(messages.join(", "), 400);
  }

  if (error instanceof mongoose.Error.CastError) {
    return new AppError(`Invalid ${error.path}: ${error.value}`, 400);
  }

  return new AppError("Database error", 500);
};

export const errorHandler = (
  error: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  let appError =
    error instanceof AppError ? error : handleMongooseError(error);

  if (!(error instanceof AppError) && !(error instanceof mongoose.Error)) {
    appError = new AppError(error.message || "Internal server error", 500);
  }

  const response: ErrorResponse = {
    success: false,
    message: appError.message,
  };

  if (!env.isProduction) {
    response.stack = error.stack;
  }

  console.error(`[Error] ${appError.statusCode} - ${appError.message}`);

  res.status(appError.statusCode).json(response);
};
