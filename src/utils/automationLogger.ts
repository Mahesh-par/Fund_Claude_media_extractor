const IST_TIMEZONE = "Asia/Kolkata";

const formatIndianTimestamp = (date = new Date()): string => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const day = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    day: "numeric",
  }).format(date);

  const month = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    month: "numeric",
  }).format(date);

  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";

  return `[ ${hour}:${minute} --- ${day}/${month} ]`;
};

const prefix = (): string => formatIndianTimestamp();

export const automationLog = {
  step: (message: string): void => {
    console.log(`${prefix()} ${message}`);
  },

  requestStart: (promptLength: number): void => {
    console.log("");
    console.log(
      `New request -----> ${prefix()} (${promptLength.toLocaleString()} chars)`,
    );
  },

  requestComplete: (): void => {
    console.log(`Request completed -----> ${prefix()}`);
    console.log("");
  },

  requestFailed: (message: string): void => {
    console.error(`Request failed -----> ${prefix()} ${message}`);
    console.log("");
  },
};
