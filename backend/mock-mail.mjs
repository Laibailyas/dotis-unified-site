import { appendFileSync, writeFileSync } from "node:fs";

global.fetch = async (url, options = {}) => {
  if (String(url) !== "https://api.resend.com/emails") throw new Error("Unexpected test request");
  const message = JSON.parse(options.body || "{}");
  appendFileSync(process.env.TEST_MAIL_LOG_FILE, JSON.stringify(message) + "\n");
  const code = String(message.text || "").match(/\b\d{6}\b/)?.[0];
  if (code) writeFileSync(process.env.TEST_MAIL_CODE_FILE, code);
  return { ok: true, status: 200 };
};
