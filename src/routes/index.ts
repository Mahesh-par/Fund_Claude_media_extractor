import { Router } from "express";
import claudeAutomationRouter from "./claude-automation.routes.js";
import healthRouter from "./health.routes.js";

const router = Router();

router.use("/health", healthRouter);
router.use("/claude-automation", claudeAutomationRouter);

export default router;
