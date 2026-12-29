const dotisPanel = location.pathname.includes("admin-dashboard") ? "admin" : "user";
const dotisMemory = new Map();
let dotisState,
  dotisRows = [];
window.dotisLocale = () => dotisState?.personal?.locale?.language || 'en-US';
window.dotisTimezone = () => dotisState?.personal?.locale?.zone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
window.dotisFormatDate = (value, options = {}) => {
  const stamp=String(value??''), date=value instanceof Date?value:new Date(value);
  if(!Number.isFinite(date.getTime()))return stamp;
  return date.toLocaleDateString(window.dotisLocale(),{timeZone:/^\d{4}-\d{2}-\d{2}$/.test(stamp)?'UTC':window.dotisTimezone(),...options});
};
window.dotisFormatDateTime = (value, options = {}) => {
  const date=value instanceof Date?value:new Date(value);
  if(!Number.isFinite(date.getTime()))return String(value??'');
  return date.toLocaleString(window.dotisLocale(),{timeZone:window.dotisTimezone(),...options});
};
const dotisStore = {
  getItem(k) {
    if (k === "dotis-demo-pending-campaign-join") return sessionStorage.getItem(k);
    return k.includes("theme") ? localStorage.getItem(k) : (dotisMemory.get(k) ?? null);
  },
  removeItem(k) {
    if (k === "dotis-demo-pending-campaign-join") return sessionStorage.removeItem(k);
    dotisMemory.delete(k);
  },
  setItem(k, v) {
    if (k === "dotis-demo-pending-campaign-join") return sessionStorage.setItem(k, v);
    const field = {
      "dotis-user-saved-items":"saved", "dotis-user-notification-prefs": "alerts",
      "dotis-user-recipient-fallback": "fallback",
    }[k];
    if (field && dotisState && dotisPanel === "user" && dotisMemory.get(k) !== v)
      void queuePersonal(field,JSON.parse(v)).catch(err=>{alert('Changes could not be saved. '+err.message);location.reload()});

    if (k.includes("theme")) return localStorage.setItem(k, v);
    if (
      k === "dotis-demo-donation-recipients" &&
      dotisState &&
      dotisPanel === "user" &&
      dotisMemory.get(k) !== v
    ) {
      const items = JSON.parse(v).map(
        (key) =>
          dotisState.items.find(
            (i) => key === (i.kind === "campaign" ? "campaign:" + i.id : "charity:" + i.name),
          )?.id,
      );
      dotisCall("choose", { items }).catch((err) => {
        alert(err.message);
        location.reload();
      });
    }
    if (k === "dotis-user-inbox-read" && dotisState)
      dotisCall("inbox", { ids: JSON.parse(v) }).catch((e) => alert(e.message));
    dotisMemory.set(k, String(v));
    if(['dotis-demo-donation-recipients','dotis-user-inbox-read'].includes(k))queueMicrotask(()=>window.dispatchEvent(new Event('dotis-ready')));
  },
};
async function dotisCall(path, data = {}) {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Dotis-Panel": dotisPanel },
    body: JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Request failed");
  return result;
}
function dotisCampaign(i, charity) {
  return {
    ...i,
    slug: i.id,
    charity,
    participants: i.supporters || 0,
    pointsRaised: i.raised || 0,
    pointsTarget: i.goal || 0,
    description: i.details,
    city: i.city || "",
    country: i.country || i.location || "",
    status: i.state || "approved",
    ownCampaign: !!i.uid,
    coverImage: i.cover || "",
  };
}
async function dotisSubmit(a, kind) {
  const parent = dotisState.items.find((i) => i.kind === "charity" && i.name === a.charity)?.id;
  const { id, applicationRef } = await dotisCall("submit", {
    parent,
    kind,
    name: a.name,
    details: a.description || a.name,
    category: a.cause,
    city: a.city || "",
    country: a.country || "",
    location: a.location || [a.city,a.country].filter(Boolean).join(", "),
    contact: a.contact || a.ownerEmail,
    website: a.website,
    goal: a.target,
    cover: a.coverImage,
  });
  a.id = id;
  a.applicationRef = applicationRef || id;
  a.slug = id;
  a.campaignId = id;
}
function dotisHydrate(s) {
  dotisMemory.clear();
  dotisMemory.set(
    "dotis-admin-allocation-exceptions",
    JSON.stringify(
      (s.unavailable || []).map((r, n) => ({
        ...r,
        id: "EX-" + n,
        reason: "Selected recipient unavailable",
        recipientKey: r.recipientType + ":" + r.item,
      })),
    ),
  );

  for (const [key, k] of Object.entries({
    "dotis-user-saved-items":"saved", "dotis-user-notification-prefs": "alerts",
    "dotis-user-recipient-fallback": "fallback",
  }))
    if (s.personal?.[k]) dotisMemory.set(key, JSON.stringify(s.personal[k]));
  if (s.profile.email) dotisMemory.set("dotis-user-contact-email", s.profile.email);
  dotisMemory.set(
    "dotis-admin-audit-history",
    JSON.stringify(
      s.audit.map((a, i) => {
        const related = s.items.find(
          (item) => item.id === a.subject || item.applicationRef === a.subject,
        );
        const subject = String(a.subject || "");
        return {
          id: "AUD-" + i,
          actor: a.uid,
          at: a.stamp,
          what: a.event, reason:a.reason || "",
          entity: related?.name || (/^[a-f0-9]{48}$/i.test(subject) ? "Legacy record" : subject),
          label: a.event,
        };
      }),
    ),
  );

  dotisMemory.set(
    "dotis-user-inbox-read",
    JSON.stringify(s.messages.filter((m) => m.seen).map((m) => String(m.n))),
  );
  const item = (id) => s.items.find((i) => i.id === id) || {},
    date = (d) => window.dotisFormatDate ? window.dotisFormatDate(d,{month:"short",day:"numeric",year:"numeric"}) : new Date(d).toLocaleDateString(s.personal?.locale?.language||'en-US',{timeZone:String(d).length===10?'UTC':s.personal?.locale?.zone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',month: "short", day: "numeric", year: "numeric" });
  const put = (key, value) => dotisMemory.set("dotis-demo-" + key, JSON.stringify(value));
  const charities = s.items.filter((i) => i.kind === "charity"),
    campaigns = s.items.filter((i) => i.kind === "campaign");
  const profiles = charities.map((i) => ({
    ...i,
    cause: i.category,
    desc: i.details,
    loc: i.country || i.location,
    city: i.city || "",
    country: i.country || i.location,
    verified: i.state === "approved",
    image: i.cover,
    bg: "#E8DFC8",
    tc: "#100C0A",
    status:
      i.state === "approved" ? "Verified" : i.state === "rejected" ? "Rejected" : "Under review",
    impact: new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(
      Number(i.raised) || 0,
    ) + " pts",
  }));
  const links = campaigns.map((i) => dotisCampaign(i, item(i.parent).name));
  const app = (i) => ({
    ...i,
    submitted: date(i.created),
    status: i.state.replace(/\b\w/g, (c) => c.toUpperCase()),
    ownerEmail: s.users.find((u) => u.uid === i.uid)?.email || i.uid,
    applicant: i.contact || i.uid,
    description: i.details,
    reviewReason: i.reason,
    coverImage: i.cover,
  });
  const cs = charities.map((i) => ({
      ...app(i),
      charityId: i.id,
      cause: i.category,
      city: i.city || "",
      country: i.country || i.location,
    })),
    ca = campaigns.map((i) => ({
      ...app(i),
      campaignId: i.id,
      slug: i.id,
      target: i.goal,
      charity: item(i.parent).name,
      city: i.city || "",
      country: i.country || i.location,
    }));
  const choices = s.choices.map((c) => {
    const i = item(c.item);
    return i.kind === "campaign" ? "campaign:" + i.id : "charity:" + i.name;
  });
  put("donation-recipients", choices);
  put(
    "charity-applications",
    cs.filter((i) => i.uid),
  );
  put(
    "campaign-applications",
    ca.filter((i) => i.uid),
  );
  dotisRows = s.allocations.map((r, index) => ({
    ...r,
    ref: r.ref || "DOT-" + r.month + "-" + r.uid + "-" + r.item,
    name: item(r.charity).name || "Unallocated",
    date: date(r.stamp || r.month + "-01T12:00:00Z"),
    cause: item(r.charity).category,
    status: "Completed",
  }));
  const requests = dotisRows.flatMap((r) =>
    s.requests
      .filter((q) => q.month === r.month && q.uid === r.uid && q.charity === r.charity)
      .map((q) => ({
        ...q,
        ref: r.ref,
        id: "PR-" + r.ref,
        user: s.users.find((u) => u.uid === r.uid)?.name || r.uid,
        name: r.name,
        charity: r.name,
        date: r.date,
        requested: r.date,
      })),
  );
  if (dotisPanel === "admin") {
    const users = s.users.map((u) => {
      const list = s.devices.filter((d) => d.uid === u.uid);
      return {
        ...u,
        id: u.uid,
        name: u.name || u.uid,
        email: u.email || "",
        geo: "—",
        joined: date(u.joined),
        charity: "—",
        status: u.blocked ? "Suspended" : "Active",
        devices: list.length,
        points: list.reduce((n, d) => n + d.points, 0),
        deviceList: list.map((d) => ({
          ...d,
          name: d.label || d.device,
          ip: d.ip || "—",
          consentActive: !!d.allowed && !d.paused && !d.revoked,
        })),
      };
    });
    Object.assign(D, {
      users,
      charities: profiles,
      charitySubmissions: cs,
      campaignApplications: ca,
      campaigns: links.map((i) => ({
        ...i,
        status: i.state === "approved" ? "Active" : i.state[0].toUpperCase() + i.state.slice(1),
        target: i.goal,
        start: date(i.created),
      })),
      categories: s.categories.length ? s.categories.map((c) => c.name) : D.categories,
      proofRequests: requests,
      contributions: dotisRows.map((r) => ({
        ...r,
        user: s.users.find((u) => u.uid === r.uid)?.name || r.uid,
        email: s.users.find((u) => u.uid === r.uid)?.email || "",
        campaign: item(r.item).kind === "campaign" ? item(r.item).name : "",
        charity: r.name,
        status: r.proof || r.filename ? "Recorded" : "Awaiting proof",
        proof: r.proof ? "Proof.pdf" : r.filename || "",
        proofUrl:r.proof?"#evidence-"+encodeURIComponent(r.ref):"",
      })),
      summary: {
        totalUsers: users.length,
        activeUsers: users.filter((u) => !u.blocked).length,
        verifiedCharities: profiles.filter((i) => i.verified).length,
        activeCampaigns: campaigns.filter((i) => i.state === "approved").length,
        totalPoints: users.reduce((n, u) => n + u.points, 0),
      },
    });
    if (s.preferences?.impact)
      dotisMemory.set("dotis-admin-impact-conversion", JSON.stringify(s.preferences.impact));
    for (const k of ["categories", "countries"]) if (s.preferences?.[k]) D[k] = s.preferences[k];
    dotisState = s;
    for (const m of ["users", "points", "campaigns"]) {
      const total = (prev) => {
        const v = dotisSeries(m, 30, prev);
        return m === "campaigns" ? v.at(-1) : v.reduce((a, b) => a + b, 0);
      };
      Object.assign(OVERVIEW_STATS[m], { current: total(false), previous: total(true) });
    }
    return;
  }
  CHARITIES = profiles.filter((i) => i.verified);
  CAMPAIGNS = links;
  DONATIONS = dotisRows;
  PROOF_REQS = requests;
  ACTIVITY = s.messages.map((m) => ({ text: m.message, time: m.stamp, type: "campaign" }));
  POINT_EARNINGS = s.trend.map((t) => ({ ...t, date: new Date(t.day + "T12:00:00Z") }));
  S.contactName = s.profile.name || "";
  setTimeout(() => {
    for (const [key, v] of Object.entries({
      ...s.personal?.social,
      name: s.profile.name,
      email: s.profile.email,
    })) {
      const input = document.getElementById("contact-" + key);
      if (input) {
        input.value = v || "";
        if (key === "email") input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }, 0);

  S.key = s.uid;
  S.charity = "";
  window.dotisRecipients?.(choices);
  dotisState = s;
  queueMicrotask(()=>window.dispatchEvent(new Event("dotis-ready")));
  return (MOCK[s.uid] = {
    user: { id: s.uid, email: s.profile.email || "" },
    apiKey: { value: "", masked: "••••••••••••" },
    devices: { connected: s.devices.filter((d) => !d.revoked).length },
    balance: { points: s.devices.reduce((n, d) => n + d.points, 0) },
    generatedAt: new Date().toISOString(),
  });
}
async function dotisFile(ref) {
  const r = dotisRows.find((x) => x.ref === ref);
  if (!r) return;
  try {
    const { pdf } = await dotisCall("proof", { month: r.month, charity: r.charity });
    const a = document.createElement("a");
    a.href = "data:application/pdf;base64," + pdf;
    a.download = ref + ".pdf";
    a.click();
  } catch (e) {
    alert(e.message);
  }
}
function dotisSeries(metric, days, prior = false) {
  const s = dotisState,
    day = new Date();
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(day);
    d.setUTCDate(day.getUTCDate() - days + 1 + i - (prior ? days : 0));
    const stamp = d.toISOString().slice(0, 10);
    if (!s) return 0;
    if (metric === "users") return s.users.filter((u) => u.joined?.startsWith(stamp)).length;
    if (metric === "campaigns")
      return s.items.filter(
        (t) => t.kind === "campaign" && t.state === "approved" && t.created.slice(0, 10) <= stamp,
      ).length;
    return s.trend.filter((t) => t.day === stamp).reduce((n, t) => n + t.points, 0);
  });
}
function dotisUpdates() {
  return (dotisState?.messages || []).map((m) => ({
    id: String(m.n),
    title: m.message,
    source: "Dotis",
    date: m.stamp,
    type: "REVIEW",
    copy: m.message,
  }));
}
let dotisSessionReadyResolve;
window.dotisSessionReady = new Promise((resolve) => { dotisSessionReadyResolve = resolve; });
window.addEventListener("load", async () => {
  const publicEntry = document.documentElement.classList.contains("public-entry");
  try {
    const s = await dotisCall("state");
    if (dotisState || !!s.admin !== (dotisPanel === "admin")) return;
    const data = dotisHydrate(s);
    if (s.admin) {
      document.getElementById("login-screen").style.display = "none";
      document.getElementById("app").style.display = "block";
      renderPage("overview");
    } else {
      S.full = sessionStorage.getItem("dotis-auth-identifier") || "";
      S.masked = data.apiKey.masked;
      if (!publicEntry) {
        mount(data);
        const pending = sessionStorage.getItem("dotis-demo-pending-campaign-join");
        if (pending) {
          sessionStorage.removeItem("dotis-demo-pending-campaign-join");
          window.prepareCampaignJoin?.(pending);
        }
      }
    }
  } catch (e) {
    if (e.message !== "Sign in required") console.error(e);
  } finally {
    dotisSessionReadyResolve?.({ authenticated: !!dotisState && dotisPanel === "user", publicEntry });
  }
});

document.addEventListener('click',event=>{
 const a=event.target.closest('a[href^="#evidence-"]')
 if(!a)return
 event.preventDefault()
 dotisFile(decodeURIComponent(a.getAttribute('href').slice(10)))
})

let personalWrites=Promise.resolve();
function queuePersonal(k,v){
 const owner=dotisState.uid;
 const memoryKey={saved:"dotis-user-saved-items",alerts:"dotis-user-notification-prefs",fallback:"dotis-user-recipient-fallback"}[k];
 personalWrites=personalWrites.catch(()=>{}).then(async()=>{
   if(dotisState?.uid!==owner)throw Error("Account changed before this setting was saved.");
   await dotisCall('personal',{k,v});
   if(dotisState?.uid!==owner)throw Error("Account changed before this setting was saved.");
   dotisState.personal ||= {};
   dotisState.personal[k]=v;
   if(memoryKey)dotisMemory.set(memoryKey,JSON.stringify(v));
   return v;
 });
 return personalWrites;
}
window.saveDotisPersonal=(k,v)=>queuePersonal(k,v);
if(dotisPanel==='admin'){
 let refreshing=false;
 const busy=()=>document.hidden||!dotisState?.admin||document.querySelector('input:focus,select:focus,textarea:focus,dialog[open],.modal-overlay.open,.modal-overlay.active,#edit-form')||Array.from(document.querySelectorAll('.modal,[role=dialog]')).some(el=>el.getClientRects().length);
 setInterval(async()=>{
   if(refreshing||busy())return;
   refreshing=true;
   try{
     const previous=dotisState;
     const next=await dotisCall('state');
     if(busy()||previous!==dotisState||!next.admin||next.uid!==previous.uid)return;
     const refreshedKeys=['items','users','devices','allocations','requests','messages','audit','categories','preferences','unavailable'];
     const changed=refreshedKeys.some(key=>JSON.stringify(next[key])!==JSON.stringify(previous[key]));
     if(changed){
       const top=scrollY;
       dotisHydrate(next);renderPage(currentPage);scrollTo(0,top);
     }
   }catch(e){console.warn(e.message)}finally{refreshing=false}
 },8000);
}
