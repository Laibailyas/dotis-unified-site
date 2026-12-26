const $ = (s) => document.querySelector(s),
  root = $("main"),
  admin = location.pathname.includes("admin-dashboard");
const params = new URLSearchParams(
  location.search || (window.parent !== window ? window.parent.location.search : ""),
);
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const logo = '<img class="logo" src="/dotis-logo.webp" alt="Dotis">';
const paths = [
  "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "M4 5h16v14H4zM8 10h8M8 14h5",
  "M3 20v-3q0-5 8-5t8 5v3M15 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  "M12 21 3 12C-2 5 7 0 12 7 17 0 26 5 21 12Z",
  "M12 2 3 6v6q1 6 9 10 8-4 9-10V6zM8 12l3 3 5-6",
  "M5 3h14v18H5zM9 8h6M9 12h6M9 16h4",
  "M3 10v5h4l12 5V4L7 10zM7 15l2 6",
  "M3 4v16h18M7 16v-5m5 5V6m5 10V9",
  "M4 8h16v13H4zM8 8V5h8v3M8 14l3 3 5-6",
  "M3 7h18M3 17h18M8 4v6m8 4v6",
];
const icon = (i) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' +
  paths[i] +
  '"/></svg>';
const tabs = admin
  ? [
      "Overview",
      "Action Center",
      "Users",
      "Charities",
      "Charity verification",
      "Campaign applications",
      "Campaigns",
      "Contributions",
      "Proof & transparency",
      "Categories & settings",
    ]
  : [
      "Overview",
      "Donations & Proof",
      "My Causes",
      "Submit a Charity",
      "Campaigns & Links",
      "Profile",
      "Settings",
    ];
let token = "",
  state,
  tab = 0,
  page = 0,
  query = "",
  busy = false,
  timer,
  report = [],
  join = params.get("join");
const btn = (action, label, id = "", cls = "secondary") =>
  '<button type="button" class="' +
  cls +
  '" data-action="' +
  action +
  '" data-id="' +
  esc(id) +
  '">' +
  label +
  "</button>";
const field = (name, label, type = "text", value = "", extra = "required") =>
  "<label>" +
  label +
  "<input " +
  extra +
  ' name="' +
  name +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '"></label>';
const form = (id, fields, label) =>
  '<form id="' + id + '">' + fields + "<button>" + label + "</button></form>";
const badge = (s) => '<span class="badge ' + esc(s) + '">' + esc(s) + "</span>";
const box = (title, html) => "<section><h2>" + title + "</h2>" + html + "</section>";
const row = (s) => '<div class="row">' + s + "</div>";
const sum = (rows, key) => rows.reduce((a, r) => a + r[key], 0);
const metrics = (o) =>
  '<div class="grid">' +
  Object.entries(o)
    .map(
      ([k, v]) =>
        "<section><small>" +
        k +
        '</small><span class="metric">' +
        Number(v).toLocaleString() +
        "</span></section>",
    )
    .join("") +
  "</div>";
function notice(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (t.hidden = true), 5000);
}
async function api(path, data = {}) {
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Dotis-Panel": admin ? "admin" : "user" },
    body: JSON.stringify(data),
  });
  if (r.status === 401 && token) login();
  const result = await r.json().catch(() => ({ error: "Service unavailable" }));
  if (!r.ok || result.error) throw Error(result.error || "Request failed");
  return result;
}
async function perform(fn) {
  if (busy) return;
  busy = true;
  try {
    await fn();
  } catch (e) {
    notice(e.message);
  } finally {
    busy = false;
  }
}
function login(mode = "login", uid = "") {
  scope = {};
  proofFilters.forEach((f) => {
    f.q = "";
    f.page = 0;
  });
  inboxOpen = false;
  state = null;
  token = "";
  report = [];
  tab = 0;
  page = 0;
  query = "";
  const activate = mode === "activate",
    recover = mode === "recover";
  const title = activate
    ? "Activate account"
    : recover
      ? "Reset password"
      : admin
        ? "Platform<br>control."
        : "Sign in to<br>your account";
  root.innerHTML =
    '<div class="auth"><div>' +
    form(
      mode,
      logo +
        "<p>" +
        (admin ? "Admin panel" : "User Dashboard") +
        "</p><h1>" +
        title +
        "</h1>" +
        (activate
          ? field("invite", "Invitation code")
          : field("uid", admin ? "Admin email" : "Identifier", "text", uid)) +
        (recover ? field("code", "Recovery code") : "") +
        field(
          "password",
          mode === "login" ? "Password" : "New password (12+ characters)",
          "password",
          "",
          'required minlength="12"',
        ) +
        (uid ? "<p>Save your identifier before signing in.</p>" : ""),
      mode === "login" ? "Sign in" : title,
    ) +
    "<div>" +
    (mode === "login"
      ? btn("auth", "Use a recovery code", "recover") +
        (admin ? "" : btn("auth", "Activate with an invitation", "activate"))
      : btn("auth", "Back to sign in", "login")) +
    '</div></div><div class="story">' +
    (admin ? "Make every<br>contribution count." : "Your spare internet<br>can do good.") +
    "</div></div>";
}
const name = (id) => esc(state.items.find((i) => i.id === id)?.name || id);
const url = (id) => location.origin + "/user-dashboard/index.html?c=" + encodeURIComponent(id);
function table(head, rows) {
  return (
    '<section class="scroll"><table><thead><tr>' +
    head
      .split("|")
      .map((x) => "<th>" + x + "</th>")
      .join("") +
    "</tr></thead><tbody>" +
    rows
      .map((r) => "<tr data-record>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>")
      .join("") +
    "</tbody></table></section>"
  );
}
function submission(kind) {
  const options = state.items.filter((i) => i.kind === "charity" && i.state === "approved");
  return (
    "<details><summary>Submit a " +
    kind +
    "</summary>" +
    form(
      "submit",
      '<input type="hidden" name="kind" value="' +
        kind +
        '">' +
        field("name", "Name") +
        field("details", "Public description", "text", "", 'required maxlength="2000"') +
        field("location", "City and country") +
        field("contact", "Contact email", "email", state.profile.email) +
        field("website", "Website", "url", "", 'maxlength="200"') +
        field("category", "Cause", "text", "", 'required list="causes"') +
        '<datalist id="causes">' +
        state.categories.map((c) => '<option value="' + esc(c.name) + '">').join("") +
        "</datalist>" +
        (kind === "campaign"
          ? '<label>Supporting charity<select required name="parent"><option value="">Select an approved charity</option>' +
            options
              .map((i) => '<option value="' + i.id + '">' + esc(i.name) + "</option>")
              .join("") +
            "</select></label>" +
            field("goal", "Points target", "number", "", 'required min="1"')
          : ""),
      "Submit for review",
    ) +
    "</details>"
  );
}
function itemCard(i) {
  const selected = state.choices.some((c) => c.item === i.id);
  return (
    "<article data-record><header><h2>" +
    esc(i.name) +
    "</h2>" +
    badge(i.state) +
    "</header><p>" +
    esc([i.category, i.location, i.website].filter(Boolean).join(" / ")) +
    "</p><p>" +
    esc(i.details) +
    "</p>" +
    (i.parent ? btn("campaignReport", "Performance report", i.id) : "") +
    (i.parent
      ? "<p>For " +
        name(i.parent) +
        " · " +
        i.raised +
        " / " +
        i.goal +
        " pts · " +
        i.supporters +
        " supporters</p>"
      : "") +
    (i.uid
      ? "<small>" +
        esc(i.uid) +
        " · " +
        esc(i.created.slice(0, 10)) +
        " " +
        esc(i.contact) +
        "</small>"
      : "") +
    (i.reason ? "<p>" + esc(i.reason) + "</p>" : "") +
    row(
      (admin && i.state === "pending"
        ? btn("approved", "Approve", i.id, "primary") + btn("rejected", "Reject", i.id)
        : "") +
        (i.state === "approved"
          ? (!admin
              ? btn(
                  "choose",
                  selected ? "Remove selection" : i.parent ? "Join campaign" : "Select charity",
                  i.id,
                  selected ? "secondary" : "primary",
                )
              : "") +
            (i.parent
              ? btn("copy", "Copy link", i.id) +
                '<a target="_blank" rel="noopener" href="' +
                url(i.id) +
                '">Public link ↗</a>'
              : "")
          : ""),
    ) +
    "</article>"
  );
}
function allocations(rows) {
  return table(
    "Month|User|Recipient|Charity|Points|Request status|Proof",
    rows.map((a) => {
      const index = state.allocations.indexOf(a),
        request = state.requests.find(
          (r) => r.month === a.month && r.charity === a.charity && r.uid === a.uid,
        );
      return [
        a.month,
        esc(a.uid),
        name(a.item),
        name(a.charity),
        a.points,
        badge(a.proof ? "Completed" : request?.status || "Pending"),
        a.charity === "unallocated"
          ? admin
            ? btn("resolve", "Resolve", index)
            : "Unallocated"
          : (a.proof
              ? btn("proof", "Download PDF", index)
              : admin
                ? request
                  ? btn("request", "Review", index)
                  : ""
                : request
                  ? "Requested"
                  : btn("request", "Request proof", index)) +
            (admin
              ? '<label class="upload">' +
                (a.proof ? "Replace" : "Upload") +
                ' PDF<input style="display:none" type="file" accept="application/pdf" data-index="' +
                index +
                '"></label>'
              : ""),
      ];
    }),
  );
}
let scope = {},
  inboxOpen = false;
function bell() {
  const count = (state.messages || []).filter((m) => !m.seen).length;
  return btn(
    "inbox",
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 17h16l-2-4V9a6 6 0 1 0-12 0v4zM10 20q2 3 4 0"/></svg> Notifications ' +
      count,
    "",
    "secondary bell",
  );
}
function messages() {
  const list = state.messages || [];
  return (
    '<section id="inbox"><header><h2>Notifications</h2>' +
    btn("read", "Mark all as read", list[0]?.n || 0) +
    "</header>" +
    (list
      .map(
        (m) =>
          '<p class="' +
          (m.seen ? "" : "unread") +
          '">' +
          esc(m.message) +
          "<small>" +
          esc(m.stamp) +
          " UTC</small></p>",
      )
      .join("") || "No updates yet.") +
    "</section>"
  );
}
function picker(key, label, opts) {
  return (
    "<label>" +
    label +
    '<select data-range="' +
    key +
    '">' +
    Object.entries(opts)
      .map(
        ([k, v]) =>
          '<option value="' +
          esc(k) +
          '" ' +
          ((scope[key] ?? (key === "range" ? "30" : "")) === k ? "selected" : "") +
          ">" +
          esc(v) +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
function reportData() {
  const records = state.allocations;
  const today = new Date().toISOString().slice(0, 10);
  const dates = [
    ...records.map((x) => x.month + "-01"),
    ...(state.trend || []).map((x) => x.day),
    today,
  ].sort();
  const end = scope.range === "custom" ? scope.end || today : today;
  const start =
    scope.range === "custom"
      ? scope.start || dates[0]
      : scope.range === "all"
        ? dates[0]
        : new Date(Date.parse(end) - (Number(scope.range || 30) - 1) * 86400000)
            .toISOString()
            .slice(0, 10);
  const match = (u) => !scope.user || scope.user === u;
  const rows = records.filter(
    (a) =>
      a.month >= start.slice(0, 7) &&
      a.month <= end.slice(0, 7) &&
      match(a.uid) &&
      (!scope.charity || scope.charity === a.charity) &&
      (!scope.campaign || scope.campaign === a.item) &&
      (!scope.evidence || String(a.proof) === scope.evidence),
  );
  const trend = (state.trend || []).filter((t) => match(t.uid) && t.day >= start && t.day <= end);
  const metric = scope.metric || "points";
  const series = new Map();
  for (const x of ["points", "bytes"].includes(metric) ? trend : rows) {
    const key = x.month || x.day.slice(0, scope.group === "monthly" ? 7 : 10);
    series.set(
      key,
      (series.get(key) || 0) +
        (metric === "allocated" ? x.points : metric === "records" ? 1 : x[metric]),
    );
  }
  const totals = new Map();
  for (const a of rows) totals.set(a.charity, (totals.get(a.charity) || 0) + a.points);
  return {
    start,
    end,
    metric,
    rows,
    trend,
    series: [...series].sort(([a], [b]) => a.localeCompare(b)),
    totals: [...totals].sort((a, b) => b[1] - a[1]),
  };
}
function analytics() {
  const { start, end, rows, trend, metric, series, totals } = reportData();
  const opts = (list, key = "id", field = "name") =>
    Object.fromEntries(list.map((i) => [i[key], i[field] || i[key]]));
  const metricsList = {
    points: "Points earned",
    bytes: "Bandwidth (bytes)",
    allocated: "Allocated points",
    records: "Allocation count",
  };
  const max = series.reduce((m, r) => Math.max(m, r[1]), 1);
  const controls =
    picker("range", "Period", {
      30: "Last 30 days",
      7: "Last 7 days",
      90: "Last 90 days",
      365: "Last year",
      all: "All time",
      custom: "Custom dates",
    }) +
    (scope.range === "custom"
      ? ["start", "end"]
          .map(
            (k) =>
              "<label>" +
              (k === "start" ? "From" : "To") +
              '<input data-range="' +
              k +
              '" type="date" value="' +
              (k === "start" ? start : end) +
              '"></label>',
          )
          .join("")
      : "") +
    picker("metric", "Measure", metricsList) +
    (["points", "bytes"].includes(metric)
      ? picker("group", "Group by", { daily: "Day", monthly: "Month" })
      : "") +
    (admin
      ? picker("user", "Account", { "": "All users", ...opts(state.users, "uid", "uid") })
      : "") +
    picker("charity", "Charity", {
      "": "All charities",
      ...opts(state.items.filter((i) => i.kind === "charity")),
      unallocated: "Unallocated",
    }) +
    picker("campaign", "Campaign", {
      "": "All recipients",
      ...opts(
        state.items.filter(
          (i) => i.kind === "campaign" && (!scope.charity || i.parent === scope.charity),
        ),
      ),
    }) +
    picker("evidence", "Proof", { "": "Any status", 0: "Pending", 1: "Uploaded" }) +
    btn("reset", "Reset");
  const filters = ["user", "charity", "campaign", "evidence"]
    .filter((k) => scope[k])
    .map(
      (k) =>
        k +
        " / " +
        (k === "evidence" ? (scope[k] === "1" ? "Uploaded" : "Pending") : name(scope[k])),
    )
    .join(" · ");
  const bars = series
    .map(
      ([day, value]) =>
        '<button type="button" data-action="drill" data-id="' +
        day +
        '" title="' +
        day +
        " · " +
        value.toLocaleString() +
        '" class="bar" style="--level:' +
        Math.max(1, (value / max) * 100) +
        '%"><span>' +
        value.toLocaleString() +
        "</span><small>" +
        day +
        "</small></button>",
    )
    .join("");
  return (
    '<section id="analytics" data-report="' +
    esc(state.uid + " / " + new Date().toISOString().slice(0, 10)) +
    '"><header><h2>Performance Summary</h2>' +
    row(btn("ledger", "Detailed CSV") + btn("pdf", "Print report")) +
    '</header><div class="filters">' +
    controls +
    "</div><h3>" +
    metricsList[metric] +
    "</h3><p>" +
    start +
    " to " +
    end +
    " UTC · " +
    filters +
    "</p><small>Usage covers the selected dates. Allocations cover whole months in this range. Charity, campaign and proof filters apply to allocations only.</small>" +
    (start > end
      ? "<p>Choose an end date after the start date.</p>"
      : (bars
          ? '<div class="bars">' + bars + "</div>"
          : '<p class="empty">No activity recorded in this period.</p>') +
        metrics({
          "Points earned": sum(trend, "points"),
          "Bytes shared": sum(trend, "bytes"),
          "Allocated to charities": sum(
            rows.filter((a) => a.charity !== "unallocated"),
            "points",
          ),
          Unallocated: sum(
            rows.filter((a) => a.charity === "unallocated"),
            "points",
          ),
        }) +
        "<h3>Points per charity</h3>" +
        (totals
          .map(
            ([c, v]) =>
              "<div>" +
              name(c) +
              " · " +
              v.toLocaleString() +
              ' pts<progress value="' +
              v +
              '" max="' +
              Math.max(1, sum(rows, "points")) +
              '"></progress></div>',
          )
          .join("") || "<p>No allocations for these filters.</p>") +
        '<div class="printed">' +
        series
          .map(
            ([k, v]) =>
              "<div>" +
              k +
              " · " +
              v +
              '<progress value="' +
              v +
              '" max="' +
              max +
              '"></progress></div>',
          )
          .join("") +
        '</div><details class="data"><summary>Detailed report (' +
        rows.length +
        " allocations)</summary>" +
        table("Period|" + metricsList[metric], series) +
        table(
          "Month|Identifier|Recipient|Charity|Points|Proof",
          rows.map((a) => [
            a.month,
            esc(a.uid),
            name(a.item),
            name(a.charity),
            a.points,
            a.proof ? "Uploaded" : "Pending",
          ]),
        ) +
        "</details>") +
    "</section>"
  );
}
function ledger() {
  const { start, end, metric, series, rows, trend, totals } = reportData();
  const label = (id) => state.items.find((i) => i.id === id)?.name || id;
  const lines = [
    ["Dotis", admin ? "Platform performance" : "Personal performance", state.uid],
    ["UTC", start, end],
    ["Generated", new Date().toISOString()],
    ...Object.entries(scope).map(([k, v]) => [k, label(v)]),
    ["Period", metric],
    ...series,
    ["Charity", "Points"],
    ...totals.map(([c, v]) => [label(c), v]),
    ["Month", "User", "Recipient", "Charity", "Points", "Proof"],
    ...rows.map((a) => [
      a.month,
      a.uid,
      label(a.item),
      label(a.charity),
      a.points,
      a.proof ? "Uploaded" : "Pending",
    ]),
    ["Usage date", "User", "Bytes", "Points earned"],
    ...trend.map((t) => [t.day, t.uid, t.bytes, t.points]),
  ];
  download(
    new Blob(
      [
        "\uFEFF" +
          lines
            .map((line) =>
              line
                .map(
                  (v) =>
                    '"' +
                    String(v)
                      .replace(/^\s*[=+@-]/, "'$&")
                      .replaceAll('"', '""') +
                    '"',
                )
                .join(","),
            )
            .join("\r\n"),
      ],
      { type: "text/csv" },
    ),
    "Dotis-" + start + "-" + end + ".csv",
  );
}
function printDetail() {
  const a = $("#analytics"),
    details = a.querySelector("details"),
    open = details?.open;
  if (details) details.open = true;
  document.body.classList.add("reporting");
  try {
    window.print();
  } finally {
    document.body.classList.remove("reporting");
    if (details) details.open = open;
  }
}

const proofFilters = [
  { q: "", page: 0 },
  { q: "", page: 0 },
];
function evidencePanel(i, title, rows) {
  return (
    '<div class="proofPanel"><header><h2>' +
    title +
    '</h2><input type="search" data-proofsearch="' +
    i +
    '" aria-label="Search ' +
    title +
    '" placeholder="Search…" value="' +
    esc(proofFilters[i].q) +
    '"></header>' +
    allocations(rows) +
    '<div class="proofNav"></div></div>'
  );
}
function content() {
  const { devices, items, allocations: A, users, profile, uid } = state;
  const pending = items.filter((i) => i.state === "pending"),
    approved = items.filter((i) => i.state === "approved");
  const deviceTable = () =>
    table(
      "Device|Identifier|Consent|Access|Sharing|Last report|Bytes|Points|Action",
      devices.map((d) => [
        d.device,
        esc(d.uid),
        (d.allowed ? "Granted" : "Off") + "<small>" + esc(d.changed) + "</small>",
        d.paused ? "Paused by admin" : d.allowed && !d.revoked ? "Enabled" : "Blocked",
        d.revoked ? "Revoked" : d.sharing ? "Sharing" : "Paused",
        d.seen || "Pending",
        d.bytes,
        d.points,
        d.revoked
          ? "Revoked"
          : btn(
              "consent",
              admin
                ? d.paused
                  ? "Resume"
                  : "Pause"
                : d.allowed
                  ? "Withdraw consent"
                  : "Give consent",
              d.device,
            ) + btn("revoke", "Disconnect", d.device),
      ]),
    );
  if (!tab) {
    const names = new Map();
    A.forEach((a) => names.set(a.charity, (names.get(a.charity) || 0) + a.points));
    const total = sum(
      A.filter((a) => a.charity !== "unallocated"),
      "points",
    );
    return (
      metrics(
        admin
          ? {
              Users: users.length,
              "Dotis Points": sum(devices, "points"),
              "Approved campaigns": approved.filter((i) => i.parent).length,
              "Pending review": pending.length,
            }
          : {
              "Dotis Points": sum(devices, "points"),
              "Connected devices": devices.filter((d) => !d.revoked).length,
              "Allocated points": total,
              "My causes": state.choices.length,
            },
      ) +
      box(
        "All-time points per charity",
        [...names]
          .sort((a, b) => b[1] - a[1])
          .map(
            ([id, n]) =>
              "<div data-record>" +
              name(id) +
              " · " +
              n +
              ' pts<progress value="' +
              n +
              '" max="' +
              (total || 1) +
              '"></progress></div>',
          )
          .join("") || "<p>No monthly allocations yet.</p>",
      ) +
      (admin
        ? box("Action Center", btn("tab", pending.length + " submissions to review", 1)) +
          table(
            "Top contributors|Points",
            users
              .map((u) => [
                esc(u.uid),
                sum(
                  devices.filter((d) => d.uid === u.uid),
                  "points",
                ),
              ])
              .sort((a, b) => b[1] - a[1])
              .slice(0, 10),
          )
        : deviceTable() +
          items
            .filter((i) => state.choices.some((c) => c.item === i.id))
            .map(itemCard)
            .join(""))
    );
  }
  if (admin && tab === 1)
    return (
      "<h2>Allocation exceptions</h2>" +
      allocations(A.filter((a) => a.charity === "unallocated")) +
      "<h2>Review queue</h2>" +
      pending.map(itemCard).join("") +
      "<h2>Audit</h2>" +
      table(
        "Date (UTC)|Actor|Action|Record",
        state.audit.map((a) => [a.stamp, esc(a.uid), esc(a.event), esc(a.subject)]),
      )
    );
  if (admin && tab === 2)
    return (
      box("Account activation", btn("invite", "Invite new user") + "<output></output>") +
      table(
        "Identifier|Name|Email|Joined|Devices|Points|Status|Actions",
        users.map((u) => {
          const ds = devices.filter((d) => d.uid === u.uid);
          return [
            u.uid,
            esc(u.name),
            esc(u.email),
            u.joined,
            ds.length,
            sum(ds, "points"),
            u.blocked ? "Blocked" : "Active",
            btn("block", u.blocked ? "Restore" : "Block", u.uid),
          ];
        }),
      ) +
      "<h2>Devices</h2>" +
      deviceTable()
    );
  if (admin && tab === 7) return allocations(A);
  if (admin && tab === 8)
    return (
      evidencePanel(
        0,
        "Proof requests",
        A.filter((a) => !a.proof && a.charity !== "unallocated"),
      ) +
      evidencePanel(
        1,
        "Uploaded evidence",
        A.filter((a) => a.proof),
      )
    );
  if (!admin && tab === 1) return allocations(A);
  if (!admin && tab === 5)
    return (
      box(
        esc(uid),
        form(
          "profile",
          field("name", "Name", "text", profile.name) +
            field("email", "Email", "email", profile.email),
          "Save details",
        ),
      ) +
      btn("invite", "Connect another device") +
      "<output></output>" +
      deviceTable() +
      "<h2>My submissions</h2>" +
      items
        .filter((i) => i.uid === uid)
        .map(itemCard)
        .join("")
    );
  if (tab === tabs.length - 1)
    return (
      (admin
        ? box(
            "Categories",
            form("category", field("name", "Category"), "Add category") +
              state.categories.map((c) => btn("remove", esc(c.name) + " ×", c.name)).join(""),
          )
        : "") +
      box(
        "Account security",
        (admin ? form(
          "security",
          field("current", "Current password", "password") +
            field("password", "New password", "password", "", 'minlength="12"'),
          "Change password",
        ) : "") +
          form(
            "recovery",
            field("current", admin?"Current password":"Identifier", "password"),
            "Generate recovery code",
          ) +
          "<output></output>",
      )
    );
  const kind = (admin ? tab >= 5 : tab === 4) ? "campaign" : "charity";
  return (admin ? [3, 6].includes(tab) : [3, 4].includes(tab))
    ? submission(kind) +
        items
          .filter(
            (i) =>
              i.kind === kind &&
              (admin ? i.state === "approved" : tab === 3 ? i.uid === uid : true),
          )
          .map(itemCard)
          .join("")
    : items
        .filter((i) => i.kind === kind && (admin || i.state === "approved"))
        .map(itemCard)
        .join("");
}
function render() {
  const title = tabs[tab],
    html =
      (inboxOpen ? messages() : "") +
      ([0, admin ? 6 : 4, admin ? 7 : 1].includes(tab) ? analytics() : "") +
      content();
  root.innerHTML =
    "<aside>" +
    logo +
    "<small>" +
    (admin ? "Platform" : "Dotis member") +
    "</small>" +
    tabs
      .map((t, i) =>
        btn("tab", icon(admin ? i : [0, 8, 3, 5, 6, 2, 9][i]) + t, i, i === tab ? "active" : ""),
      )
      .join("") +
    btn("logout", "Sign out", "", "") +
    '</aside><div class="content"><header class="top"><span>Dotis / ' +
    title +
    "</span>" +
    row(btn("theme", "◐ Theme") + btn("refresh", "Refresh") + bell()) +
    "</header><header><h1>" +
    title +
    "</h1>" +
    row(btn("csv", "Export CSV") + btn("print", "Save PDF")) +
    '</header><input id="filter" type="search" placeholder="Search this section"><div id="records">' +
    html +
    "</div><footer></footer></div>";
  $("#filter").value = query;
  $("#filter").hidden = tab === tabs.length - 1 || (admin && tab === 8);

  paginate();
}
function paginate() {
  if (admin && tab === 8) {
    report = [];
    document.querySelectorAll(".proofPanel").forEach((el, i) => {
      const f = proofFilters[i],
        rows = [...el.querySelectorAll("[data-record]")];
      const filtered = rows.filter((r) => r.textContent.toLowerCase().includes(f.q.toLowerCase()));
      report.push(...filtered);
      f.page = Math.max(0, Math.min(f.page, Math.ceil(filtered.length / 15) - 1));
      rows.forEach((r) => (r.hidden = true));
      filtered.slice(f.page * 15, f.page * 15 + 15).forEach((r) => (r.hidden = false));
      el.querySelector(".proofNav").innerHTML =
        filtered.length +
        " records " +
        (f.page ? btn("proofprev", "Previous", i) : "") +
        ((f.page + 1) * 15 < filtered.length ? btn("proofnext", "Next", i) : "");
    });
    return;
  }
  const rows = [...document.querySelectorAll("[data-record]:not(#analytics *)")];
  const matches = rows.filter((r) => r.textContent.toLowerCase().includes(query.toLowerCase()));
  page = Math.min(page, Math.max(0, Math.ceil(matches.length / 15) - 1));
  rows.forEach((r) => (r.hidden = true));
  matches.slice(page * 15, page * 15 + 15).forEach((r) => (r.hidden = false));
  $("footer").innerHTML =
    (matches.length || $("#records table") || !$("#records").textContent
      ? matches.length + " records"
      : "") +
    row(
      (page ? btn("page", "Previous", page - 1) : "") +
        ((page + 1) * 15 < matches.length ? btn("page", "Next", page + 1) : ""),
    );
  report = matches;
}
async function refresh() {
  state = await api("state");
  render();
}
root.oninput = (e) => {
  if (e.target.dataset.proofsearch !== undefined) {
    proofFilters[e.target.dataset.proofsearch] = { q: e.target.value, page: 0 };
    paginate();
  }
  if (e.target.id === "filter") {
    query = e.target.value;
    page = 0;
    paginate();
  }
};
root.onsubmit = (e) => {
  e.preventDefault();
  perform(async () => {
    const data = Object.fromEntries(new FormData(e.target)),
      path = e.target.id;
    if (path === "login") {
      const r = await api(path, data);
      token = String(Date.now());
      if (Boolean(r.admin) !== admin) {
        await api("logout");
        token = "";
        throw Error("Use the correct dashboard");
      }
      await refresh();
      if (join && !admin) {
        const i = state.items.find((i) => i.id === join && i.parent && i.state === "approved");
        if (i) {
          tab = 4;
          query = i.name;
          render();
          notice("Select Join campaign to confirm.");
        }
        join = "";
      }
      return;
    }
    if (path === "activate") {
      const r = await api(path, data);
      login("login", r.uid);
      notice("Account activated. Save your identifier.");
      return;
    }
    if (path === "security" && !data.password) throw Error("Enter a new password");
    if (path === "recovery") {
      const r = await api("security", data);
      $("output").textContent = "Save this one-time recovery code securely. " + r.code;
      e.target.reset();
      return;
    }
    await api(path, data);
    if (["security", "recover"].includes(path)) {
      login();
      notice("Password updated. Sign in again.");
      return;
    }
    query = "";
    page = 0;
    await refresh();
    notice(path === "submit" ? "Submitted for review" : "Saved");
  });
};
function download(blob, file) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
root.onclick = (e) =>
  perform(async () => {
    const button = e.target.closest("[data-action]");
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === "inbox") {
      inboxOpen = !inboxOpen;
      await refresh();
      return;
    }
    if (action === "read") {
      await api("inbox", { read: Number(id) });
      await refresh();
      return;
    }
    if (action === "reset") {
      scope = {};
      proofFilters.forEach((f) => {
        f.q = "";
        f.page = 0;
      });
      render();
      return;
    }
    if (action === "drill") {
      const month = id.length === 7;
      scope = {
        ...scope,
        range: "custom",
        start: month ? id + "-01" : id,
        end: month
          ? new Date(Date.UTC(+id.slice(0, 4), +id.slice(5), 0)).toISOString().slice(0, 10)
          : id,
      };
      render();
      $("#analytics details").open = true;
      return;
    }
    if (action === "campaignReport") {
      scope = { campaign: id, metric: "allocated", range: "all" };
      tab = admin ? 6 : 4;
      query = "";
      render();
      $("#analytics").scrollIntoView();
      return;
    }
    if (action === "ledger") return ledger();
    if (action === "pdf") return printDetail();
    if (action === "consent") {
      const d = state.devices.find((x) => x.device === id);
      const enabled = admin ? !!d.paused : !d.allowed;
      if (
        !confirm(
          admin
            ? "Change device access?"
            : enabled
              ? "Allow Dotis to collect bandwidth and points for this device?"
              : "Stop collection on this device?",
        )
      )
        return;
      await api("consent", { device: id, enabled });
      await refresh();
      return;
    }
    if (action === "resolve") {
      const a = state.allocations[id],
        list = state.items.filter((i) => i.kind === "charity" && i.state === "approved");
      const pick = prompt(
        "Choose a verified charity by number\n" +
          list.map((i, n) => n + 1 + " " + i.name).join("\n"),
      );
      if (!pick) return;
      const item = list[Number(pick) - 1];
      if (!item) throw Error("Invalid charity");
      const reason = prompt("Record the authority for this allocation to " + item.name);
      if (!reason) return;
      await api("resolve", { uid: a.uid, month: a.month, item: item.id, reason });
      await refresh();
      return;
    }
    if (action === "proofprev" || action === "proofnext") {
      proofFilters[id].page += action === "proofprev" ? -1 : 1;
      return paginate();
    }
    if (action === "auth") return login(id);
    if (action === "theme") {
      document.body.classList.toggle("dark");
      return;
    }
    if (action === "logout") {
      try {
        await api("logout");
      } finally {
        login();
      }
      return;
    }
    if (action === "page") {
      page = Number(id);
      paginate();
      return;
    }
    if (action === "tab") {
      scope = {};
      proofFilters.forEach((f) => {
        f.q = "";
        f.page = 0;
      });
      inboxOpen = false;
      tab = Number(id);
      page = 0;
      query = "";
      scrollTo(0, 0);
    }
    if (action === "copy") {
      await navigator.clipboard.writeText(url(id));
      notice("Campaign link copied");
      return;
    }
    if (action === "invite") {
      $("output").textContent =
        "Single-use code, valid for 15 minutes. " + (await api("invite")).invite;
      return;
    }
    if (action === "print" && $("#analytics details")) $("#analytics details").open = true;
    if (action === "csv" || action === "print") {
      report.forEach((r) => (r.hidden = false));
      try {
        if (action === "print") window.print();
        else {
          const lines = [
            ...[...document.querySelectorAll("#records .metric")].map((n) => [
              n.parentNode.firstChild.textContent,
              n.textContent,
            ]),
          ];
          let last;
          for (const r of report) {
            if (r.cells && r.parentNode !== last) {
              last = r.parentNode;
              lines.push([...r.closest("table").querySelectorAll("th")].map((x) => x.textContent));
            }
            lines.push(r.cells ? [...r.cells].map((c) => c.innerText) : [r.innerText]);
          }
          download(
            new Blob(
              [
                "\uFEFF" +
                  lines
                    .map((r) =>
                      r
                        .map(
                          (v) =>
                            '"' +
                            String(v)
                              .replace(/^\s*[=+@-]/, "'$&")
                              .replaceAll('"', '""') +
                            '"',
                        )
                        .join(","),
                    )
                    .join("\r\n"),
              ],
              { type: "text/csv" },
            ),
            "dotis.csv",
          );
        }
      } finally {
        paginate();
      }
      return;
    }
    if (action === "choose") {
      const list = new Set(state.choices.map((c) => c.item));
      if (list.has(id)) list.delete(id);
      else list.add(id);
      await api("choose", { items: [...list] });
    }
    if (action === "approved" || action === "rejected") {
      const reason = prompt(
        action === "approved"
          ? "Approve this submission? Optional note"
          : "Reason for rejecting this submission",
      );
      if (reason === null) return;
      await api("review", { id, state: action, reason: reason.trim() });
    }
    if (action === "block" || action === "revoke" || action === "remove") {
      if (!confirm("Confirm this change?")) return;
      if (action === "remove") await api("category", { name: id, remove: true });
      else if (action === "block")
        await api(action, { uid: id, blocked: !state.users.find((u) => u.uid === id).blocked });
      else await api(action, { device: id });
    }
    if (action === "proof" || action === "request") {
      const { month, charity } = state.allocations[id];
      const r = await api(action, { month, charity });
      if (action === "proof") {
        download(
          new Blob([Uint8Array.from(atob(r.pdf), (x) => x.charCodeAt(0))], {
            type: "application/pdf",
          }),
          "proof-" + month + ".pdf",
        );
        return;
      }
    }
    await refresh();
  });
root.onchange = (e) =>
  perform(async () => {
    if (e.target.dataset.range) {
      const k = e.target.dataset.range;
      scope[k] = e.target.value;
      if (k === "charity") scope.campaign = "";
      render();
      return;
    }
    if (e.target.type !== "file" || !e.target.files.length) return;
    const file = e.target.files[0];
    if (file.size > 2097152) throw Error("2 MB maximum");
    const { month, charity } = state.allocations[e.target.dataset.index];
    if (!confirm("Share this proof with all contributors to this charity for " + month + "?"))
      return;
    const pdf = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    await api("proof", { month, charity, pdf });
    await refresh();
    notice("Evidence uploaded");
  });
async function showCampaign(id) {
  const i = await api("public", { id });
  const text = i.name + " " + i.category;
  const cover = /animal|pet|wildlife/i.test(text)
    ? "animal-rescue"
    : /flood|disaster/i.test(text)
      ? "flood-relief"
      : /school|education/i.test(text)
        ? "school-kits"
        : "";
  root.innerHTML =
    '<div class="public">' +
    logo +
    "<section>" +
    (cover ? '<img class="cover" alt="" src="/covers/' + cover + '-cover.webp">' : "") +
    "<small>Community campaign</small><h1>" +
    esc(i.name) +
    "</h1><p>" +
    esc(i.location) +
    "</p><h2>" +
    esc(i.charity) +
    "</h2><p>" +
    esc(i.details) +
    "</p>" +
    i.raised +
    " points raised · " +
    i.supporters +
    " supporters" +
    (i.goal ? '<progress value="' + i.raised + '" max="' + i.goal + '"></progress>' : "") +
    row(
      '<a target="_top" href="/dashboard?join=' +
        i.id +
        '">Contribute</a>' +
        btn("copy", "Share campaign", i.id) +
        '<a target="_top" href="/download-preview/index.html">View Dotis preview</a>',
    ) +
    "</section></div>";
}
if (params.has("c")) showCampaign(params.get("c")).catch((e) => (root.textContent = e.message));
else restore();
async function restore() {
  try {
    const data = await api("state");
    if (Boolean(data.admin) !== admin) return login();
    token = String(Date.now());
    state = data;
    if (join && !admin) {
      tab = 4;
      query = state.items.find((i) => i.id === join)?.name || "";
    }
    render();
  } catch {
    login();
  }
}

setInterval(async () => {
  if (!token || !state || busy || document.hidden) return;
  const current = token;
  try {
    const { messages: list } = await api("inbox");
    if (current !== token || !state) return;
    if (list[0]?.n !== state.messages?.[0]?.n && list.length) notice(list[0].message);
    state.messages = list;
    const button = $(".bell");
    if (button) button.outerHTML = bell();
    if (inboxOpen && $("#inbox")) $("#inbox").outerHTML = messages();
  } catch {}
}, 30000);
