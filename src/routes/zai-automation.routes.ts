import { Router } from "express";
import {
  getZaiAutomationStatus,
  runZaiAutomation,
} from "../controllers/zai-automation.controller.js";

const zaiAutomationRouter = Router();

zaiAutomationRouter.get("/", getZaiAutomationStatus);
zaiAutomationRouter.post("/", runZaiAutomation);

export default zaiAutomationRouter;
