import dotenv from "dotenv";

dotenv.config();

interface EnvConfig {
  port: number;
  mongoUri: string;
  nodeEnv: string;
  isProduction: boolean;
}

const getRequiredEnv = (key: string): string => {
  const value = process.env[key];

  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }

  return value;
};

const parsePort = (value: string): number => {
  const port = Number.parseInt(value, 10);

  if (Number.isNaN(port) || port <= 0) {
    throw new Error(`Invalid PORT value: ${value}`);
  }

  return port;
};

export const env: EnvConfig = {
  port: parsePort(process.env.PORT ?? "8686"),
  mongoUri: getRequiredEnv("MONGO_URI"),
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProduction: (process.env.NODE_ENV ?? "development") === "production",
};
