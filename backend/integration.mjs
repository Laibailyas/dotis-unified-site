import { spawn, execFileSync } from "node:child_process";
import { readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
const dir = mkdtempSync(tmpdir() + "/dotis-"),
  password = randomUUID();
const env = {
  ...process.env,
  ADMIN_EMAIL: "admin",
  ADMIN_PASSWORD: password,
  DB: dir + "/review.sqlite",
  PORT: process.env.DOTIS_TEST_PORT || "18788",
  TEST_MAIL_CODE_FILE: dir + "/mail-code",
  TEST_MAIL_LOG_FILE: dir + "/sent-mails.jsonl",
};
const publicCampaignRenderer = readFileSync("public/ui.js", "utf8");
assert.match(publicCampaignRenderer, /typeof i\.cover === "string"/);
assert.doesNotMatch(publicCampaignRenderer, /animal-rescue-cover|school-kits-cover|flood-relief-cover|community-meals-cover/);
execFileSync(process.execPath, ["backend/api.mjs", "init"], { env });
const startApi = () => spawn(process.execPath, ["--import", "./backend/mock-mail.mjs", "backend/api.mjs"], {
  env: { ...env, RESEND_API_KEY: randomUUID(), DOTIS_FROM: "Dotis <noreply@test.example.org>" },
  stdio: "inherit",
});
const sentMail = () =>
  existsSync(env.TEST_MAIL_LOG_FILE)
    ? readFileSync(env.TEST_MAIL_LOG_FILE, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
    : [];
async function waitForMail(predicate) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const found = sentMail().find(predicate);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail("Expected test email was not sent");
}
let api=startApi();
const proxy = (await import("../.amplify-hosting/compute/default/_ssr/ssr.mjs")).default;
try {
  await new Promise((r) => setTimeout(r, 1100));
  const jar = {};
  async function call(role, path, data = {}, status = 200) {
    const request = new Request("http://dotis.test/api/" + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-dotis-panel": role,
        cookie: jar[role] || "",
      },
      body: JSON.stringify(data),
    });
    const r = path === "landing"
      ? await fetch(`http://127.0.0.1:${env.PORT}/api/${path}`, request)
      : await proxy.fetch(request, {}, {});
    const raw = await r.text();
    let j;
    try { j = JSON.parse(raw); }
    catch { assert.fail(`${path} returned non-JSON (${r.status} ${r.headers.get("content-type")}): ${raw.slice(0, 220)}`); }
    assert.equal(r.status, status, path + " " + j.error);
    if (path === "login") {
      assert(!j.token);
      const cookie = r.headers.get("set-cookie");
      assert.match(cookie, /HttpOnly/i);
      jar[role] = cookie.split(";")[0];
    }
    return j;
  }
  const a = (...args) => call("admin", ...args),
    u = (...args) => call("user", ...args);
  await a("login", { uid: "admin", password });
  const emptyState = await a("state");
  assert.equal(emptyState.items.length, 0, "New production-style databases must not contain seeded campaigns or charities");
  const emptyDb = new DatabaseSync(env.DB);
  assert.equal(emptyDb.prepare("select count(*) n from allocations").get().n, 0, "New production-style databases must not contain seeded contributions");
  emptyDb.close();
  assert.equal(emptyState.users.length, 0, "New production-style databases must not contain seeded users");
  const { invite } = await a("invite");
  let { identifier } = await u("activate", { invite });
  await u("login", { identifier });
  const storedSettings = { enabled: true, campaigns: false, donations: true, proof: false, digest: true };
  const storedLocale = { language: "de-DE", zone: "Europe/Berlin" };
  await u("personal", { k: "settings", v: storedSettings });
  await u("personal", { k: "locale", v: storedLocale });
  await u("personal", { k: "locale", v: { language: "fr-FR", zone: "Europe/Berlin" } }, 400);
  await u("personal", { k: "locale", v: { language: "de-DE", zone: "Mars/Olympus" } }, 400);
  const email='qa@example.org';
  await u("personal", { k: "alerts", v: { inApp: true, email: true } });
  assert.equal((await u("state")).personal.alerts.email, false);
  await u('email-send',{email});
  await u('email-send',{email},429);
  const code=readFileSync(env.TEST_MAIL_CODE_FILE,'utf8');
  assert.equal((await u('email-confirm',{email,code:'000000'})).verified,false);
  assert.equal((await u('email-confirm',{email,code})).verified,true);
  await u('email-confirm',{email,code},400);
  assert.equal((await u('state')).profile.verified,1);
  await u("personal", { k: "alerts", v: { inApp: true, email: true } });
  let parent, campaignId;
  for (const kind of ["charity", "campaign"]) {
    const { id, applicationRef } = await u("submit", {
      kind,
      name: "Fresh " + kind,
      goal: 100,
      details: "New submission",
      parent,
    });
    assert.match(id, kind === "charity" ? /^CS-\d{3}$/ : /^CA-\d{3}$/);
    assert.equal(applicationRef, id);
    assert((await a("state")).items.some((i) => i.id === id));
    await call("public", "public", { id }, 404);
    if (kind === "campaign") {
      await u("personal", { k: "alerts", v: { inApp: true, email: false } });
    }
    const approved = await a("review", { id, state: "approved" });
    assert.match(approved.id, kind === "charity" ? /^CH-\d{3}$/ : /^CP-\d{3}$/);
    assert.equal(approved.applicationRef, applicationRef);
    if (kind === "charity") {
      parent = approved.id;
      const mail = await waitForMail((item) => item.to?.[0] === email && item.text?.includes("Fresh charity · approved"));
      assert.equal(mail.subject, "A new update from Dotis");
    } else {
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert.equal(sentMail().filter((item) => item.text?.includes("Fresh campaign · approved")).length, 0);
    }
    if (kind === "campaign") {
      campaignId = approved.id;
      assert.equal((await call("public", "public", { id: approved.id })).name, "Fresh campaign");
    }
  }
  const reportingMonth = new Date().toISOString().slice(0, 7);
  const reportingUser = await u("state");
  const historyDb = new DatabaseSync(env.DB);
  historyDb.prepare("insert into allocations values(?,?,?,?,?)").run(reportingUser.uid, reportingMonth, campaignId, parent, 37);
  historyDb.close();
  const historyCampaign = (await u("state")).items.find(item => item.id === campaignId);
  assert.deepEqual(historyCampaign.reportHistory.months, [reportingMonth]);
  assert.deepEqual(historyCampaign.reportHistory.points, [37]);
  assert.deepEqual(historyCampaign.reportHistory.participants, [1]);
  const savedRecipients = [{ type: "charity", id: parent, name: "Fresh charity", savedAt: new Date().toISOString() }];
  await u("personal", { k: "saved", v: savedRecipients });
  assert.deepEqual((await u("state")).personal.saved, savedRecipients);
  const countryResult = await call("public", "landing", {
    name: "QA User", email: "qa@example.org", charityName: "Homepage country check", category: "Other", country: "Africa", message: "Country validation",
  }, 400);
  assert.match(countryResult.error, /country|region/i);
  const landing = await call("public", "landing", {
    name: "QA User", email: "qa@example.org", charityName: "Homepage country check", category: "Other", country: "Kenya", message: "Country validation",
  });
  const landingRecord = (await a("state")).items.find(item => item.id === landing.id);
  assert.equal(landingRecord.country, "Kenya");
  const rejectedCharity = await u("submit", { kind: "charity", name: "Rejected charity option check", details: "Should not be eligible" });
  await a("lifecycle", { id: rejectedCharity.id, action: "Rejected", reason: "Rejected charity eligibility test" });
  await u("submit", { kind: "campaign", name: "Rejected charity campaign check", goal: 100, details: "Should fail", parent: rejectedCharity.id }, 400);
  const reasonSubmission = await u("submit", { kind: "charity", name: "Audit reason check", details: "A review reason must be stored" });
  await a("lifecycle", { id: reasonSubmission.id, action: "Under review", reason: "QA lifecycle reason persistence" });
  const auditDb = new DatabaseSync(env.DB);
  assert.equal(auditDb.prepare("select reason from audit where uid='admin' and event='Under review' and subject=? order by stamp desc limit 1").get(reasonSubmission.id).reason, "QA lifecycle reason persistence");
  auditDb.close();
  await u("choose",{items:[parent]});
  const before=await u("state");
  assert.equal(before.choices.length,1);
  assert(before.messages.some(m=>!m.seen));
  await u("inbox",{ids:before.messages.map(m=>m.n)});
  await u("logout");
  await u("login",{identifier});
  const after=await u("state");
  assert.deepEqual(after.choices,before.choices);
  assert.deepEqual(after.personal.saved,savedRecipients);
  assert.deepEqual(after.personal.settings,storedSettings);
  assert.deepEqual(after.personal.locale,storedLocale);
  assert(after.messages.every(m=>m.seen));
  const db=new DatabaseSync(env.DB),legacyPending="a".repeat(48),legacyApproved="b".repeat(48),legacyRejected="c".repeat(48);
  const unusedRef=(prefix,column)=>{for(let number=0;number<1000;number++){const value=prefix+"-"+String(number).padStart(3,"0");if(!db.prepare("select 1 from items where id=? or application_ref=?").get(value,value))return value}throw new Error("No test reference available")};
  const rejectedEntityId=unusedRef("CP","id"),rejectedEntityApplicationRef=unusedRef("CA","application_ref");
  const seededRecordId=unusedRef("CA","id"),seededRecordApplicationRef=unusedRef("CA","application_ref");
  db.prepare("insert into profiles(uid,name,email) values(?,?,?)").run("USR-1042","Seeded QA user","seeded-qa@example.invalid");
  db.prepare("insert into users values(?,?,?,0)").run("USR-1042","qa-salt",Buffer.from("not-a-password-hash"));
  db.prepare("insert into devices values(?,?,null,1,current_timestamp)").run("seed-device", "USR-1042");
  db.prepare("insert into deviceinfo values(?,?,?)").run("seed-device","QA device","");
  db.prepare("insert into permission(device,allowed) values(?,1)").run("seed-device");
  db.prepare("insert into items(id,uid,kind,name,details,parent,state,created,application_ref) values(?,?, 'campaign', ?, ?, null, 'approved', current_timestamp, ?)").run(seededRecordId,"USR-1042","School Kits for Kisumu","Seeded QA fixture",seededRecordApplicationRef);
  db.prepare("insert into info(id,category,location,website,goal,contact,reason,city,country) values(?, 'Education', 'Kisumu, Kenya', '', 2500, '', null, 'Kisumu', 'Kenya')").run(seededRecordId);
  db.prepare("insert into baseline values(?,0,0,null,null)").run(seededRecordId);
  db.prepare("insert into allocations values(?,?,?,?,?)").run("USR-1042",reportingMonth,seededRecordId,parent,25);
  db.prepare("insert into priorrefs values(?,?,?,?,?,?)").run("USR-1042",reportingMonth,seededRecordId,"DON-2026-0001",new Date().toISOString().slice(0,10),"");
  db.prepare("insert into notices(uid,message) values(?,?)").run("USR-1042","Seeded QA notice");
  db.prepare("insert into notification_mail(notice) values(last_insert_rowid())");
  db.prepare("insert into audit(uid,event,subject,reason) values(?,?,?,?)").run("USR-1042","Seeded QA edit",seededRecordId+" Previous reason","Seeded QA reason");
  db.prepare("insert into snapshot values(?,?,?,?)").run(new Date().toISOString().slice(0,10),JSON.stringify({seed:"dotis-consistent-preview-v2"}),1,25);
  for(const [legacyId,name,state,kind] of [[legacyPending,"Legacy pending charity","pending","charity"],[legacyApproved,"Legacy approved charity","approved","charity"],[legacyRejected,"Legacy rejected application","rejected","charity"]]){
    db.prepare("insert into items(id,uid,kind,name,details,parent,state,created) values(?,?,?,?,?,null,?,current_timestamp)").run(legacyId,after.uid,kind,name,"Imported before short IDs",state);
    db.prepare("insert into info(id,category,location,website,goal,contact,reason) values(?, 'Other', 'Pakistan', '', 0, '', null)").run(legacyId);
    db.prepare("insert into baseline values(?,0,0,null,null)").run(legacyId);
    db.prepare("insert into audit(uid,event,subject,stamp) values(?,?,?,current_timestamp)").run(after.uid,"Legacy ID migration check",legacyId);
  }
  db.prepare("insert into items(id,uid,kind,name,details,parent,state,created,application_ref) values(?,?, 'campaign', ?, ?, ?, 'rejected', current_timestamp, ?)").run(rejectedEntityId,after.uid,"Rejected campaign entity","Previously approved campaign",parent,rejectedEntityApplicationRef);
  const mismatchedCharityId=unusedRef("CH","id"),mismatchedCharityApplicationRef=unusedRef("CS","application_ref");
  const mismatchedCampaignId=unusedRef("CP","id"),mismatchedCampaignApplicationRef=unusedRef("CA","application_ref");
  const approvedApplicationId=unusedRef("CA","id");
  for(const [recordId,kind,name,state,applicationRef,parentId] of [
    [mismatchedCharityId,"charity","Mismatched pending charity","pending",mismatchedCharityApplicationRef,null],
    [mismatchedCampaignId,"campaign","Mismatched pending campaign","pending",mismatchedCampaignApplicationRef,parent],
    ["CP-FLOOD","campaign","Legacy malformed pending campaign","pending",null,parent],
    [approvedApplicationId,"campaign","Legacy approved application ID","approved",null,parent],
  ]){
    db.prepare("insert into items(id,uid,kind,name,details,parent,state,created,application_ref) values(?,?,?,?,?,?,?,current_timestamp,?)").run(recordId,after.uid,kind,name,"Reference migration check",parentId,state,applicationRef);
    db.prepare("insert into info(id,category,location,website,goal,contact,reason) values(?, 'Other', 'Pakistan', '', 0, '', null)").run(recordId);
    db.prepare("insert into baseline values(?,0,0,null,null)").run(recordId);
  }
  db.close();
  const purgeOutput=execFileSync(process.execPath,["backend/purge-seeded-records.mjs","--apply"],{env:{...env,DB:env.DB},encoding:"utf8"});
  assert.match(purgeOutput,/School Kits for Kisumu/);
  assert.match(purgeOutput,/Seed users matched in database: 1\/9/);
  const purgeDb=new DatabaseSync(env.DB);
  assert.equal(purgeDb.prepare("select count(*) n from users where uid='USR-1042'").get().n,0);
  assert.equal(purgeDb.prepare("select count(*) n from items where name='School Kits for Kisumu'").get().n,0);
  assert.equal(purgeDb.prepare("select count(*) n from allocations where item=?").get(seededRecordId).n,0);
  assert.equal(purgeDb.prepare("select count(*) n from snapshot where stats like '%dotis-consistent-preview-v2%'").get().n,0);
  purgeDb.close();
  const secondPurgeOutput=execFileSync(process.execPath,["backend/purge-seeded-records.mjs"],{env:{...env,DB:env.DB},encoding:"utf8"});
  assert.match(secondPurgeOutput,/Seed users matched in database: 0\/9/);
  assert.match(secondPurgeOutput,/Seeded charity\/campaign records matched: 0/);
  await new Promise(resolve=>{api.once("exit",resolve);api.kill()});
  api=startApi();
  await new Promise(resolve=>setTimeout(resolve,850));
  const restored=await u("state");
  assert.deepEqual(restored.choices,before.choices);
  assert(restored.messages.every(m=>m.seen));
  assert.equal(restored.profile.verified,1);
  const migratedPending=restored.items.find(item=>item.name==="Legacy pending charity"),migratedApproved=restored.items.find(item=>item.name==="Legacy approved charity");
  const migratedRejected=restored.items.find(item=>item.name==="Legacy rejected application"),rejectedEntity=restored.items.find(item=>item.name==="Rejected campaign entity");
  const migratedMismatchedCharity=restored.items.find(item=>item.name==="Mismatched pending charity"),migratedMismatchedCampaign=restored.items.find(item=>item.name==="Mismatched pending campaign");
  const migratedMalformedCampaign=restored.items.find(item=>item.name==="Legacy malformed pending campaign"),migratedApprovedApplication=restored.items.find(item=>item.name==="Legacy approved application ID");
  assert.match(migratedPending.id,/^CS-\d{3}$/);assert.equal(migratedPending.applicationRef,migratedPending.id);
  assert.match(migratedApproved.id,/^CH-\d{3}$/);assert.match(migratedApproved.applicationRef,/^CS-\d{3}$/);
  assert.match(migratedRejected.id,/^CS-\d{3}$/);assert.equal(migratedRejected.applicationRef,migratedRejected.id);
  assert.equal(migratedMismatchedCharity.id,mismatchedCharityApplicationRef);assert.equal(migratedMismatchedCharity.applicationRef,mismatchedCharityApplicationRef);
  assert.equal(migratedMismatchedCampaign.id,mismatchedCampaignApplicationRef);assert.equal(migratedMismatchedCampaign.applicationRef,mismatchedCampaignApplicationRef);
  assert.match(migratedMalformedCampaign.id,/^CA-\d{3}$/);assert.equal(migratedMalformedCampaign.id,migratedMalformedCampaign.applicationRef);
  assert.match(migratedApprovedApplication.id,/^CP-\d{3}$/);assert.equal(migratedApprovedApplication.applicationRef,approvedApplicationId);
  assert.equal(rejectedEntity.id,rejectedEntityId);assert.equal(rejectedEntity.applicationRef,rejectedEntityApplicationRef);assert.equal(rejectedEntity.state,"rejected");
  const migratedDb=new DatabaseSync(env.DB);
  assert.equal(migratedDb.prepare("select count(*) n from audit where subject=?").get(legacyPending).n,0);
  assert.equal(migratedDb.prepare("select count(*) n from audit where subject=?").get(legacyApproved).n,0);
  assert(migratedDb.prepare("select 1 from audit where subject=?").get(migratedPending.id));
  assert(migratedDb.prepare("select 1 from audit where subject=?").get(migratedApproved.id));
  assert(migratedDb.prepare("select 1 from baseline where id=?").get(migratedPending.id));
  assert(migratedDb.prepare("select 1 from baseline where id=?").get(migratedApproved.id));
  migratedDb.close();
  assert.equal((await call("public","public",{id:campaignId})).name,"Fresh campaign");
  await u("logout");
  const lastMailCode=readFileSync(env.TEST_MAIL_CODE_FILE,'utf8');
  assert.deepEqual(await u("recovery-send",{email:"unknown@example.org"}),{sent:true});
  assert.equal(readFileSync(env.TEST_MAIL_CODE_FILE,'utf8'),lastMailCode);
  assert.deepEqual(await u("recovery-send",{email}),{sent:true});
  const recoveryCode=readFileSync(env.TEST_MAIL_CODE_FILE,'utf8');
  assert.deepEqual(await u("recovery-send",{email}),{sent:true});
  assert.equal(readFileSync(env.TEST_MAIL_CODE_FILE,'utf8'),recoveryCode);
  assert.equal((await u("recovery-confirm",{email,code:"000000"})).verified,false);
  const recovered=await u("recovery-confirm",{email,code:recoveryCode});
  assert(recovered.verified && recovered.identifier);
  await u("login",{identifier},401);
  identifier=recovered.identifier;
  await u("login",{identifier});
  assert.equal((await u("state")).profile.verified,1);
  console.log("Verified-email identifier recovery passed");
  console.log("Verified opt-in notification email and opt-out passed");
  console.log("Restart persistence passed");
  await a("logout");
  await a("state", {}, 401);
  await u("state");
  console.log("Built proxy and separate sessions passed");
} finally {
  api.kill();
  await new Promise((r) => setTimeout(r, 200));
  rmSync(dir, { recursive: true, force: true });
}
