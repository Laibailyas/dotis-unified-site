// Local review only. Never mounts the database or backend directory as web content.
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { createServer, request } from "node:http";
import { DatabaseSync } from "node:sqlite";
const DB = resolve("review.sqlite");
if (process.argv[2] === "month") {
  if (!existsSync(DB)) throw Error("Start the reviewer first");
  const db = new DatabaseSync(DB);
  const uid = process.argv[3];
  if (!uid || !db.prepare("select 1 from choices where uid=?").get(uid))
    throw Error("Select at least one cause first");
  const month = new Date();
  month.setUTCDate(1);
  month.setUTCMonth(month.getUTCMonth() - 1);
  const m = month.toISOString().slice(0, 7);
  db.exec("begin immediate");
  if (db.prepare("select 1 from closed where month=?").get(m))
    throw Error("Review month already closed");
  const device = randomBytes(24).toString("hex");
  db.prepare("insert into devices values(?,?,null,0,null)").run(device, uid);
  db.prepare("insert into usage values(?,?,?,?,?)").run(device, "local-review", m, 0, 101);
  db.exec("commit");
  db.close();
  execFileSync(process.execPath, ["backend/api.mjs", "settle"], { env: { ...process.env, DB } });
  console.log("Review month allocated. Refresh Donations & Proof.");
  process.exit();
}
const env = {
  ...process.env,
  DB,
  PORT: "18788",
  ALLOW_TEST_USAGE: "no",
  ADMIN_EMAIL: "admin@dotis.ai",
};
if (!existsSync(DB)) {
  const password = randomBytes(18).toString("hex");
  execFileSync(process.execPath, ["backend/api.mjs", "init"], {
    env: { ...env, ADMIN_PASSWORD: password },
  });
  console.log("Save local admin credentials now: admin@dotis.ai", password);
}
execFileSync(process.execPath, ["backend/api.mjs", "import"], { env, stdio: "inherit" });
const cwd = resolve(".amplify-hosting/compute/default");
const api = spawn(process.execPath, ["backend/api.mjs"], { env, stdio: "inherit" });
const ssr = spawn(process.execPath, ["server.js"], { cwd, stdio: "inherit" });
process.on("exit", () => {
  api.kill();
  ssr.kill();
});
process.on("SIGINT", () => process.exit());
for (const child of [api, ssr]) child.on("exit", () => process.exit(1));
const root = resolve(".amplify-hosting/static");
createServer((req, res) => {
  const path = resolve(root, "." + new URL(req.url, "http://localhost").pathname);
  if (path.startsWith(root + sep) && existsSync(path) && statSync(path).isFile()) {
    res.setHeader(
      "Content-Type",
      {
        html: "text/html; charset=utf-8",
        js: "text/javascript",
        css: "text/css",
        ttf: "font/ttf",
        png: "image/png",
        webp: "image/webp",
        jpg: "image/jpeg",
        svg: "image/svg+xml",
      }[path.split(".").pop()] || "application/octet-stream",
    );
    return res.end(readFileSync(path));
  }
  const upstream = request(
    { hostname: "127.0.0.1", port: 3000, path: req.url, method: req.method, headers: req.headers },
    (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    },
  );
  upstream.on("error", () => {
    res.writeHead(503);
    res.end("Starting up");
  });
  req.pipe(upstream);
}).listen(4173, "127.0.0.1", () =>
  console.log("Open http://127.0.0.1:4173/admin and http://127.0.0.1:4173/dashboard"),
);
