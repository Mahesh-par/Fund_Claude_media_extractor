import app from "./app.js";
import { connectDatabase } from "./config/database.js";
import { env } from "./config/env.js";

const getServerTimeoutMs = (): number => {
  const configured = Number(process.env.SERVER_REQUEST_TIMEOUT_MS ?? 900_000);

  return Number.isNaN(configured) || configured <= 0 ? 900_000 : configured;
};

const startServer = async (): Promise<void> => {
  try {
    await connectDatabase();

    const server = app.listen(env.port, () => {
      console.log(`Server running on port ${env.port} in ${env.nodeEnv} mode`);
    });

    const timeoutMs = getServerTimeoutMs();
    server.requestTimeout = timeoutMs;
    server.headersTimeout = timeoutMs + 60_000;
    server.keepAliveTimeout = 120_000;

    server.on("timeout", (socket) => {
      socket.destroy();
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

startServer();
