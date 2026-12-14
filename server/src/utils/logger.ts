function log(level: string, message: string, meta?: unknown) {
  if (level === "debug" && process.env.NODE_ENV === "production") return;
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    message,
    meta: meta instanceof Error ? meta.message : meta,
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
export const logger = {
  info: log.bind(null, "info"),
  warn: log.bind(null, "warn"),
  error: log.bind(null, "error"),
  debug: log.bind(null, "debug"),
};
