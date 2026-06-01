import { Router } from "express";
import {
  getClaudeAutomationStatus,
  runClaudeAutomation,
} from "../controllers/claude-automation.controller.js";

const claudeAutomationRouter = Router();

claudeAutomationRouter.get("/", getClaudeAutomationStatus);
claudeAutomationRouter.post("/", runClaudeAutomation);

export default claudeAutomationRouter;
