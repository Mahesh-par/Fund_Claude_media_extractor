import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFound } from "./middleware/notFound.js";
import routes from "./routes/index.js";

const app = express();

const bodyLimit = process.env.REQUEST_BODY_LIMIT ?? "10mb";

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: bodyLimit }));
app.use(express.urlencoded({ extended: true, limit: bodyLimit }));
app.use(express.text({ type: "text/plain", limit: bodyLimit }));
app.use(morgan(env.isProduction ? "combined" : "dev"));

app.use(routes);

app.use(notFound);
app.use(errorHandler);

export default app;
