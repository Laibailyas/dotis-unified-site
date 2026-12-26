import { readFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
export function importRecords({ run, one, account, notify }) {
  const r = JSON.parse(readFileSync(new URL("./records.json", import.meta.url))),
    d = r.D;
  const now = new Date(),
    day = 86400000,
    iso = (t) => new Date(t).toISOString().slice(0, 10);
  const date = (v) => iso(+now + Date.parse(v) - Date.parse("Oct 16, 2026"));
  const member = "DOT-REVIEW",
    password = randomBytes(18).toString("hex"),
    identifier = "DOTIS-TEST-6E56CD095DAE8EC7402FFC061B08C7FD924D2B2F6349FF3A";
  if (one("select 1 from snapshot")) {
    return one("select 1 from identifiers where uid=? and token=?",member,createHash("sha256").update(identifier).digest("hex")) ? identifier : null;
  }
  const entries = [
    ...d.users,
    {
      id: member,
      email: "member@dotis.ai",
      name: "Dotis member",
      points: 1245.5,
      joined: "May 1, 2026",
      charity: "Animal Rescue PK",
      deviceList: ["Windows", "Android", "Mac"].map((name) => ({ name, consentActive: true })),
    },
  ];
  const map = new Map();
  const mapHasReference = (ref) => [...map.values()].includes(ref);
  const nextImportReference = (prefix) => {
    for (let number = 0; number < 1000; number++) {
      const ref = prefix + "-" + String(number).padStart(3, "0");
      if (!mapHasReference(ref) && !one("select 1 from items where id=? or application_ref=?", ref, ref)) return ref;
    }
    throw new Error("No three-digit references remain for " + prefix);
  };
  for (const u of entries) {
    if (!one("select 1 from users where uid=?", u.id))
      account(u.id, randomBytes(24).toString("hex"));
    if (u.id === member)
      run(
        "insert or ignore into identifiers values(?,?)",
        createHash("sha256").update(identifier).digest("hex"),
        member,
      );
    run(
      "update profiles set name=?,email=?,joined=?,blocked=? where uid=?",
      u.name,
      u.email,
      date(u.joined),
      Number(u.status === "Suspended"),
      u.id,
    );
    for (const [index, dv] of u.deviceList.entries()) {
      const id = u.id + "-" + index;
      run(
        "insert into devices values(?,?,null,?,?)",
        id,
        u.id,
        Number(!!dv.consentActive),
        iso(now),
      );
      run("insert into permission(device,allowed) values(?,?)", id, Number(!!dv.consentActive));
      run("insert into deviceinfo values(?,?,?)", id, dv.name, dv.ip || "");
      if (!index) {
        const history =
          u.id === member
            ? r.POINT_EARNINGS.map((x, i) => [
                iso(+now - (Date.parse(r.POINT_EARNINGS[0].date) - Date.parse(x.date))),
                x.points,
              ])
            : [];
        history.push([
          u.id === member ? iso(+now - 95 * day) : date(u.joined),
          u.points - history.reduce((n, x) => n + x[1], 0),
        ]);
        for (const [stamp, points] of history)
          run(
            "insert into prior values(?,?,?,?)",
            id,
            stamp,
            points,
            u.id === member ? Math.round(2400000000000 / history.length) : 0,
          );
      }
    }
  }
  const add = (id, kind, x, status, submitted, owner = "Website", applicationRef = null) => {
    if (map.has(x.name)) return;
    map.set(x.name, id);
    run(
      "insert into items(id,uid,kind,name,details,parent,state,created,application_ref) values(?,?,?,?,?,?,?,?,?)",
      id,
      owner,
      kind,
      x.name,
      x.description || x.desc || x.name,
      kind === "campaign" ? map.get(x.charity) : null,
      status,
      date(submitted || "Oct 1, 2026"),
      applicationRef,
    );
    run(
      "insert into info values(?,?,?,?,?,?,null)",
      id,
      x.cause || "Other",
      x.location || x.country || x.loc || "",
      x.website || "",
      x.target || x.pointsTarget || 0,
      x.contact || x.applicant || "",
    );
    run("insert into baseline values(?,?,?,?,?)", id, 0, 0, x.slug || null, null);
  };
  for (const c of [...d.charities, ...d.charitySubmissions, ...r.CHARITIES]) {
    const app = d.charitySubmissions.find((x) => x.name === c.name),
      details = r.CHARITIES.find((x) => x.name === c.name);
    add(
      app?.id || c.charityId || c.id || nextImportReference("CS"),
      "charity",
      { ...details, ...c },
      ["Verified", "Approved"].includes(c.status) || c.verified ? "approved" : "pending",
      app?.submitted,
      r.MY_SUBS.some((x) => x.name === c.name) ? member : "Website",
      app?.id || null,
    );
  }
  for (const c of [...d.campaignApplications, ...d.campaigns, ...r.CAMPAIGNS]) {
    const app = d.campaignApplications.find((x) => x.name === c.name),
      campaignRecord = d.campaigns.find((x) => x.name === c.name),
      details = r.CAMPAIGNS.find((x) => x.name === c.name),
      linked = d.contributions.filter((x) => x.campaign === c.name),
      raised = linked.reduce((sum, x) => sum + (Number(x.points) || 0), 0),
      participants = new Set(linked.map((x) => x.user)).size;
    add(
      c.id || app?.id || c.campaignId || campaignRecord?.id || nextImportReference("CA"),
      "campaign",
      { ...details, ...campaignRecord, ...c, raised, participants, reportHistory: null },
      c.status === "Active" || c.status === "Approved" ? "approved" : c.status.toLowerCase(),
      app?.submitted || c.submitted || c.start || campaignRecord?.start,
      details ? member : "Website",
      app?.id || null,
    );
  }
  for (const u of entries)
    if (map.has(u.charity)) run("insert into choices values(?,?)", u.id, map.get(u.charity));
  for (const x of [...d.contributions, ...r.DONATIONS]) {
    const uid = x.user ? entries.find((u) => u.name === x.user).id : member,
      stamp = date(x.date),
      m = stamp.slice(0, 7),
      c = map.get(x.charity || x.name),
      item = map.get(x.campaign) || c;
    const req = [...d.proofRequests, ...r.PROOF_REQS].find((q) => q.ref === x.ref);
    run("insert into allocations values(?,?,?,?,?)", uid, m, item, c, x.points);
    run(
      "insert into priorrefs values(?,?,?,?,?,?)",
      uid,
      m,
      item,
      x.ref,
      stamp,
      typeof x.proof === "string" ? x.proof : "",
    );
    if (req)
      run(
        "insert into requests values(?,?,?,?)",
        uid,
        m,
        c,
        req.status.toLowerCase() === "pending" ? "Pending" : "Reviewing",
      );
    if (x.proof && uid === member)
      run(
        "insert or ignore into proofs values(?,?,?)",
        m,
        c,
        readFileSync(
          new URL(
            "../public/user-dashboard/assets/dotis-demo-proof-" + x.ref + ".pdf",
            import.meta.url,
          ),
        ),
      );
  }
  for (const x of r.ACTIVITY.slice().reverse()) notify(member, x.text);
  for (const name of d.categories) run("insert or ignore into categories values(?)", name);
  run(
    "insert into snapshot values(?,?,?,?)",
    iso(now),
    JSON.stringify({ seed: "dotis-consistent-preview-v2" }),
    entries.length,
    entries.reduce((sum, user) => sum + (Number(user.points) || 0), 0),
  );
  return identifier;
}
