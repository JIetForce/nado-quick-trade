import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

type LogLevel = "info" | "warn" | "error";

interface LogRecord {
  ts: string;
  level: LogLevel;
  event: string;
  data?: unknown;
}

const LOG_DIR = path.join(process.cwd(), "logs");
const LOG_FILE = path.join(LOG_DIR, "quick-trade-card.ndjson");

let ensureDirPromise: Promise<void> | null = null;

function jsonReplacer(_key: string, value: unknown) {
  if (value instanceof Error) {
    return serializeError(value);
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  return value;
}

function ensureLogDir() {
  if (!ensureDirPromise) {
    ensureDirPromise = mkdir(LOG_DIR, { recursive: true }).then(() => undefined);
  }

  return ensureDirPromise;
}

export function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }

  if (typeof error === "string") {
    return {
      message: error,
    };
  }

  return {
    message: "Unknown error",
    value: error,
  };
}

async function writeLog(level: LogLevel, event: string, data?: unknown) {
  const record: LogRecord = {
    ts: new Date().toISOString(),
    level,
    event,
    data,
  };
  const line = `${JSON.stringify(record, jsonReplacer)}\n`;
  const consoleMethod =
    level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  const consolePayload =
    data === undefined ? "" : ` ${JSON.stringify(data, jsonReplacer)}`;

  consoleMethod(`[quick-trade-card] ${event}${consolePayload}`);

  try {
    await ensureLogDir();
    await appendFile(LOG_FILE, line, "utf8");
  } catch (logError) {
    console.error("[quick-trade-card] log_write_failed", serializeError(logError));
  }
}

export function logInfo(event: string, data?: unknown) {
  return writeLog("info", event, data);
}

export function logWarn(event: string, data?: unknown) {
  return writeLog("warn", event, data);
}

export function logError(event: string, data?: unknown) {
  return writeLog("error", event, data);
}

export function getLogFilePath() {
  return LOG_FILE;
}
