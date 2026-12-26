import { importRecords } from "./import.mjs";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { randomInt, randomBytes, createHash, scryptSync, timingSafeEqual } from "node:crypto";
process.umask(0o077);
const env = process.env,
  db = new DatabaseSync(env.DB || "dotis.sqlite");
const id = () => randomBytes(24).toString("hex"),
  hash = (x) => createHash("sha256").update(x).digest("hex");
const run = (q, ...a) => db.prepare(q).run(...a),
  all = (q, ...a) => db.prepare(q).all(...a),
  one = (q, ...a) => db.prepare(q).get(...a);
db.exec(`pragma journal_mode=WAL;
pragma busy_timeout=5000;
create table if not exists verified_mail(uid text primary key,email text unique);
create table if not exists mail_codes(uid text primary key,email text,digest text,sent integer,tries integer);
create table if not exists recovery_mail_codes(uid text primary key,email text,digest text,sent integer,tries integer);
create table if not exists notices(n integer primary key autoincrement,uid text,message text,stamp text default current_timestamp,seen integer default 0);
create index if not exists inbox on notices(uid,n);
create table if not exists notification_mail(notice integer primary key,attempts integer not null default 0,next_at integer not null default 0,state text not null default 'pending');
create table if not exists permission(device text primary key,allowed integer default 0,paused integer default 0,changed text default current_timestamp);
create table if not exists samples(device text,event text,day text,primary key(device,event));
create table if not exists evidence_history(month text,charity text,pdf blob,stamp text default current_timestamp);
create table if not exists exceptions(uid text,month text,recipient text,reason text,stamp text default current_timestamp,primary key(uid,month));

create table if not exists profiles(uid text primary key,name text,email text,joined text default current_timestamp,blocked integer default 0,recovery text);
create table if not exists snapshot(stamp text,stats text,people integer,total integer);
create table if not exists personal(uid text,k text,v text,primary key(uid,k));
create table if not exists prior(device text,day text,points real,bytes integer);
create table if not exists deviceinfo(device text primary key,label text,ip text);
create table if not exists priorrefs(uid text,month text,item text,ref text,stamp text,filename text,primary key(uid,month,item));
create table if not exists baseline(id text primary key,raised real,supporters integer,slug text,history text);
create table if not exists preferences(k text primary key,v text);
create table if not exists covers(id text primary key,cover text);
create table if not exists info(id text primary key,category text,location text,website text,goal integer,contact text,reason text);
create table if not exists requests(uid text,month text,charity text,status text,primary key(uid,month,charity));
create table if not exists audit(uid text,event text,subject text,stamp text default current_timestamp);
create table if not exists categories(name text primary key);
create table if not exists revoked(device text primary key);

create table if not exists users(uid text primary key,salt text,pw blob,admin integer);
create table if not exists identifiers(token text primary key,uid text not null);
create table if not exists sessions(token text primary key,uid text,expires integer);
create table if not exists devices(device text primary key,uid text,token text,sharing integer,seen text);
create table if not exists usage(device text,event text,month text,bytes integer,points integer,primary key(device,event));
create index if not exists usage_month on usage(month);
create table if not exists items(id text primary key,uid text,kind text,name text,details text,parent text,state text,created text,application_ref text);
create table if not exists choices(uid text,item text,primary key(uid,item));
create table if not exists allocations(uid text,month text,item text,charity text,points integer,primary key(uid,month,item));
create table if not exists proofs(month text,charity text,pdf blob,primary key(month,charity));
create table if not exists closed(month text primary key);
create table if not exists invites(token text primary key,uid text,expires integer);`);
if (!db.prepare("pragma table_info(items)").all().some((column) => column.name === "application_ref"))
  db.exec("alter table items add column application_ref text");
function newReference(prefix) {
  const start = randomInt(0, 1000);
  for (let offset = 0; offset < 1000; offset++) {
    const ref = prefix + "-" + String((start + offset) % 1000).padStart(3, "0");
    if (!one("select 1 from items where id=? or application_ref=?", ref, ref)) return ref;
  }
  throw Object.assign(new Error("No three-digit references remain for " + prefix), { codeN: 503 });
}
function moveItemId(from, to) {
  if (from === to) return;
  check(!one("select 1 from items where id=?", to), "Reference already exists", 409);
  for (const [table, column] of [
    ["items", "parent"], ["choices", "item"], ["allocations", "item"],
    ["allocations", "charity"], ["priorrefs", "item"], ["proofs", "charity"],
    ["evidence_history", "charity"], ["requests", "charity"], ["covers", "id"],
    ["info", "id"], ["baseline", "id"],
  ]) run(`update ${table} set ${column}=? where ${column}=?`, to, from);
  run("update audit set subject=replace(subject,?,?) where instr(subject,?)>0", from, to, from);
  run("update items set id=? where id=?", to, from);
}
function migrateItemReferences() {
  db.exec("begin immediate");
  try {
    for (const item of all("select id,kind,state,application_ref from items order by created,id")) {
      const charity = item.kind === "charity";
      const applicationPrefix = charity ? "CS" : "CA";
      const entityPrefix = charity ? "CH" : "CP";
      const isApplicationRef = (value) => new RegExp("^" + applicationPrefix + "-\\d{3}$").test(String(value || ""));
      const isEntityRef = new RegExp("^" + entityPrefix + "-\\d{3}$").test(item.id);
      const isCurrentApplicationRef = isApplicationRef(item.id);
      const applicationRefValid = isApplicationRef(item.application_ref);
      const isApplicationState = ["pending", "in review", "changes requested"].includes(item.state) ||
        (item.state === "rejected" && !isEntityRef);
      // Pending records are still applications even when an older import gave
      // them a CH/CP ID. Rejected approved entities keep their stable entity ID.
      if (isEntityRef && !isApplicationState) {
        const applicationRef = applicationRefValid
          ? item.application_ref
          : isCurrentApplicationRef
            ? item.id
            : newReference(applicationPrefix);
        if (item.application_ref !== applicationRef)
          run("update items set application_ref=? where id=?", applicationRef, item.id);
        continue;
      }
      const applicationRef = applicationRefValid
        ? item.application_ref
        : isCurrentApplicationRef
          ? item.id
          : newReference(applicationPrefix);
      const itemRef = isApplicationState ? applicationRef : newReference(entityPrefix);
      if (item.application_ref !== applicationRef)
        run("update items set application_ref=? where id=?", applicationRef, item.id);
      if (item.id !== itemRef) moveItemId(item.id, itemRef);
    }
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}
migrateItemReferences();
function check(ok, msg = "Invalid request", code = 400) {
  if (!ok) throw Object.assign(new Error(msg), { codeN: code });
}
function str(x, n = 128) {
  check(typeof x === "string" && x.trim() && x.length <= n);
  return x.trim();
}
function account(uid, password, admin = 0) {
  check(
    typeof password === "string" && password.length >= 12 && password.length <= 128,
    "Use 12–128 characters",
  );
  run("insert into profiles(uid) values(?)", uid);
  const salt = id();
  run("insert into users values(?,?,?,?)", uid, salt, scryptSync(password, salt, 64), admin);
}
if (process.argv[2] === "init") {
  check(!one("select 1 from users where admin=1"), "Admin exists");
  account(env.ADMIN_EMAIL || "admin", env.ADMIN_PASSWORD, 1);
  process.exit();
}
const month = () => new Date().toISOString().slice(0, 7);
function notify(uid, msg) {
  run("insert into notices(uid,message) values(?,?)", uid, msg);
  const notice = one("select last_insert_rowid() n").n;
  const enabled = one("select 1 from profiles p join verified_mail v on v.uid=p.uid and v.email=p.email join personal s on s.uid=p.uid and s.k='alerts' where p.uid=?", uid);
  if (enabled) {
    try {
      if (JSON.parse(one("select v from personal where uid=? and k='alerts'", uid).v)?.email === true)
        run("insert or ignore into notification_mail(notice) values(?)", notice);
    } catch {}
  }
}
function admins(msg) {
  for (const { uid } of all("select uid from users where admin=1")) notify(uid, msg);
}
function close(m) {
  if (one("select 1 from closed where month=?", m)) return;
  for (const { uid, total } of all(
    "select uid,sum(points) total from usage join devices using(device) where month=? group by uid",
    m,
  )) {
    const items = all(
      "select id,coalesce(parent,id) charity from choices join items on item=id where choices.uid=? and state='approved' order by id",
      uid,
    );
    if (!total) continue;
    const lost = one(
      "select 1 from choices join items on item=id where choices.uid=? and state!='approved'",
      uid,
    );
    if (lost) {
      const pref = JSON.parse(
        one("select v from personal where uid=? and k='fallback'", uid)?.v || "{}",
      );
      const backup =
        pref.mode === "backup" &&
        typeof pref.backup === "string" &&
        one(
          "select id,id charity from items where kind='charity' and state='approved' and name=?",
          pref.backup,
        );
      const held = backup || { id: "unallocated", charity: "unallocated" };
      if (!items.some((i) => i.id === held.id)) items.push(held);
      if (!backup) admins("Review held allocation · " + uid + " · " + m);
    }
    notify(
      uid,
      m + " · " + total + " points " + (items.length ? "allocated" : "awaiting allocation"),
    );
    if (!items.length) admins("Unallocated points for " + uid + " in " + m);
    if (!items.length) items.push({ id: "unallocated", charity: "unallocated" });
    items.forEach(
      ({ id, charity }, i) =>
        i < total &&
        run(
          "insert into allocations values(?,?,?,?,?) on conflict(uid,month,item) do update set points=allocations.points+excluded.points",
          uid,
          m,
          id,
          charity,
          Math.floor(total / items.length) + Number(i < total % items.length),
        ),
    );
  }
  run("insert into closed values(?)", m);
}
function settle() {
  for (const { month: m } of all(
    "select distinct month from usage where month<? and month not in (select month from closed)",
    month(),
  ))
    close(m);
}
function tx(fn) {
  db.exec("begin immediate");
  try {
    const r = fn();
    db.exec("commit");
    return r;
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
}
if (process.argv[2] === "settle") {
  tx(settle);
  process.exit();
}
if (process.argv[2] === "import") {
  check(env.DB && env.DB.endsWith("review.sqlite"), "Review database only");
  const identifier = tx(() => importRecords({ run, one, notify, account }));
  if (identifier) console.log("Local review user identifier: DOT-REVIEW", identifier);
  process.exit();
}
const audit = (uid, event, subject) =>
  run("insert into audit(uid,event,subject) values(?,?,?)", uid, event, subject);
const currentStats = (item) =>
  one(
    "select coalesce(sum(points),0) raised,(select count(distinct uid) from allocations where item=?) supporters from allocations where item=?",
    item,
    item,
  );
function stats(item) {
  const now = currentStats(item),
    old = one("select * from baseline where id=?", item);
  const history = all(
    "select month,sum(points) points,count(distinct uid) participants from allocations where item=? group by month order by month",
    item,
  );
  const monthLabel = (value) => {
    const date = new Date(value + "-01T12:00:00Z");
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  };
  if (old) {
    now.raised += old.raised;
    now.supporters += old.supporters;
  }
  return {
    ...now,
    reportHistory: history.length
      ? {
          range:
            history.length === 1
              ? monthLabel(history[0].month)
              : monthLabel(history[0].month) + " – " + monthLabel(history.at(-1).month),
          labels: history.map((row) => monthLabel(row.month)),
          points: history.map((row) => Number(row.points) || 0),
          participants: history.map((row) => Number(row.participants) || 0),
        }
      : null,
  };
}
function updatePassword(uid, pw) {
  check(typeof pw === "string" && pw.length >= 12 && pw.length <= 128, "Use 12–128 characters");
  const salt = id();
  run("update users set salt=?,pw=? where uid=?", salt, scryptSync(pw, salt, 64), uid);
  run("delete from sessions where uid=?", uid);
  run("delete from invites where uid=?", uid);
  run("update profiles set recovery=null where uid=?", uid);
  audit(uid, "Password changed", uid);
}
function action(path, b, key) {
  const now = Date.now(),
    token = hash(key);
  settle();
  if (path === "/api/recovery-send") {
    const email = str(b.email, 180).trim().toLowerCase();
    check(/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email), "Enter a valid email");
    check(env.RESEND_API_KEY && env.DOTIS_FROM, "Email delivery is not configured", 503);
    const account = one(
      "select p.uid from verified_mail v join profiles p using(uid) join users u using(uid) where lower(v.email)=? and p.blocked=0 and u.admin=0",
      email,
    );
    if (!account) return { sent: true };
    const previous = one("select sent from recovery_mail_codes where uid=?", account.uid);
    if (previous && previous.sent > now - 60000) return { sent: true };
    const code = String(randomInt(100000, 1000000));
    run(
      "insert or replace into recovery_mail_codes values(?,?,?,?,0)",
      account.uid,
      email,
      hash(code + account.uid + env.RESEND_API_KEY),
      now,
    );
    return { sent: true, mail: { email, code, uid: account.uid } };
  }
  if (path === "/api/recovery-confirm") {
    const email = str(b.email, 180).trim().toLowerCase();
    const code = str(b.code, 6);
    check(/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email), "Enter a valid email");
    check(/^\d{6}$/.test(code), "Enter the 6-digit code");
    check(env.RESEND_API_KEY && env.DOTIS_FROM, "Email delivery is not configured", 503);
    const row = one(
      "select c.* from recovery_mail_codes c join verified_mail v on v.uid=c.uid and v.email=c.email join profiles p on p.uid=c.uid join users u on u.uid=c.uid where lower(c.email)=? and c.sent>? and c.tries<5 and p.blocked=0 and u.admin=0",
      email,
      now - 600000,
    );
    if (!row) return { verified: false };
    if (
      !timingSafeEqual(
        Buffer.from(row.digest, "hex"),
        Buffer.from(hash(code + row.uid + env.RESEND_API_KEY), "hex"),
      )
    ) {
      run("update recovery_mail_codes set tries=tries+1 where uid=?", row.uid);
      return { verified: false };
    }
    const identifier = "DOTIS-" + id().toUpperCase();
    run("delete from sessions where uid=?", row.uid);
    run("delete from identifiers where uid=?", row.uid);
    run("insert into identifiers values(?,?)", hash(identifier), row.uid);
    run("delete from recovery_mail_codes where uid=?", row.uid);
    audit(row.uid, "Recovered identifier", "email");
    return { verified: true, identifier };
  }
  if (path === "/api/recover") {
    if (b.identify) {
      const row = one(
        "select uid,admin from profiles join users using(uid) where recovery=? and blocked=0",
        hash(str(b.code)),
      );
      check(row, "Invalid recovery code", 403);
      if (!row.admin) {
        const identifier="DOTIS-"+id().toUpperCase();
        run("update profiles set recovery=null where uid=?", row.uid);
        run("delete from sessions where uid=?",row.uid);
        run("delete from identifiers where uid=?",row.uid);
        run("insert into identifiers values(?,?)",hash(identifier),row.uid);
        return {...row,identifier};
      }
      return row;
    }
    const uid = str(b.uid);
    check(
      one(
        "select 1 from profiles where uid=? and recovery=? and blocked=0 and uid in (select uid from users where admin=1)",
        uid,
        hash(str(b.code)),
      ),
      "Invalid recovery details",
      403,
    );
    updatePassword(uid, b.password);
    return {};
  }
  if (path === "/api/landing") {
    const item = newReference("CS");
    run(
      "insert into items(id,uid,kind,name,details,parent,state,created,application_ref) values(?, 'Website','charity',?,?,null,'pending',?,?)",
      item,
      str(b.charityName, 160),
      str(b.message || b.category, 1200),
      new Date().toISOString(),
      null,
    );
    run(
      "insert into info values(?,?,?,?,?,?,null)",
      item,
      str(b.category),
      str(b.region),
      b.website ? str(b.website, 200) : "",
      0,
      str([b.name, b.email, b.instagram, b.x, b.tiktok].filter(Boolean).join(" / "), 1200),
    );
    admins("Charity pending review · " + b.charityName);
    audit("Website", "Submitted charity", item);
    return { id: item };
  }
  if (path === "/api/public") {
    const item = one(
      "select id,name,details,parent from items where id=coalesce((select id from baseline where slug=?),?) and kind='campaign' and state='approved' and parent in (select id from items where kind='charity' and state='approved')",
      str(b.id),
      str(b.id),
    );
    check(item, "Campaign unavailable", 404);
    return {
      ...item,
      ...stats(item.id),
      cover: one("select cover from covers where id=?", item.id)?.cover,
      ...one("select category,location,website,goal from info where id=?", item.id),
      charity: one("select name from items where id=?", item.parent).name,
    };
  }
  if (path === "/api/enroll" || path === "/api/activate") {
    const invite = one(
      "select * from invites where token=? and expires>?",
      hash(str(b.invite)),
      now,
    );
    check(invite, "Invalid or expired invitation", 403);
    const uid = invite.uid || "DOT-" + id().slice(0, 20),
      device = id(),
      secret = id();
    const identifier = invite.uid ? undefined : "DOTIS-"+id().toUpperCase();
    if (!invite.uid) {
      account(uid,id());
      run("insert into identifiers values(?,?)",hash(identifier),uid);
    }
    else
      check(
        one("select 1 from profiles where uid=? and blocked=0", uid),
        "Account unavailable",
        403,
      );
    audit(uid, "Enrollment", uid);
    if (path === "/api/activate") {
      check(!invite.uid);
      run("delete from invites where token=?", invite.token);
      return { uid, identifier };
    }
    run("delete from invites where token=?", invite.token);
    run("insert into devices values(?,?,?,0,null)", device, uid, hash(secret));
    notify(uid, "Device paired. Enable consent in your dashboard before sharing.");
    return { uid, device, secret, identifier };
  }
  if (path === "/api/usage") {
    check(env.ALLOW_TEST_USAGE === "yes", "Metering disabled", 403);
    const d = one(
      "select * from devices join profiles using(uid) where token=? and blocked=0 and device not in (select device from revoked)",
      token,
    );
    check(d, "Device authorization required", 401);
    check(
      one("select 1 from permission where device=? and allowed=1 and paused=0", d.device),
      "Consent required or device paused",
      403,
    );
    const event = str(b.event);
    const old = one("select * from usage where device=? and event=?", d.device, event);
    if (old) {
      check(old.bytes === b.bytes && old.points === b.points, "Conflicting event", 409);
      return { duplicate: true };
    }
    check(
      typeof b.sharing === "boolean" &&
        Number.isSafeInteger(b.bytes) &&
        b.bytes >= 0 &&
        b.bytes <= 1e12 &&
        Number.isSafeInteger(b.points) &&
        b.points >= 0 &&
        b.points <= 1e6,
    );
    check(b.points === 0 || b.bytes > 0, "Missing usage");
    run("insert into samples values(?,?,date('now'))", d.device, event);
    run("insert into usage values(?,?,?,?,?)", d.device, event, month(), b.bytes, b.points);
    run(
      "update devices set sharing=?,seen=? where device=?",
      +b.sharing,
      new Date().toISOString(),
      d.device,
    );
    return { accepted: true };
  }
  if (path === "/api/login") {
    let u;
    if (typeof b.identifier === "string") {
      const uid = one(
        "select uid from identifiers where token=?",
        hash(str(b.identifier, 180)),
      )?.uid;
      u =
        uid &&
        one(
          "select * from users join profiles using(uid) where uid=? and blocked=0 and admin=0",
          uid,
        );
      check(u, "Identifier not recognised", 401);
    } else {
      u = one(
        "select * from users join profiles using(uid) where uid=? and blocked=0 and admin=1",
        str(b.uid),
      );
      check(typeof b.password === "string" && b.password.length <= 128);
      const pw = scryptSync(b.password, u?.salt || "missing", 64);
      check(u && timingSafeEqual(pw, u.pw), "Invalid login", 401);
    }
    const secret = id();
    run("delete from sessions where expires<=?", now);
    run("insert into sessions values(?,?,?)", hash(secret), u.uid, now + 28800000);
    return { token: secret, admin: u.admin };
  }
  const u = one(
    "select uid,admin from users join sessions using(uid) where token=? and expires>?",
    token,
    now,
  );
  check(u, "Sign in required", 401);
  const { uid, admin } = u;
  if (path === "/api/inbox") {
    if (Array.isArray(b.ids))
      for (const n of b.ids.slice(0, 100))
        run("update notices set seen=1 where uid=? and n=?", uid, Number(n));
    if (b.read) run("update notices set seen=1 where uid=? and n<=?", uid, Number(b.read));
    return { messages: all("select * from notices where uid=? order by n desc limit 100", uid) };
  }
  if (path === "/api/consent") {
    const device = str(b.device);
    const d = one(
      "select uid from devices where device=? and device not in (select device from revoked)",
      device,
    );
    check(d && (admin || d.uid === uid) && typeof b.enabled === "boolean", "Access denied", 403);
    run("insert or ignore into permission(device) values(?)", device);
    run(
      admin
        ? "update permission set paused=?,changed=current_timestamp where device=?"
        : "update permission set allowed=?,changed=current_timestamp where device=?",
      admin ? +!b.enabled : +b.enabled,
      device,
    );
    if (!b.enabled) run("update devices set sharing=0 where device=?", device);
    const msg =
      (admin ? "Device access " : "Sharing consent ") + (b.enabled ? "enabled" : "disabled");
    notify(d.uid, msg + " · " + device.slice(-8));
    audit(uid, msg, device);
    return {};
  }
  if (path === "/api/logout") {
    run("delete from sessions where token=?", token);
    return {};
  }
  if (path === "/api/invite") {
    const secret = id();
    run("insert into invites values(?,?,?)", hash(secret), admin ? null : uid, now + 900000);
    return { invite: secret };
  }
  if (path === "/api/personal") {
    check(["social", "alerts", "fallback"].includes(b.k) && JSON.stringify(b.v).length < 4096);
    let value = b.v;
    if (b.k === "alerts") {
      check(value && typeof value === "object" && !Array.isArray(value));
      const verified = one(
        "select 1 from profiles p join verified_mail v on v.uid=p.uid and v.email=p.email where p.uid=?",
        uid,
      );
      value = { inApp: true, email: value.email === true && !!verified };
    }
    run("insert or replace into personal values(?,?,?)", uid, b.k, JSON.stringify(value));
    return {};
  }
  if (path === "/api/cover") {
    check(
      one("select 1 from items where id=? and (uid=? or ?)", str(b.id), uid, admin),
      "Access denied",
      403,
    );
    check(
      typeof b.cover === "string" &&
        b.cover.length < 1800000 &&
        /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(b.cover),
    );
    run("insert or replace into covers values(?,?)", b.id, b.cover);
    audit(uid, "Updated image", b.id);
    return {};
  }
  if (path === "/api/exception") {
    check(admin, "Access denied", 403);
    const target = str(b.userId),
      item = str(b.item);
    check(
      one(
        "select 1 from choices join items on item=id where choices.uid=? and item=? and state!='approved'",
        target,
        item,
      ),
    );
    const pref = JSON.parse(
      one("select v from personal where uid=? and k='fallback'", target)?.v || "{}",
    );
    const backup =
      pref.mode === "backup" &&
      typeof pref.backup === "string" &&
      one("select id from items where kind='charity' and state='approved' and name=?", pref.backup);
    if (backup) {
      run("delete from choices where uid=? and item=?", target, item);
      run("insert or ignore into choices values(?,?)", target, backup.id);
    }
    const message = backup
      ? "Saved backup selected · " + pref.backup
      : pref.mode === "hold"
        ? "Allocation held until you replace the unavailable recipient"
        : "Choose a replacement recipient";
    notify(target, message);
    audit(uid, message, target);
    return { message };
  }
  if (path === "/api/lifecycle") {
    check(admin, "Access denied", 403);
    const t = one("select * from items where id=?", str(b.id));
    check(t);
    const status = {
      Pause: "paused",
      Resume: "approved",
      Archive: "archived",
      Reject: "rejected",
      Verified: "approved",
      Rejected: "rejected",
      "Under review": "pending",
      Suspended: "paused",
      Unverified: "pending",
    }[b.action];
    check(typeof status === "string");
    if (t.parent && status === "approved")
      check(
        one("select 1 from items where id=? and state='approved'", t.parent),
        "Verify charity first",
      );
    let finalId = t.id;
    const applicationRef = t.application_ref || t.id;
    if (status === "approved" && t.kind === "charity" && t.id.startsWith("CS-")) {
      finalId = newReference("CH");
      moveItemId(t.id, finalId);
    }
    run("update items set state=? where id=?", status, finalId);
    run("update info set reason=? where id=?", str(b.reason, 1000), finalId);
    if (t.kind === "charity" && status !== "approved")
      run("update items set state='paused' where parent=? and state='approved'", finalId);
    notify(t.uid, t.name + " · " + status + " · " + b.reason);
    audit(uid, b.action, finalId + " " + b.reason);
    return { id: finalId, applicationRef };
  }
  if(path==='/api/email-send'){
    const email=str(b.email,180).trim().toLowerCase();
    check(!admin && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email),'Enter a valid email');
    check(env.RESEND_API_KEY && env.DOTIS_FROM,'Email delivery is not configured',503);
    check(!one('select 1 from mail_codes where (uid=? or email=?) and sent>?',uid,email,now-60000),'Wait a minute before resending',429);
    const code=String(randomInt(100000,1000000));
    run('insert or replace into mail_codes values(?,?,?,?,0)',uid,email,hash(code+uid+env.RESEND_API_KEY),now);
    return {mail:{email,code,uid}};
  }
  if(path==='/api/email-confirm'){
    const email=str(b.email,180).trim().toLowerCase();
    const row=one('select * from mail_codes where uid=? and email=? and sent>? and tries<5',uid,email,now-600000);
    check(row,'Request a new code');
    if (!timingSafeEqual(
      Buffer.from(row.digest, "hex"),
      Buffer.from(hash(String(b.code) + uid + env.RESEND_API_KEY), "hex"),
    )) {
      run('update mail_codes set tries=tries+1 where uid=?',uid);
      return {verified:false};
    }
    check(!one('select 1 from verified_mail where email=? and uid<>?',email,uid),'Email unavailable');
    run('insert or replace into verified_mail values(?,?)',uid,email);
    run('update profiles set email=? where uid=?',email,uid);
    run('delete from mail_codes where uid=?',uid);
    return {verified:true};
  }
  if (path === "/api/profile") {
    if(!admin){
      b.email=String(b.email||'').trim().toLowerCase();
      if(!b.email)run('delete from verified_mail where uid=?',uid);
      else check(one('select 1 from profiles where uid=? and lower(email)=?',uid,b.email),'Verify your email first');
    }
    run(
      "update profiles set name=?,email=? where uid=?",
      str(b.name),
      b.email ? str(b.email, 180) : "",
      uid,
    );
    return {};
  }
  if (path === "/api/security") {
    const a = one("select * from users where uid=?", uid);
    if (!admin) {
      check(!b.password && one("select 1 from identifiers where uid=? and token=?",uid,hash(str(b.current,180))),"Incorrect identifier",403);
    } else check(
      timingSafeEqual(scryptSync(typeof b.current === "string" ? b.current : "", a.salt, 64), a.pw),
      "Incorrect current password",
      403,
    );
    if (b.password) {
      updatePassword(uid, b.password);
      return {};
    }
    const code = id();
    run("update profiles set recovery=? where uid=?", hash(code), uid);
    return { code };
  }
  if (path === "/api/revoke") {
    const device = str(b.device);
    check(
      one("select 1 from devices where device=? and (? or uid=?)", device, admin, uid),
      "Access denied",
      403,
    );
    run("insert or ignore into revoked values(?)", device);
    run("update devices set sharing=0 where device=?", device);
    audit(uid, "Device revoked", device);
    return {};
  }
  if (path === "/api/state")
    return {
      uid,
      admin,
      personal: Object.fromEntries(
        all("select k,v from personal where uid=?", uid).map((x) => [x.k, JSON.parse(x.v)]),
      ),
      unavailable: admin
        ? all(
            "select choices.uid userId,items.id item,items.name recipient,kind recipientType,profiles.name user,items.state status from choices join items on items.id=choices.item join profiles on profiles.uid=choices.uid where items.state!='approved'",
          )
        : [],
      messages: all("select * from notices where uid=? order by n desc limit 100", uid),
      trend: all(
        "select coalesce(s.day,case when length(u.month)=10 then u.month else u.month||'-01' end) day,d.uid,sum(u.bytes) bytes,sum(u.points) points from (select * from usage union all select device,null,day,bytes,points from prior) u join devices d using(device) left join samples s using(device,event) where ? or d.uid=? group by 1,2 order by 1",
        admin,
        uid,
      ),
      profile: one("select name,email,joined,exists(select 1 from verified_mail v where v.uid=profiles.uid and v.email=profiles.email) verified from profiles where uid=?", uid),
      preferences: Object.fromEntries(
        all("select k,v from preferences").map((r) => [r.k, JSON.parse(r.v)]),
      ),
      categories: all("select name from categories order by name"),
      audit: admin ? all("select * from audit order by rowid desc limit 500") : [],
      requests: all("select * from requests where ? or uid=?", admin, uid),
      users: all(
        "select uid,name,email,joined,blocked from users join profiles using(uid) where admin=0 and (? or uid=?)",
        admin,
        uid,
      ),
      devices: all(
        "select uid,device,label,ip,coalesce(allowed,0) allowed,coalesce(paused,0) paused,changed,device in (select device from revoked) revoked,sharing,seen,coalesce(sum(bytes),0) bytes,coalesce(sum(points),0) points from devices left join deviceinfo using(device) left join permission using(device) left join (select device,bytes,points from usage union all select device,bytes,points from prior) using(device) where ? or uid=? group by device",
        admin,
        uid,
      ),
      items: all(
        "select id,application_ref as applicationRef,name,details,parent,kind,state,created,category,location,website,goal,case when ? or uid=? then contact end contact,case when ? or uid=? then reason end reason,case when ? or uid=? then uid end uid from items left join info using(id) where ? or uid=? or state='approved' order by created desc",
        admin,
        uid,
        admin,
        uid,
        admin,
        uid,
        admin,
        uid,
      ).map((i) => ({
        ...i,
        ...stats(i.id),
        cover: one("select cover from covers where id=?", i.id)?.cover,
      })),
      choices: all("select item from choices where uid=?", uid),
      allocations: all(
        "select a.*,h.ref,h.stamp,h.filename,p.pdf is not null as proof from allocations a left join priorrefs h using(uid,month,item) left join proofs p using(month,charity) where ? or a.uid=? order by a.month desc,h.stamp desc",
        admin,
        uid,
      ),
    };
  if (path === "/api/submit") {
    check(["campaign", "charity"].includes(b.kind));
    const parent = b.kind === "campaign" ? str(b.parent) : null;
    if (parent)
      check(
        one("select 1 from items where id=? and kind='charity' and state='approved'", parent),
        "Select an approved charity",
      );
    const applicationRef = newReference(b.kind === "charity" ? "CS" : "CA");
    const item = applicationRef;
    run(
      "insert into items(id,uid,kind,name,details,parent,state,created,application_ref) values(?,?,?,?,?,?,'pending',?,?)",
      item,
      uid,
      b.kind,
      str(b.name),
      str(b.details, 2000),
      parent,
      new Date().toISOString(),
      applicationRef,
    );
    if (b.cover) {
      check(
        typeof b.cover === "string" &&
          b.cover.length <= 1800000 &&
          /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(b.cover),
        "Invalid image",
      );
      run("insert into covers values(?,?)", item, b.cover);
    }
    const goal = Number(b.goal || 0);
    check(Number.isSafeInteger(goal) && goal >= 0);
    run(
      "insert into info values(?,?,?,?,?,?,null)",
      item,
      b.category ? str(b.category) : "Other",
      b.location ? str(b.location) : "",
      b.website ? str(b.website, 200) : "",
      goal,
      b.contact ? str(b.contact, 200) : "",
    );
    admins("New " + b.kind + " · " + b.name);
    audit(uid, "Submitted " + b.kind, item);
    return { id: item, applicationRef };
  }
  if (path === "/api/choose") {
    check(!admin && Array.isArray(b.items) && b.items.length <= 20);
    run("delete from choices where uid=?", uid);
    for (const item of new Set(b.items)) {
      check(one("select 1 from items where id=? and state='approved'", str(item)));
      run("insert into choices values(?,?)", uid, item);
    }
    return {};
  }
  if (path === "/api/proof" || path === "/api/request") {
    const m = str(b.month),
      c = str(b.charity);
    check(
      c !== "unallocated" &&
        one(
          "select 1 from allocations where month=? and charity=? and (? or uid=?)",
          m,
          c,
          admin,
          uid,
        ),
      "Access denied",
      403,
    );
    if (path === "/api/request") {
      check(!one("select 1 from proofs where month=? and charity=?", m, c), "Already uploaded");
      if (admin) run("update requests set status='Reviewing' where month=? and charity=?", m, c);
      else run("insert or ignore into requests values(?,?,?,'Pending')", uid, m, c);
      if (!admin) admins("Proof requested · " + m + " · " + uid);
      else {
        for (const { uid: requester } of all(
          "select distinct uid from requests where month=? and charity=?",
          m,
          c,
        ))
          notify(requester, "Proof under review · " + m);
      }
      audit(uid, "Proof request", m + " " + c);
      return {};
    }
    if (b.revoke) {
      check(admin, "Access denied", 403);
      run(
        "insert into evidence_history(month,charity,pdf) select month,charity,pdf from proofs where month=? and charity=?",
        m,
        c,
      );
      run("delete from proofs where month=? and charity=?", m, c);
      run("update requests set status='Pending' where month=? and charity=?", m, c);
      run(
        "update priorrefs set filename='' where month=? and item in (select item from allocations where month=? and charity=?)",
        m,
        m,
        c,
      );
      audit(uid, "Proof revoked", m + " " + c);
      return {};
    }
    if (b.pdf) {
      audit(uid, "Uploaded PDF", m + " " + c);
      run("update requests set status='Completed' where month=? and charity=?", m, c);
      check(admin, "Access denied", 403);
      const file = Buffer.from(str(b.pdf, 7100000), "base64");
      check(
        file.length <= 2097152 && file.subarray(0, 5).toString() === "%PDF-",
        "PDF up to 2 MB required",
      );
      run(
        "insert into evidence_history(month,charity,pdf) select month,charity,pdf from proofs where month=? and charity=?",
        m,
        c,
      );
      for (const { uid: recipient } of all(
        "select distinct uid from allocations where month=? and charity=?",
        m,
        c,
      ))
        notify(recipient, "Donation proof available · " + m);
      run("insert or replace into proofs values(?,?,?)", m, c, file);
      return {};
    }
    const p = one("select pdf from proofs where month=? and charity=?", m, c);
    check(p, "Proof pending", 404);
    return { pdf: Buffer.from(p.pdf).toString("base64") };
  }
  check(admin, "Access denied", 403);
  if (path === "/api/block") {
    const target = str(b.uid);
    check(one("select 1 from users where uid=? and admin=0", target));
    run("update profiles set blocked=? where uid=?", b.blocked ? 1 : 0, target);
    run("delete from sessions where uid=?", target);
    run("delete from invites where uid=?", target);
    if (b.blocked) run("update devices set sharing=0 where uid=?", target);
    audit(uid, b.blocked ? "Blocked" : "Restored", target);
    return {};
  }
  if (path === "/api/settings") {
    check(["categories", "countries", "impact"].includes(b.k));
    if (b.k === "impact")
      check(
        Number.isFinite(b.v.rate) &&
          b.v.rate > 0 &&
          b.v.rate <= 1000 &&
          /^[A-Z]{3}$/.test(b.v.currency),
      );
    else check(Array.isArray(b.v) && b.v.length <= 500 && b.v.every((v) => str(v, 80)));
    run("insert or replace into preferences values(?,?)", b.k, JSON.stringify(b.v));
    audit(uid, "Updated settings", b.k);
    return {};
  }
  if (path === "/api/manage") {
    const v = b.values,
      kind = b.kind;
    check(["user", "charity", "campaign"].includes(kind));
    const record = b.id === "new" ? newReference(kind === "charity" ? "CH" : "CP") : str(b.id);
    if (kind === "user") {
      check(one("select 1 from users where uid=? and admin=0", record));
      run("update profiles set name=?,email=? where uid=?", str(v.name), str(v.email, 180), record);
      audit(uid, "Updated user", record);
      return {};
    }
    const old = one(
      "select * from items left join info using(id) where id=? and kind=?",
      record,
      kind,
    );
    check(old || b.id === "new");
    const parent =
      kind === "campaign"
        ? one(
            "select id from items where kind='charity' and state='approved' and name=?",
            str(v.charity),
          )?.id
        : null;
    if (kind === "campaign") check(parent, "Select a verified charity");
    const status =
      {
        Verified: "approved",
        Active: "approved",
        Rejected: "rejected",
        Paused: "paused",
        Archived: "archived",
        Pending: "pending",
        "Under review": "pending",
      }[v.status] ||
      old?.state ||
      "pending";
    const name = str(v.name),
      details = str(v.description || v.desc || old?.details || name, 2000);
    if (old)
      run(
        "update items set name=?,details=?,parent=?,state=? where id=?",
        name,
        details,
        parent,
        status,
        record,
      );
    else
      run(
        "insert into items(id,uid,kind,name,details,parent,state,created,application_ref) values(?,?,?,?,?,?,?, ?,null)",
        record,
        uid,
        kind,
        name,
        details,
        parent,
        status,
        new Date().toISOString(),
      );
    const goal = Number(v.target || old?.goal || 0);
    check(Number.isSafeInteger(goal) && goal >= 0);
    run(
      "insert or replace into info values(?,?,?,?,?,?,?)",
      record,
      str(v.cause || old?.category || "Other"),
      String(v.country || v.location || old?.location || "").slice(0, 128),
      String(v.website || "").slice(0, 200),
      goal,
      String(v.contact || old?.contact || "").slice(0, 200),
      old?.reason || null,
    );
    if (
      v.coverImage &&
      /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(v.coverImage) &&
      v.coverImage.length < 1800000
    )
      run("insert or replace into covers values(?,?)", record, v.coverImage);
    audit(uid, "Saved " + kind, record);
    return { id: record };
  }
  if (path === "/api/category") {
    run(
      b.remove
        ? "delete from categories where name=?"
        : "insert or ignore into categories values(?)",
      str(b.name, 80),
    );
    audit(uid, "Category changed", b.name);
    return {};
  }
  if (path === "/api/resolve") {
    const target = str(b.uid),
      m = str(b.month),
      item = str(b.item),
      reason = str(b.reason, 500);
    check(one("select 1 from items where id=? and kind='charity' and state='approved'", item));
    check(
      run(
        "update allocations set item=?,charity=? where uid=? and month=? and item='unallocated'",
        item,
        item,
        target,
        m,
      ).changes,
      "No open exception",
      409,
    );
    run(
      "insert into exceptions(uid,month,recipient,reason) values(?,?,?,?)",
      target,
      m,
      item,
      reason,
    );
    audit(uid, "Resolved " + m + " for " + target, reason);
    notify(target, "Allocation resolved · " + m + " · " + reason);
    return {};
  }
  if (path === "/api/review") {
    const itemId = str(b.id);
    check(["approved", "rejected", "in review", "changes requested"].includes(b.state));
    const target = one("select * from items where id=?", itemId);
    check(target, "Submission not found", 404);
    run("update info set reason=? where id=?", b.reason ? str(b.reason, 500) : "", itemId);
    audit(uid, str(b.state), itemId);
    check(
      run(
        "update items set state=? where id=? and state in ('pending','in review','changes requested')",
        b.state,
        itemId,
      ).changes,
      "Already reviewed",
      409,
    );
    let finalId = itemId;
    const applicationRef = target.application_ref || itemId;
    if (b.state === "approved" && target.kind === "charity" && itemId.startsWith("CS-")) {
      finalId = newReference("CH");
      moveItemId(itemId, finalId);
    } else if (b.state === "approved" && target.kind === "campaign" && itemId.startsWith("CA-")) {
      finalId = newReference("CP");
      moveItemId(itemId, finalId);
    }
    const item = one("select uid,name from items where id=?", finalId);
    notify(item.uid, item.name + " · " + b.state + (b.reason ? " · " + b.reason : ""));
    return { id: finalId, applicationRef };
  }
  check(false, "Unknown route", 404);
}
let drainingNotificationMail = false;
async function drainNotificationMail() {
  if (drainingNotificationMail || !env.RESEND_API_KEY || !env.DOTIS_FROM) return;
  drainingNotificationMail = true;
  try {
    const jobs = all(
      "select m.notice,m.attempts,n.uid,n.message from notification_mail m join notices n on n.n=m.notice where m.state='pending' and m.next_at<=? order by m.notice limit 5",
      Date.now(),
    );
    for (const job of jobs) {
      let alerts;
      try {
        alerts = JSON.parse(one("select v from personal where uid=? and k='alerts'", job.uid)?.v || "{}");
      } catch {}
      const recipient = one(
        "select v.email from verified_mail v join profiles p on p.uid=v.uid and p.email=v.email where v.uid=?",
        job.uid,
      )?.email;
      if (!recipient || alerts?.email !== true) {
        run("update notification_mail set state='cancelled' where notice=? and state='pending'", job.notice);
        continue;
      }
      try {
        const reply = await fetch("https://api.resend.com/emails", {
          method: "POST",
          signal: AbortSignal.timeout(8000),
          headers: {
            Authorization: "Bearer " + env.RESEND_API_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: env.DOTIS_FROM,
            to: [recipient],
            subject: "A new update from Dotis",
            text: "You have a new Dotis account update:\n\n" + job.message + "\n\nSign in to Dotis to view your notifications.",
          }),
        });
        if (!reply.ok) throw new Error("Email provider rejected the request");
        run("update notification_mail set state='sent' where notice=? and state='pending'", job.notice);
      } catch {
        const attempts = job.attempts + 1;
        const state = attempts >= 8 ? "failed" : "pending";
        const next = Date.now() + Math.min(3600000, 15000 * 2 ** Math.min(attempts - 1, 8));
        run("update notification_mail set attempts=?,next_at=?,state=? where notice=?", attempts, next, state, job.notice);
        console.error("Dotis notification email delivery failed.");
      }
    }
  } finally {
    drainingNotificationMail = false;
  }
}
setInterval(() => tx(settle), 60000).unref();
setInterval(() => void drainNotificationMail(), 10000).unref();
let attempts = 0;
setInterval(() => {
  attempts = 0;
}, 60000).unref();
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  try {
    check(req.method === "POST" && req.headers["content-type"] === "application/json");
    if (
      [
        "/api/login",
        "/api/recover",
        "/api/recovery-send",
        "/api/recovery-confirm",
        "/api/landing",
        "/api/activate",
        "/api/enroll",
        "/api/security",
      ].includes(req.url)
    )
      check(++attempts <= 100, "Retry later", 429);
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      check(body.length < 7200000, "Too large", 413);
    }
    const data = JSON.parse(body);
    check(data && typeof data === "object");
    const result = tx(() =>
      action(req.url, data, (req.headers.authorization || "").replace(/^Bearer /, "")),
    );
    void drainNotificationMail();
    if (["/api/email-send", "/api/recovery-send"].includes(req.url)) {
      if (result.mail) {
        const { email, code, uid } = result.mail;
        const recovery = req.url === "/api/recovery-send";
        try {
          const reply = await fetch("https://api.resend.com/emails", {
            method: "POST",
            signal: AbortSignal.timeout(8000),
            headers: {
              Authorization: "Bearer " + env.RESEND_API_KEY,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: env.DOTIS_FROM,
              to: [email],
              subject: recovery ? "Your Dotis identifier recovery code" : "Verify your Dotis email",
              text: "Your Dotis " +
                (recovery ? "identifier recovery" : "email verification") +
                " code is " + code + ". It expires in 10 minutes.",
            }),
          });
          if (!reply.ok) throw Error();
        } catch {
          run(
            recovery
              ? "update recovery_mail_codes set tries=5 where uid=?"
              : "update mail_codes set tries=5 where uid=?",
            uid,
          );
          check(false, "Email delivery failed. Please try again later.", 502);
        }
      }
      return res.end('{"sent":true}');
    }
    res.end(JSON.stringify(result));
  } catch (e) {
    res.statusCode = e.codeN || 500;
    res.end(JSON.stringify({ error: e.codeN ? e.message : "Request failed" }));
  }
}).listen(Number(env.PORT || 8787), "127.0.0.1");
