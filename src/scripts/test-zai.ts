import { sendPromptToZai } from "../services/zai-automation.service.js";
import { saveSessionMeta } from "../services/session.service.js";

saveSessionMeta({
  isLoggedIn: true,
  lastSavedAt: new Date().toISOString(),
  note: "Temporary session for Z.ai smoke test",
});

const result = await sendPromptToZai(
  'Return only this JSON: {"status":"ok","source":"zai"}',
  "Follow the prompt exactly.",
);

console.log(JSON.stringify(result, null, 2));
