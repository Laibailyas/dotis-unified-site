import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
const dir = mkdtempSync(tmpdir() + "/dotis-"),
  password = randomUUID();
const env = {
  ...process.env,
  ADMIN_EMAIL: "admin",
  ALLOW_TEST_USAGE: "yes",
  ADMIN_PASSWORD: password,
  DB: dir + "/test.db",
  PORT: "18987",
};
execFileSync(process.execPath, ["backend/api.mjs", "init"], { env });
const server = spawn(process.execPath, ["backend/api.mjs"], { env, stdio: "inherit" });
try {
  await new Promise((r) => setTimeout(r, 700));
  async function api(path, key = "", data = {}, code = 200) {
    const r = await fetch("http://127.0.0.1:18987/api/" + path, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + key },
      body: JSON.stringify(data),
    });
    const j = await r.json();
    assert.equal(r.status, code, path + JSON.stringify(j));
    return j;
  }
  const a = (await api("login", "", { uid: "admin", password })).token;
  function createTestIdentifier(uid) {
    const identifier = randomUUID();
    const db = new DatabaseSync(env.DB);
    db.prepare("insert into identifiers values(?,?)").run(
      createHash("sha256").update(identifier).digest("hex"),
      uid,
    );
    db.close();
    return identifier;
  }
  async function client() {
    const { invite } = await api("invite", a);
    const { uid, secret } = await api("enroll", "", { invite, password });
    await api("enroll", "", { invite, password }, 403);
    const identifier = createTestIdentifier(uid);
    return { secret, identifier, user: (await api("login", "", { identifier })).token };
  }
  const { secret, identifier, user } = await client(),
    second = await client(),
    other = second.user;
  await api("login", "", { uid: (await api("state", user)).uid, password }, 401);
  assert.equal((await api("login", "", { identifier })).admin, 0);
  const usage = { event: "a", bytes: 100, points: 11, sharing: true };
  const device = (await api("state", user)).devices[0].device;
  await api("usage", secret, usage, 403);
  await api("consent", other, { device, enabled: true }, 403);
  await api("consent", a, { device, enabled: true });
  await api("usage", secret, usage, 403);
  await api("consent", user, { device, enabled: true });
  await api("consent", a, { device, enabled: false });
  await api("usage", secret, usage, 403);
  await api("consent", a, { device, enabled: true });
  await api("usage", secret, usage);
  assert.equal((await api("state", user)).trend[0].points, 11);
  await api("consent", user, { device, enabled: false });
  await api("usage", secret, { ...usage, event: "next" }, 403);
  await api("consent", user, { device, enabled: true });
  assert((await api("usage", secret, usage)).duplicate);
  assert.equal((await api("state", user)).devices[0].points, 11);
  let parent;
  const items = [];
  for (const kind of ["charity", "charity", "campaign"]) {
    const { id, applicationRef } = await api("submit", user, { kind, goal:100, name: kind, details: "details", parent });
    assert.match(id, kind === "charity" ? /^CS-\d{3}$/ : /^CA-\d{3}$/);
    assert.equal(applicationRef, id);
    assert((await api("state", a)).items.some((i) => i.id === id));
    await api("public", "", { id }, 404);
    await api("review", user, { id, state: "approved" }, 403);
    const approved = await api("review", a, { id, state: "approved" });
    assert.match(approved.id, kind === "charity" ? /^CH-\d{3}$/ : /^CP-\d{3}$/);
    assert.equal(approved.applicationRef, applicationRef);
    if (kind === "charity") {
      parent = approved.id;
      items.push(approved.id);
    } else assert.equal((await api("public", "", { id: approved.id })).name, kind);
  }
  await api("choose", user, { items });
  const db = new DatabaseSync(env.DB);
  db.exec("update usage set month='2020-01'");
  db.close();
  const rows = (await api("state", user)).allocations;
  assert.deepEqual(rows.map((r) => r.points).sort(), [5, 6]);
  const { month, charity } = rows[0],
    pdf = Buffer.from("%PDF-1.4 test").toString("base64");
  await api("request", user, { month, charity });
  await api("request", a, { month, charity });
  assert.equal((await api("state", user)).requests[0].status, "Reviewing");
  await api("proof", user, { month, charity, pdf }, 403);
  await api("proof", a, { month, charity, pdf });
  assert.equal((await api("proof", user, { month, charity })).pdf, pdf);
  await api("proof", other, { month, charity }, 403);
  const messages = (await api("inbox", user)).messages;
  assert(messages.some((m) => m.message.includes("proof available")));
  assert((await api("inbox", user, { read: messages[0].n })).messages.every((m) => m.seen));
  assert(!(await api("inbox", other)).messages.some((m) => m.message.includes("proof available")));
  await api("logout", user);
  await api("state", user, {}, 401);
  const invite = (await api("invite", a)).invite;
  const { uid } = await api("activate", "", { invite, password });
  let accountIdentifier = createTestIdentifier(uid);
  const auth = async () => (await api("login", "", { identifier: accountIdentifier })).token;
  const t = await auth();
  const website = await api("landing", "", {
    charityName: "Good",
    category: "Education",
    region: "UK",
    name: "Jane",
    email: "test@example.org",
    terms: true,
  });
  assert((await api("state", a)).items.find((i) => i.id === website.id));
  await api("review", a, { id: website.id, state: "rejected", reason: "incomplete" });
  assert(!(await api("state", t)).items.find((i) => i.id === website.id));
  await api("profile", t, { name: "Test", email: "user@example.org" },400);
  await api("profile",t,{name:"Test",email:""});
  await api("category", a, { name: "Food" });
  await api("category", t, { name: "Other" }, 403);
  await api("security",t,{current:password},403); const { code } = await api("security", t, { current: accountIdentifier });
  const next = randomUUID();
  const recovered=await api("recover","",{identify:true,code}); await api("login","",{identifier:accountIdentifier},401); accountIdentifier=recovered.identifier;
  await api("recover", "", { uid, code, password: next }, 403);
  await api("state", t, {}, 401);
  const fresh = await auth();
  await api("block", a, { uid, blocked: true });
  await api("state", fresh, {}, 401);
  await api("login", "", { uid, password: next }, 401);
  await api("block", a, { uid, blocked: false });
  await auth();
  console.log("PASS");
} finally {
  server.kill();
  rmSync(dir, { recursive: true });
}
