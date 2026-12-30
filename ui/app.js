"use strict";
/* ============================================================
   صاحب القهوة يحلل هاتفك
   - Real phone scan via the Tauri plugin:  plugin:phoneinfo|scan_phone
   - 8-question quiz as the secondary path
   - Tips generated from real scan findings and/or quiz answers
   - Optional AI with the user's own key (preview before send)
   Avatar faces live in avatar.js (window.FACES), loaded first.
   ============================================================ */
const $ = (id) => document.getElementById(id);
const stage = $("stage"), bubble = $("bubble"), bubbleMini = $("bubble-mini");
const FACES = window.FACES || {};
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const fmt = (v, digits = 0) => {
  const n = num(v);
  return n == null ? "—" : n.toLocaleString("ar-MA", { maximumFractionDigits: digits, minimumFractionDigits: digits });
};

/* ---------- Avatar speech + reactions ---------- */
function setFace(name) {
  if (!FACES[name]) return;
  document.querySelectorAll(".avatar-img").forEach((img) => { img.src = FACES[name]; });
}
setFace("front");

let typeTimer = null;
function say(text) {
  clearInterval(typeTimer);
  if (reducedMotion) { bubble.textContent = text; bubbleMini.textContent = text; return; }
  bubble.textContent = ""; bubbleMini.textContent = "";
  let i = 0;
  typeTimer = setInterval(() => {
    const part = text.slice(0, ++i);
    bubble.textContent = part; bubbleMini.textContent = part;
    if (i >= text.length) clearInterval(typeTimer);
  }, 22);
}
function react(kind, ms = 1800) {
  setFace(kind === "happy" ? "happy" : kind === "concerned" ? "angry" : "front");
  const floatBtn = $("float-btn");
  [stage, floatBtn].forEach((el) => el.classList.remove("happy", "concerned", "waving"));
  void stage.offsetWidth; // restart animation
  stage.classList.add(kind); floatBtn.classList.add(kind);
  setTimeout(() => {
    stage.classList.remove(kind); floatBtn.classList.remove(kind);
    if (!stage.classList.contains("thinking")) setFace("front");
  }, ms);
}
function hearts(n = 6) {
  if (reducedMotion) return;
  const box = $("hearts");
  for (let i = 0; i < n; i++) {
    const h = document.createElement("span");
    h.className = "heart"; h.textContent = ["☕", "💛", "✨"][i % 3];
    h.style.left = 20 + Math.random() * 65 + "%";
    h.style.animationDelay = i * 0.12 + "s";
    box.appendChild(h);
    setTimeout(() => h.remove(), 2200);
  }
}
const tapLines = [
  "ههه، ضغطتي عليا! يلا نفحصو الهاتف فعلياً ☕",
  "القهوة واجدة، والهاتف ديالك غادي يولي خفيف!",
  "أنا صاحب القهوة، صديقك في تسريع الهاتف 😄",
  "بغيتي نصيحة على قد هاتفك؟ دير الفحص الفعلي وأنا نعطيك الخطة كاملة.",
  "ما تنساش: تعطيل تجريبي قبل الحذف، دايماً!",
];
let tapIdx = 0;
function tapAvatar() {
  const cyc = ["happy", "surprised", "front", "angry"];
  react(tapIdx % 2 ? "waving" : "happy", 1600);
  setFace(cyc[tapIdx % cyc.length]);
  if (tapIdx % 2 === 0) hearts(5);
  say(tapLines[tapIdx++ % tapLines.length]);
}
stage.addEventListener("click", tapAvatar);
stage.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tapAvatar(); }
});

/* ---------- Bottom navigation + floating avatar ---------- */
let currentTab = "home";
/* FLIP-style flight: a clone of the avatar shrinks/grows between the
   home stage and the floating icon so it feels like the same character. */
function flyAvatar(fromRect, toRect, onDone) {
  if (reducedMotion || !fromRect || !toRect || fromRect.width === 0) { onDone?.(); return; }
  const clone = document.createElement("img");
  clone.src = $("avatar").src;
  clone.className = "fly-clone";
  clone.style.cssText = `left:${fromRect.left}px;top:${fromRect.top}px;width:${fromRect.width}px;height:${fromRect.height}px`;
  document.body.appendChild(clone);
  const dx = (toRect.left + toRect.width / 2) - (fromRect.left + fromRect.width / 2);
  const dy = (toRect.top + toRect.height / 2) - (fromRect.top + fromRect.height / 2);
  const scale = toRect.width / fromRect.width;
  requestAnimationFrame(() => {
    clone.style.transform = `translate(${dx}px,${dy}px) scale(${scale})`;
  });
  setTimeout(() => { clone.remove(); onDone?.(); }, 470);
}
function showTab(name) {
  const leavingHome = currentTab === "home" && name !== "home";
  const returningHome = currentTab !== "home" && name === "home";
  const stageRect = leavingHome ? $("avatar").getBoundingClientRect() : null;
  const floatRect = returningHome ? $("float-btn").getBoundingClientRect() : null;
  ["home", "scan", "tips", "settings"].forEach((t) => { $("tab-" + t).hidden = t !== name; });
  document.querySelectorAll(".nav-item").forEach((b) => {
    const active = b.dataset.tab === name;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", active ? "true" : "false");
  });
  const floatBox = $("float-avatar");
  if (name === "home") {
    floatBox.classList.remove("show");
    $("float-bubble").hidden = true;
    if (returningHome && !reducedMotion) {
      $("avatar").style.opacity = "0";
      flyAvatar(floatRect, $("avatar").getBoundingClientRect(), () => { $("avatar").style.opacity = ""; });
    }
    floatBox.hidden = true;
  } else {
    floatBox.hidden = false;
    if (leavingHome && !reducedMotion) {
      // icon pops in as the flying clone lands on it
      flyAvatar(stageRect, $("float-btn").getBoundingClientRect(), () => floatBox.classList.add("show"));
      setTimeout(() => floatBox.classList.add("show"), 500); // safety
    } else {
      requestAnimationFrame(() => floatBox.classList.add("show"));
    }
  }
  currentTab = name;
  window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
}
/* Tap the floating icon: speech bubble with his current line + a reaction.
   The bubble's button flies him back to the full home stage. */
$("float-btn").addEventListener("click", () => {
  const fb = $("float-bubble");
  fb.hidden = !fb.hidden;
  if (!fb.hidden) {
    react(tapIdx % 2 ? "waving" : "happy", 1600);
    if (!bubbleMini.textContent) say(tapLines[tapIdx++ % tapLines.length]);
  }
});
$("float-home").addEventListener("click", () => showTab("home"));
document.querySelectorAll(".nav-item").forEach((b) => {
  b.addEventListener("click", () => {
    showTab(b.dataset.tab);
    if (b.dataset.tab === "settings") { fillSettings(); refreshBubbleStatus(); }
  });
});

/* ---------- Tauri plugin bridge ---------- */
function getInvoke() {
  return window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke || null;
}
async function pluginCall(cmd, args) {
  const invoke = getInvoke();
  if (!invoke) throw new Error("no-tauri");
  return invoke(cmd, args);
}

/* ============================================================
   Real scan
   Data shape (plugin:phoneinfo|scan_phone):
   { available, model, manufacturer, androidVersion,
     batteryPct, batteryHealth, batteryTempC,
     ramTotalMb, ramAvailMb, storageTotalGb, storageFreeGb,
     uptimeHours, appsCount, usageAccessGranted,
     topBySize:[{name,package,sizeMb}],
     topByUsage:[{name,package,foregroundMinutes}],
     suspicious:[{name,package,score,signs:[],installedDaysAgo,installer}],
     notes:[] }
   ============================================================ */
let scan = null;        // last real scan result (null until a scan succeeds)
let scanScore = null;   // computed from real data only

/*
 * Health score — computed ONLY from real scan fields, never invented.
 * Four components, each normalised to 0..100, then a weighted average.
 * A component whose data is missing is dropped and the remaining
 * weights are re-normalised, so missing data never counts as 0 or 100.
 *
 *  1. Storage (weight 30): free% of total storage.
 *       score = clamp(freePct * 2.5)      → 40% free = 100, 20% = 50, 10% = 25
 *  2. RAM (weight 25): available% of total RAM.
 *       score = clamp(availPct * 2.2)     → ~45% available = 100, 25% = 55
 *  3. Battery (weight 25): average of the parts we actually have.
 *       health: good=100, overheat=45, dead=10, over_voltage=40,
 *               unspecified_failure=50, cold=70, unknown/other = excluded
 *       temperature: 100 at ≤35°C, then −6 per extra degree
 *               (40°C = 70, 45°C = 40, ≥52°C ≈ 0)
 *     Note: batteryPct is the charge level, NOT health — it is shown
 *     on the dashboard but deliberately excluded from the score.
 *  4. Suspicious apps (weight 20): starts at 100, each suspicious app
 *     subtracts min(20, 8 + score*0.12) where score is the plugin's
 *     0..100 suspicion score (a score-50 app costs 14, score-100 costs 20).
 *
 * Returns null when no component has data (dashboard shows "—").
 */
function computeScanScore(d) {
  const parts = []; // [score, weight]

  const freeGb = num(d.storageFreeGb), totalGb = num(d.storageTotalGb);
  if (freeGb != null && totalGb > 0) parts.push([clamp((freeGb / totalGb) * 100 * 2.5), 30]);

  const ramAvail = num(d.ramAvailMb), ramTotal = num(d.ramTotalMb);
  if (ramAvail != null && ramTotal > 0) parts.push([clamp((ramAvail / ramTotal) * 100 * 2.2), 25]);

  const batteryParts = [];
  const healthMap = { good: 100, cold: 70, unspecified_failure: 50, overheat: 45, over_voltage: 40, dead: 10, "مزيانة": 100, "باردة بزاف": 70, "فيها مشكل": 50, "سخونة بزاف": 45, "الجهد زائد": 40, "ميتة": 10 };
  const healthKey = String(d.batteryHealth || "").toLowerCase();
  if (healthKey in healthMap) batteryParts.push(healthMap[healthKey]);
  const temp = num(d.batteryTempC);
  if (temp != null) batteryParts.push(clamp(100 - Math.max(0, temp - 35) * 6));
  if (batteryParts.length) {
    parts.push([batteryParts.reduce((a, b) => a + b, 0) / batteryParts.length, 25]);
  }

  if (Array.isArray(d.suspicious)) {
    const penalty = d.suspicious.reduce(
      (sum, a) => sum + Math.min(20, 8 + clamp(num(a.score) ?? 50) * 0.12), 0);
    parts.push([clamp(100 - penalty), 20]);
  }

  if (!parts.length) return null;
  const weightSum = parts.reduce((s, [, w]) => s + w, 0);
  return Math.round(parts.reduce((s, [v, w]) => s + v * w, 0) / weightSum);
}

function verdictFor(score) {
  if (score == null) return "ما قدرناش نحسبو النقطة من هاد الفحص";
  if (score >= 80) return "ممتاز — هاتفك في صحة مزيانة";
  if (score >= 65) return "مزيان — غير شوية تحسينات";
  if (score >= 45) return "متوسط — يقدر يتحسن بزاف بالنصائح";
  return "خاصو تنظيف ومراجعة عاجلة";
}

function setRing(ringEl, score) {
  const circumference = 427.3; // 2 * pi * 68
  const pct = score == null ? 0 : clamp(score);
  ringEl.style.strokeDashoffset = String(circumference * (1 - pct / 100));
  ringEl.classList.remove("good", "mid", "bad");
  ringEl.classList.add(pct >= 65 ? "good" : pct >= 45 ? "mid" : "bad");
}

const ICONS = {
  battery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="8" width="16" height="8" rx="2"/><path d="M21.5 11v2M6 11v2M9.5 11v2"/></svg>',
  storage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg>',
  ram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="9" rx="2"/><path d="M7 7v9M11 7v9M15 7v9M6 19v-3M12 19v-3M18 19v-3"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>',
  apps: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg>',
};

function meterClass(pct) {
  return pct >= 35 ? "" : pct >= 15 ? "mid" : "bad";
}

function statCard(icon, label, value, sub, meterPct) {
  const meter = meterPct == null ? "" :
    `<div class="meter" aria-hidden="true"><div class="${meterClass(meterPct)}" style="width:${clamp(meterPct)}%"></div></div>`;
  return `<div class="stat">
    <div class="stat-head">${ICONS[icon]}<span>${esc(label)}</span></div>
    <div class="stat-value">${esc(value)}</div>
    ${sub ? `<div class="stat-sub">${esc(sub)}</div>` : ""}
    ${meter}
  </div>`;
}

function healthLabel(h) {
  const map = {
    good: "صحة البطارية مزيانة", overheat: "البطارية كتسخن", dead: "البطارية ميتة",
    over_voltage: "مشكل في جهد البطارية", unspecified_failure: "عطل غير محدد في البطارية",
    cold: "البطارية باردة بزاف", unknown: "صحة البطارية غير معروفة",
  };
  return map[String(h || "").toLowerCase()] || (h ? "صحة البطارية: " + h : "");
}

function renderScan(d) {
  scanScore = computeScanScore(d);
  $("scan-score").textContent = scanScore == null ? "—" : scanScore;
  $("scan-verdict").textContent = verdictFor(scanScore);
  const modelLine = [d.manufacturer, d.model].filter(Boolean).join(" ");
  $("scan-model").textContent =
    (modelLine || "هاتفك") + (d.androidVersion ? ` — أندرويد ${d.androidVersion}` : "");
  requestAnimationFrame(() => setRing($("ring-fill"), scanScore));

  const chipParts = [];
  if (modelLine) chipParts.push(modelLine);
  if (num(d.batteryPct) != null) chipParts.push(`البطارية ${fmt(d.batteryPct)}%`);
  if (num(d.storageFreeGb) != null) chipParts.push(`خاوي ${fmt(d.storageFreeGb, 1)} جيغا`);
  if (chipParts.length) {
    const chip = $("device-chip");
    chip.textContent = chipParts.join(" · ");
    chip.hidden = false;
  }

  const cards = [];
  const battPct = num(d.batteryPct), temp = num(d.batteryTempC);
  cards.push(statCard("battery", "البطارية",
    battPct == null ? "—" : fmt(battPct) + "%",
    [healthLabel(d.batteryHealth), temp == null ? "" : `الحرارة ${fmt(temp, 1)}°`].filter(Boolean).join(" · "),
    battPct));

  const freeGb = num(d.storageFreeGb), totalGb = num(d.storageTotalGb);
  const freePct = freeGb != null && totalGb > 0 ? (freeGb / totalGb) * 100 : null;
  cards.push(statCard("storage", "التخزين الخاوي",
    freeGb == null ? "—" : fmt(freeGb, 1) + " جيغا",
    totalGb == null ? "" : `من أصل ${fmt(totalGb, 1)} جيغا${freePct == null ? "" : ` (${fmt(freePct)}% خاوي)`}`,
    freePct));

  const ramAvail = num(d.ramAvailMb), ramTotal = num(d.ramTotalMb);
  const ramPct = ramAvail != null && ramTotal > 0 ? (ramAvail / ramTotal) * 100 : null;
  cards.push(statCard("ram", "الرام الخاوية",
    ramAvail == null ? "—" : fmt(ramAvail / 1024, 1) + " جيغا",
    ramTotal == null ? "" : `من أصل ${fmt(ramTotal / 1024, 1)} جيغا${ramPct == null ? "" : ` (${fmt(ramPct)}% خاوية)`}`,
    ramPct));

  const uptime = num(d.uptimeHours);
  cards.push(statCard("clock", "خدام بلا إعادة تشغيل",
    uptime == null ? "—" : uptime >= 48 ? fmt(uptime / 24, 1) + " يوم" : fmt(uptime, 1) + " ساعة",
    uptime != null && uptime >= 168 ? "أكثر من سيمانة — إعادة التشغيل غادي تريّحو" : "",
    null));

  cards.push(statCard("apps", "التطبيقات المثبتة",
    num(d.appsCount) == null ? "—" : fmt(d.appsCount),
    Array.isArray(d.suspicious) && d.suspicious.length
      ? `منها ${d.suspicious.length} مشبوه خاصو مراجعة` : "حتى تطبيق مشبوه ما بان",
    null));

  cards.push(statCard("phone", "الجهاز",
    modelLine || "—",
    d.androidVersion ? `أندرويد ${d.androidVersion}` : "",
    null));

  $("stat-grid").innerHTML = cards.join("");
  $("usage-access-card").hidden = d.usageAccessGranted !== false;

  const suspicious = Array.isArray(d.suspicious) ? d.suspicious : [];
  $("suspicious-block").hidden = suspicious.length === 0;
  $("suspicious-none").hidden = suspicious.length !== 0;
  $("suspicious-list").innerHTML = suspicious.map((a) => {
    const score = clamp(num(a.score) ?? 0);
    const mid = score < 60;
    const meta = [];
    if (num(a.installedDaysAgo) != null) {
      meta.push(a.installedDaysAgo === 0 ? "تثبّت اليوم" : `تثبّت قبل ${fmt(a.installedDaysAgo)} يوم`);
    }
    if (a.installer) meta.push(`المثبّت: ${a.installer}`);
    const signs = Array.isArray(a.signs) && a.signs.length
      ? `<ul class="signs">${a.signs.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : "";
    return `<article class="suspicious-card">
      <div class="app-top">
        <span class="app-name">${esc(a.name || "تطبيق بلا اسم")}</span>
        <span class="score-badge${mid ? " mid" : ""}">شبهة ${fmt(score)}/100</span>
      </div>
      <div class="app-pkg">${esc(a.package || "")}</div>
      <div class="suspicious-bar" aria-hidden="true"><div class="${mid ? "mid" : ""}" style="width:${score}%"></div></div>
      ${signs}
      ${meta.length ? `<p class="suspicious-meta">${esc(meta.join(" · "))}</p>` : ""}
      <button class="btn btn-secondary" data-open-app="${esc(a.package || "")}">افتح إعدادات التطبيق</button>
    </article>`;
  }).join("");
  document.querySelectorAll("[data-open-app]").forEach((b) => {
    b.addEventListener("click", () => openAppSettings(b.dataset.openApp));
  });

  const heavy = Array.isArray(d.topBySize) ? d.topBySize : [];
  $("heavy-block").hidden = heavy.length === 0;
  const maxSize = Math.max(1, ...heavy.map((a) => num(a.sizeMb) ?? 0));
  $("heavy-list").innerHTML = heavy.map((a) => {
    const sizeMb = num(a.sizeMb);
    const sizeLabel = sizeMb == null ? "—"
      : sizeMb >= 1024 ? fmt(sizeMb / 1024, 2) + " جيغا" : fmt(sizeMb) + " ميغا";
    return `<div class="app-row">
      <div class="app-top"><span class="app-name">${esc(a.name || a.package || "تطبيق")}</span>
      <span class="app-size">${esc(sizeLabel)}</span></div>
      <div class="app-pkg">${esc(a.package || "")}</div>
      <div class="app-bar" aria-hidden="true"><div style="width:${sizeMb == null ? 0 : clamp((sizeMb / maxSize) * 100)}%"></div></div>
    </div>`;
  }).join("");

  const usage = Array.isArray(d.topByUsage) ? d.topByUsage : [];
  $("usage-block").hidden = usage.length === 0;
  const maxMin = Math.max(1, ...usage.map((a) => num(a.foregroundMinutes) ?? 0));
  $("usage-list").innerHTML = usage.map((a) => {
    const mins = num(a.foregroundMinutes);
    const label = mins == null ? "—"
      : mins >= 60 ? `${fmt(Math.floor(mins / 60))} ساعة و${fmt(Math.round(mins % 60))} دقيقة`
      : `${fmt(mins)} دقيقة`;
    return `<div class="app-row">
      <div class="app-top"><span class="app-name">${esc(a.name || a.package || "تطبيق")}</span>
      <span class="app-size">${esc(label)}</span></div>
      <div class="app-pkg">${esc(a.package || "")}</div>
      <div class="app-bar" aria-hidden="true"><div style="width:${mins == null ? 0 : clamp((mins / maxMin) * 100)}%"></div></div>
    </div>`;
  }).join("");

  const notes = Array.isArray(d.notes) ? d.notes.filter(Boolean) : [];
  $("notes-block").hidden = notes.length === 0;
  $("notes-list").innerHTML = notes.map((n) => `<li>${esc(n)}</li>`).join("");
}

async function openAppSettings(packageName) {
  if (!packageName) return;
  try {
    await pluginCall("plugin:phoneinfo|open_app_settings", { packageName });
    say("فتحت ليك إعدادات التطبيق. إلا ما عرفتيهش وما كتستعملوش، احذفو من تما — ورد البال ما تحذفش تطبيقات النظام.");
  } catch (e) {
    react("concerned");
    say("ما قدرتش نفتح إعدادات التطبيق من هنا 😟 افتحها يدوياً: الإعدادات ← التطبيقات، وقلّب على الاسم.");
  }
}

async function openUsageAccessSettings() {
  try {
    await pluginCall("plugin:phoneinfo|open_usage_access_settings");
    say("فتحت ليك صفحة الإذن. اختار «صاحب القهوة»، فعّل «السماح بالوصول للاستعمال»، ومن بعد ارجع وعاود الفحص ☕");
  } catch (e) {
    react("concerned");
    say("ما قدرتش نفتح صفحة الإذن من هنا 😟 ديرها يدوياً: الإعدادات ← التطبيقات ← وصول خاص ← الوصول للاستعمال، وفعّل صاحب القهوة.");
  }
}

let scanning = false;
async function runScan() {
  if (scanning) return;
  scanning = true;
  showTab("scan");
  $("scan-empty").hidden = true;
  $("scan-unavailable").hidden = true;
  $("scan-dashboard").hidden = true;
  $("quiz").hidden = true;
  $("quiz-result").hidden = true;
  $("scan-loading").hidden = false;
  stage.classList.add("thinking"); setFace("surprised");
  say("كنفحص هاتفك فعلياً… كنقرا البطارية والتخزين والرام والتطبيقات، صبر معايا شوية ☕");
  try {
    const data = await pluginCall("plugin:phoneinfo|scan_phone");
    if (!data || data.available === false) throw new Error("unavailable");
    scan = data;
    $("scan-loading").hidden = true;
    $("scan-dashboard").hidden = false;
    renderScan(data);
    renderTips();
    stage.classList.remove("thinking"); setFace("front");
    const suspiciousCount = Array.isArray(data.suspicious) ? data.suspicious.length : 0;
    if (suspiciousCount > 0) {
      react("concerned", 2400);
      say(`ساليت الفحص! النقطة ${scanScore ?? "—"}/100، ولكن لقيت ${suspiciousCount} تطبيق مشبوه خاصك تراجعو لتحت — هادو هما اللي كيفتحو الإعلانات بوحدهم 😟`);
    } else if (scanScore != null && scanScore >= 65) {
      react("happy", 2600); hearts(10);
      say(`ساليت الفحص الحقيقي! نقطة صحة هاتفك ${scanScore}/100 — ${verdictFor(scanScore)}. اشرب قهوتك على خاطرك ☕`);
    } else {
      say(`ساليت الفحص الحقيقي! نقطة صحة هاتفك ${scanScore ?? "—"}/100 — ${verdictFor(scanScore)}. شوف التفاصيل لتحت والنصائح مرتبة ليك.`);
    }
  } catch (e) {
    $("scan-loading").hidden = true;
    $("scan-unavailable").hidden = false;
    stage.classList.remove("thinking"); setFace("front");
    react("concerned");
    say("الفحص الفعلي ما متوفرش في هاد النسخة 😟 ما غاديش نخترع أرقام — دير التحليل السريع بالأسئلة، والفحص الحقيقي كيخدم في تطبيق الهاتف.");
  } finally {
    scanning = false;
  }
}

/* ============================================================
   Quiz — secondary path (kept from the original app)
   ============================================================ */
const QUESTIONS = [
  { cat: "التخزين", q: "شحال بقى خاوي في تخزين هاتفك؟",
    opts: [["أكثر من النص خاوي", 100], ["بين الربع والنص", 75], ["أقل من الربع", 50], ["عامر تقريباً، كيطلع ليا تنبيه", 25]],
    tip: ["خوّي التخزين", ["الإعدادات ← العناية بالجهاز ← التخزين، وشوف شنو عامر", "مسح فيديوهات واتساب المكررة من مدير الملفات", "رفع الصور للسحابة ومسح النسخ المحلية الثقيلة"]] },
  { cat: "البطارية", q: "البطارية كيف دايرة معاك في النهار؟",
    opts: [["كتكمل النهار مرتاحة", 100], ["كتكمل بصعوبة", 75], ["كنشحن جوج مرات", 50], ["كتسالي دغيا وكتسخن", 25]],
    tip: ["ريّح البطارية", ["الإعدادات ← البطارية ← حدود الاستعمال في الخلفية، وقيّد التطبيقات الثقيلة", "نقص سطوع الشاشة وفعّل السطوع التلقائي", "شوف التطبيقات اللي كتستهلك بزاف وعطّل اللي ما كتستعملش"]] },
  { cat: "السرعة", q: "الهاتف سريع ولا كيتعطل ملي كتفتح التطبيقات؟",
    opts: [["سريع وسلس", 100], ["مقبول", 75], ["كيعلق شوية", 50], ["بطيء بزاف وكيجمد", 25]],
    tip: ["سرّع الهاتف", ["عاود شعل الهاتف مرة في السيمانة", "مسح كاش التطبيقات الثقيلة: الإعدادات ← التطبيقات ← التخزين ← مسح الكاش", "عطّل التطبيقات اللي ما كتستعملش بلا ما تحذفها"]] },
  { cat: "الحرارة", q: "الهاتف كيسخن في يدك؟",
    opts: [["لا، عادي", 100], ["غير ملي كنلعب", 75], ["كيسخن بزاف مرات", 50], ["دايماً سخون", 25]],
    tip: ["نقص الحرارة", ["حيّد الغطاء ملي كتشحن", "سد التطبيقات اللي خدامة في الخلفية بلا فايدة", "بعد على الشمس وملي كيسخن بزاف خليه يرتاح"]] },
  { cat: "التطبيقات", q: "شحال من تطبيق عندك ما كتستعملوش؟",
    opts: [["تقريباً حتى واحد", 100], ["شوية", 75], ["بزاف", 50], ["ما عارفش، عامر", 25]],
    tip: ["نظّف التطبيقات", ["الإعدادات ← التطبيقات، ورتب حسب الحجم", "عطّل تجريبياً اللي ما كتستعملش، والحذف غير من بعد التأكد", "حذر من التطبيقات المخفية اللي كتفتح إعلانات بوحدها"]] },
  { cat: "إعادة التشغيل", q: "آخر مرة عاودتي شعلتي الهاتف؟",
    opts: [["هاد السيمانة", 100], ["هاد الشهر", 75], ["من شحال هادي", 50], ["ما كنتفكرش", 25]],
    tip: ["عاود التشغيل بانتظام", ["مرة في السيمانة كافية باش تتنظف الذاكرة", "فعّل إعادة التشغيل التلقائية إلا كانت في الإعدادات"]] },
  { cat: "التحديثات", q: "التحديثات ديال النظام والتطبيقات؟",
    opts: [["محدثة كاملة", 100], ["باقي شوية", 75], ["متأخرة بزاف", 50], ["ما كنحدثش", 25]],
    tip: ["حدّث كلشي", ["الإعدادات ← تحديث البرنامج", "متجر Play ← صورة الحساب ← إدارة التطبيقات ← تحديث الكل", "التحديثات كتصلح الثغرات وكتحسن البطارية"]] },
  { cat: "الشاشة", q: "سطوع الشاشة ووقت إطفائها؟",
    opts: [["تلقائي وكيطفى دغيا", 100], ["متوسط", 75], ["عالي بزاف", 50], ["أقصى سطوع وما كيطفاش", 25]],
    tip: ["وفّر الشاشة", ["فعّل السطوع التلقائي", "خلي إطفاء الشاشة بعد 30 ثانية", "الوضع الليلي كيوفر البطارية في شاشات AMOLED"]] },
];
const GOOD = ["برافو! هادي نقطة قوة 💪", "مزيان بزاف، كمل هكذا ☕", "هاتفك غادي يشكرك على هادي!"];
const BAD = ["أويلي… هادي خاصها تتصلح 😟", "هنا كاين المشكل، غادي نعطيك الحل", "ما تخافش، عندي ليك خطة لهادي"];

let quizIdx = 0, answers = [], quizDone = false, baseScore = 0;
const applied = new Set(); // tip ids the user marked «طبّقتها»

function startQuiz() {
  quizIdx = 0; answers = []; quizDone = false;
  showTab("scan");
  $("scan-empty").hidden = true;
  $("scan-unavailable").hidden = true;
  $("scan-loading").hidden = true;
  $("scan-dashboard").hidden = true;
  $("quiz-result").hidden = true;
  $("quiz").hidden = false;
  say("يلا نجاوبو على 8 أسئلة ساهلين، وأنا نعطيك نقطة ونصائح مرتبة ☕");
  react("waving");
  showQuestion();
}
function showQuestion() {
  const item = QUESTIONS[quizIdx];
  $("qcount").textContent = `السؤال ${quizIdx + 1} من ${QUESTIONS.length} — ${item.cat}`;
  $("bar").style.width = (quizIdx / QUESTIONS.length * 100) + "%";
  $("question").textContent = item.q;
  const box = $("options"); box.innerHTML = "";
  item.opts.forEach(([label, score]) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => answer(score);
    box.appendChild(b);
  });
}
function answer(score) {
  answers[quizIdx] = score;
  if (score >= 75) { react("happy"); hearts(4); say(GOOD[quizIdx % GOOD.length]); }
  else if (score <= 25) { react("concerned"); say(BAD[quizIdx % BAD.length]); }
  else say("واخا، سجلتها. نكملو…");
  quizIdx++;
  setTimeout(() => quizIdx < QUESTIONS.length ? showQuestion() : analyzeQuiz(), 650);
}
function analyzeQuiz() {
  $("quiz").hidden = true;
  stage.classList.add("thinking"); setFace("surprised");
  say("كنحلل جواباتك… صبر معايا شوية ☕");
  setTimeout(() => {
    stage.classList.remove("thinking"); setFace("front");
    quizDone = true;
    baseScore = Math.round(answers.reduce((a, b) => a + b, 0) / answers.length);
    renderQuizResult();
    renderTips();
    $("quiz-result").hidden = false;
    const s = currentQuizScore();
    if (s >= 70) { react("happy", 2600); hearts(10); say(`نقطة صحة هاتفك ${s}/100 — ممتاز! اشرب قهوتك على خاطرك ☕`); }
    else if (s >= 40) say(`نقطة صحة هاتفك ${s}/100 — متوسط، وبشوية نصائح غادي يتحسن بزاف. شوف النصائح في التبويب لتحت.`);
    else { react("concerned", 2200); say(`نقطة صحة هاتفك ${s}/100 — خاصو تنظيف، ولكن ما تخافش: تبع النصائح بالترتيب.`); }
  }, 1400);
}
function currentQuizScore() {
  if (!quizDone) return 0;
  const bonus = QUESTIONS.reduce((sum, _q, i) =>
    applied.has("quiz-" + i) ? sum + Math.round((100 - answers[i]) / QUESTIONS.length) : sum, 0);
  return Math.min(100, baseScore + bonus);
}
function renderQuizResult() {
  const s = currentQuizScore();
  $("score").textContent = s;
  $("verdict").textContent = s >= 70 ? "ممتاز" : s >= 40 ? "متوسط — يقدر يتحسن" : "خاصو تنظيف عاجل";
  requestAnimationFrame(() => setRing($("quiz-ring-fill"), s));
  $("cats").innerHTML = QUESTIONS.map((item, i) => {
    const v = applied.has("quiz-" + i) ? 100 : answers[i];
    return `<div class="cat"><b>${esc(item.cat)}</b>
      <div class="track"><div class="fill" style="width:${v}%"></div></div>
      <span>${v}</span></div>`;
  }).join("");
}

/* ============================================================
   Tips — generated from real scan findings first, then quiz.
   Each tip: { id, title, source, steps[], priority } (lower = sooner)
   ============================================================ */
function scanTips(d) {
  const tips = [];
  const suspicious = Array.isArray(d.suspicious) ? d.suspicious : [];
  suspicious.forEach((a, i) => {
    tips.push({
      id: "suspicious-" + (a.package || i),
      priority: 1,
      title: `راجع التطبيق المشبوه: ${a.name || "تطبيق بلا اسم"}`,
      source: `من الفحص الفعلي — درجة الشبهة ${fmt(clamp(num(a.score) ?? 0))}/100`,
      steps: [
        "افتح إعدادات التطبيق من بطاقتو في تبويب الفحص وشوف واش كتعرفو",
        "إلا ما عرفتيهش وما كتستعملوش: احذفو من الإعدادات، وما تعطيه حتى إذن",
        "رد البال خاصة من إذن «الظهور فوق التطبيقات» و«إمكانية الوصول» — هادو هما اللي كيفتحو الإعلانات بوحدهم",
        "ما تحذفش تطبيقات النظام؛ إلا شكّيتي، عطّلو تجريبياً الأول",
      ],
    });
  });

  const freeGb = num(d.storageFreeGb), totalGb = num(d.storageTotalGb);
  const freePct = freeGb != null && totalGb > 0 ? (freeGb / totalGb) * 100 : null;
  const heavy = Array.isArray(d.topBySize) ? d.topBySize : [];
  if (freePct != null && (freePct < 15 || freeGb < 5)) {
    tips.push({
      id: "scan-storage", priority: 2,
      title: "التخزين قرب يعمر — خوّي شوية",
      source: `من الفحص الفعلي — بقى خاوي غير ${fmt(freeGb, 1)} جيغا (${fmt(freePct)}%)`,
      steps: [
        heavy.length ? `أثقل تطبيق عندك هو ${heavy[0].name || heavy[0].package} — شوف واش تقدر تمسح الكاش ديالو أو تحذف اللي ما كتستعملش` : "رتب التطبيقات حسب الحجم في الإعدادات وشوف الأثقل",
        "الإعدادات ← العناية بالجهاز ← التخزين، ومسح الملفات المؤقتة",
        "فيديوهات واتساب المكررة كتاكل بلاصة كبيرة — نظفها من مدير الملفات",
        "رفع الصور والفيديوهات للسحابة ومسح النسخ المحلية الثقيلة",
      ],
    });
  } else if (heavy.length && (num(heavy[0].sizeMb) ?? 0) >= 2048) {
    tips.push({
      id: "scan-heavy", priority: 5,
      title: `تطبيق ثقيل: ${heavy[0].name || heavy[0].package}`,
      source: `من الفحص الفعلي — الحجم ${fmt((num(heavy[0].sizeMb) ?? 0) / 1024, 2)} جيغا`,
      steps: [
        "إلا ما كتستعملوش بزاف، فكر تحذفو أو تعوضو بنسخة خفيفة (Lite)",
        "مسح الكاش ديالو: الإعدادات ← التطبيقات ← التخزين ← مسح الكاش",
      ],
    });
  }

  const temp = num(d.batteryTempC);
  const healthKey = String(d.batteryHealth || "").toLowerCase();
  if (temp != null && temp >= 40) {
    tips.push({
      id: "scan-temp", priority: 2,
      title: "الهاتف سخون — ريّح البطارية",
      source: `من الفحص الفعلي — حرارة البطارية ${fmt(temp, 1)}°`,
      steps: [
        "حيّد الغطاء وخلي الهاتف يرتاح شوية بعيد على الشمس",
        "سد التطبيقات الثقيلة اللي خدامة في الخلفية",
        "إلا كيسخن دايماً بلا سبب، راجع التطبيقات المشبوهة — تقدر تكون هي السبب",
      ],
    });
  }
  if (healthKey && healthKey !== "good" && healthKey !== "unknown") {
    tips.push({
      id: "scan-battery-health", priority: 3,
      title: "صحة البطارية خاصها مراجعة",
      source: `من الفحص الفعلي — ${healthLabel(d.batteryHealth)}`,
      steps: [
        "جرّب شاحن وكابل أصليين، وراقب واش المشكل باقي",
        "نقص سطوع الشاشة وفعّل السطوع التلقائي",
        "إلا البطارية منتفخة أو كتسالي دغيا بزاف، بدّلها عند تقني موثوق — ما تفتحش الهاتف بوحدك",
      ],
    });
  }

  const ramAvail = num(d.ramAvailMb), ramTotal = num(d.ramTotalMb);
  const ramPct = ramAvail != null && ramTotal > 0 ? (ramAvail / ramTotal) * 100 : null;
  if (ramPct != null && ramPct < 20) {
    tips.push({
      id: "scan-ram", priority: 4,
      title: "الرام عامرة — الهاتف غادي يثقل",
      source: `من الفحص الفعلي — خاوية غير ${fmt(ramPct)}% من الرام`,
      steps: [
        "سد التطبيقات اللي ما كتستعملش من شاشة التطبيقات الأخيرة",
        "قيّد التطبيقات اللي كتخدم في الخلفية: الإعدادات ← البطارية ← حدود الاستعمال في الخلفية",
        "عاود شعل الهاتف — كتنظف الذاكرة وكترجع السلاسة",
      ],
    });
  }

  const uptime = num(d.uptimeHours);
  if (uptime != null && uptime >= 168) {
    tips.push({
      id: "scan-uptime", priority: 6,
      title: "عاود شعل الهاتف",
      source: `من الفحص الفعلي — خدام منذ ${fmt(uptime / 24, 1)} يوم بلا إعادة تشغيل`,
      steps: [
        "إعادة تشغيل وحدة في السيمانة كافية باش تتنظف الذاكرة وتصلح بزاف ديال التعليقات",
        "فعّل إعادة التشغيل التلقائية إلا كانت متوفرة في الإعدادات",
      ],
    });
  }

  if (d.usageAccessGranted === false) {
    tips.push({
      id: "scan-usage-access", priority: 7,
      title: "فعّل إذن الوصول للاستعمال",
      source: "من الفحص الفعلي — الإذن ما مفعّلش",
      steps: [
        "اضغط «فعّل إذن الوصول للاستعمال» في تبويب الفحص",
        "اختار «صاحب القهوة» وفعّل الإذن، ومن بعد عاود الفحص",
        "بهاد الإذن غادي نعرفو شكون التطبيقات اللي كتاكل البطارية والوقت",
      ],
    });
  }

  const usage = Array.isArray(d.topByUsage) ? d.topByUsage : [];
  if (usage.length && (num(usage[0].foregroundMinutes) ?? 0) >= 240) {
    const mins = num(usage[0].foregroundMinutes);
    tips.push({
      id: "scan-usage", priority: 8,
      title: `استعمال كبير: ${usage[0].name || usage[0].package}`,
      source: `من الفحص الفعلي — ${fmt(Math.floor(mins / 60))} ساعة و${fmt(Math.round(mins % 60))} دقيقة في الواجهة`,
      steps: [
        "إلا الاستعمال مقصود، ما كاين مشكل — غير رد البال للبطارية",
        "تقدر تدير حد يومي للتطبيق من إعدادات الرفاهية الرقمية",
      ],
    });
  }
  return tips;
}

function quizTips() {
  if (!quizDone) return [];
  return QUESTIONS.map((item, i) => ({ item, i }))
    .filter(({ i }) => answers[i] < 100)
    .sort((a, b) => answers[a.i] - answers[b.i])
    .map(({ item, i }) => ({
      id: "quiz-" + i,
      priority: 10 + (100 - answers[i]) / 100,
      title: item.tip[0],
      source: `من جواباتك — ${item.cat}: ${answers[i]}/100`,
      steps: item.tip[1],
    }));
}

function allTips() {
  const seen = new Set();
  return [...(scan ? scanTips(scan) : []), ...quizTips()]
    .filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)))
    .sort((a, b) => a.priority - b.priority);
}

function renderTips() {
  const tips = allTips();
  $("tips-empty").hidden = tips.length !== 0;
  $("tips-actions").hidden = tips.length === 0 && !scan && !quizDone;
  const box = $("tips");
  box.innerHTML = "";
  tips.forEach((tip, n) => {
    const done = applied.has(tip.id);
    const div = document.createElement("article");
    div.className = "tip" + (done ? " done" : "");
    div.innerHTML = `<h3><span class="tip-num">${done ? "✓" : n + 1}</span>${esc(tip.title)}</h3>
      <p class="tip-source">${esc(tip.source)}</p>
      <ol>${tip.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`;
    const b = document.createElement("button");
    b.className = "btn btn-secondary" + (done ? " applied" : "");
    b.textContent = done ? "✓ طبّقتيها، برافو!" : "طبّقتها";
    b.disabled = done;
    b.onclick = () => {
      applied.add(tip.id);
      react("happy"); hearts(7);
      say("برافو عليك! 🎉 كمل مع النصيحة اللي جاية، وبشوية بشوية الهاتف غادي يولي خفيف.");
      renderTips();
      if (quizDone) renderQuizResult();
    };
    div.appendChild(b);
    box.appendChild(div);
  });
  if ((scan || quizDone) && tips.length === 0) {
    box.innerHTML = `<div class="card ok-card"><h2>ما عندك حتى نصيحة</h2>
      <p>هاتفك في أحسن حال حسب ${scan ? "الفحص الفعلي" : "جواباتك"} — برافو! عاود الفحص من بعد ما تثبّت تطبيقات جديدة.</p></div>`;
  }
}

/* ============================================================
   Summary (copy + AI) — includes real scan data when present
   ============================================================ */
function analysisSummary() {
  const lines = [];
  if (scan) {
    const d = scan;
    lines.push(`فحص فعلي للهاتف — نقطة الصحة: ${scanScore ?? "—"}/100 (${verdictFor(scanScore)})`);
    const modelLine = [d.manufacturer, d.model].filter(Boolean).join(" ");
    if (modelLine) lines.push(`- الجهاز: ${modelLine}${d.androidVersion ? `، أندرويد ${d.androidVersion}` : ""}`);
    if (num(d.batteryPct) != null) {
      lines.push(`- البطارية: ${fmt(d.batteryPct)}%${d.batteryHealth ? `، الصحة: ${d.batteryHealth}` : ""}${num(d.batteryTempC) != null ? `، الحرارة: ${fmt(d.batteryTempC, 1)}°` : ""}`);
    }
    if (num(d.storageFreeGb) != null && num(d.storageTotalGb) != null) {
      lines.push(`- التخزين: خاوي ${fmt(d.storageFreeGb, 1)} من ${fmt(d.storageTotalGb, 1)} جيغا`);
    }
    if (num(d.ramAvailMb) != null && num(d.ramTotalMb) != null) {
      lines.push(`- الرام: خاوية ${fmt(d.ramAvailMb)} من ${fmt(d.ramTotalMb)} ميغا`);
    }
    if (num(d.uptimeHours) != null) lines.push(`- خدام بلا إعادة تشغيل منذ ${fmt(d.uptimeHours, 1)} ساعة`);
    if (num(d.appsCount) != null) lines.push(`- التطبيقات المثبتة: ${fmt(d.appsCount)}`);
    if (d.usageAccessGranted === false) lines.push("- إذن الوصول للاستعمال: ما مفعّلش");
    const heavy = Array.isArray(d.topBySize) ? d.topBySize.slice(0, 5) : [];
    if (heavy.length) {
      lines.push("- أثقل التطبيقات: " + heavy.map((a) =>
        `${a.name || a.package} (${num(a.sizeMb) == null ? "—" : fmt(a.sizeMb) + " ميغا"})`).join("، "));
    }
    const usage = Array.isArray(d.topByUsage) ? d.topByUsage.slice(0, 5) : [];
    if (usage.length) {
      lines.push("- الأكثر استعمالاً: " + usage.map((a) =>
        `${a.name || a.package} (${num(a.foregroundMinutes) == null ? "—" : fmt(a.foregroundMinutes) + " دقيقة"})`).join("، "));
    }
    const suspicious = Array.isArray(d.suspicious) ? d.suspicious : [];
    if (suspicious.length) {
      lines.push(`- تطبيقات مشبوهة (${suspicious.length}):`);
      suspicious.forEach((a) => {
        lines.push(`  * ${a.name || "بلا اسم"} (${a.package || "—"}) — شبهة ${fmt(clamp(num(a.score) ?? 0))}/100` +
          `${Array.isArray(a.signs) && a.signs.length ? " — العلامات: " + a.signs.join("؛ ") : ""}` +
          `${num(a.installedDaysAgo) != null ? ` — تثبّت قبل ${fmt(a.installedDaysAgo)} يوم` : ""}` +
          `${a.installer ? ` — المثبّت: ${a.installer}` : ""}`);
      });
    } else if (Array.isArray(d.suspicious)) {
      lines.push("- التطبيقات المشبوهة: حتى واحد");
    }
    const notes = Array.isArray(d.notes) ? d.notes.filter(Boolean) : [];
    notes.forEach((n) => lines.push(`- ملاحظة: ${n}`));
  }
  if (quizDone) {
    if (lines.length) lines.push("");
    lines.push(`تحليل بالأسئلة — النقطة: ${currentQuizScore()}/100 (${$("verdict").textContent})`);
    QUESTIONS.forEach((item, i) =>
      lines.push(`- ${item.cat}: ${applied.has("quiz-" + i) ? 100 : answers[i]}/100`));
  }
  const doneCount = allTips().filter((t) => applied.has(t.id)).length;
  if (doneCount) lines.push(`- نصائح طبّقتها: ${doneCount}`);
  return lines.join("\n");
}

$("copy").onclick = async () => {
  const summary = analysisSummary();
  if (!summary) { say("باقي ما كاين حتى تحليل ننسخوه — دير الفحص أو الأسئلة الأول ☕"); return; }
  const text = "☕ صاحب القهوة حلل هاتفي:\n" + summary;
  try { await navigator.clipboard.writeText(text); react("happy"); say("تنسخ الملخص! لصقو فين بغيتي 📋"); }
  catch (e) { say("النسخ ما خدمش هنا، صوّر الشاشة بدالو 📸"); }
};

/* ---------- Optional AI (user's own key, on-device only) ---------- */
const AI_STORE = "coffee-guy-ai-settings";
const AI_PROVIDERS = [
  { id: "gemini", name: "Gemini", initial: "G", color: "#4D8DFF",
    desc: "ذكاء Google — عندو مفتاح مجاني، هو الأسهل للبداية.",
    url: "https://generativelanguage.googleapis.com/v1beta/openai",
    hint: "مفتاح مجاني من aistudio.google.com/apikey — صاوبو بحسابك ولصقو هنا، ما تصيفطوش في المحادثة.",
    fallback: ["gemini-2.0-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"] },
  { id: "openai", name: "OpenAI / ChatGPT", initial: "O", color: "#10A37F",
    desc: "نماذج ChatGPT من OpenAI — المفتاح كيبدا بـ sk-.",
    url: "https://api.openai.com/v1",
    hint: "المفتاح من platform.openai.com — الخدمة مدفوعة بالاستعمال.",
    fallback: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"] },
  { id: "deepseek", name: "DeepSeek", initial: "D", color: "#6E7CF2",
    desc: "نماذج DeepSeek — رخيصة وقوية في التفكير.",
    url: "https://api.deepseek.com/v1",
    hint: "المفتاح من platform.deepseek.com.",
    fallback: ["deepseek-chat", "deepseek-reasoner"] },
  { id: "openrouter", name: "OpenRouter", initial: "R", color: "#C084FC",
    desc: "مفتاح واحد لمئات النماذج من شركات مختلفة.",
    url: "https://openrouter.ai/api/v1",
    hint: "المفتاح من openrouter.ai — كاينين نماذج مجانية كتسالي بـ :free.",
    fallback: ["openai/gpt-4o-mini", "google/gemini-2.0-flash-001", "deepseek/deepseek-chat"] },
  { id: "claude", name: "Claude", initial: "C", color: "#E08A5A",
    desc: "نماذج Claude من Anthropic.",
    url: "https://api.anthropic.com/v1",
    hint: "المفتاح من console.anthropic.com — الخدمة مدفوعة بالاستعمال.",
    fallback: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-opus-4-5"] },
  { id: "custom", name: "خدمة أخرى", initial: "⚙", color: "#8FA6C4",
    desc: "أي خدمة متوافقة مع OpenAI — دخل الرابط والمفتاح بنفسك.",
    url: "", hint: "خاص الرابط يكون بصيغة OpenAI، بحال https://example.com/v1",
    fallback: [] },
];
let selectedProvider = "gemini";
let fetchedModels = [];
function aiSettings() {
  try { return JSON.parse(localStorage.getItem(AI_STORE)) || {}; } catch (e) { return {}; }
}
function providerById(id) { return AI_PROVIDERS.find((x) => x.id === id) || AI_PROVIDERS[0]; }
function inferProvider(s) {
  if (s.provider && AI_PROVIDERS.some((x) => x.id === s.provider)) return s.provider;
  const hit = AI_PROVIDERS.find((x) => x.url && s.url && s.url.startsWith(x.url));
  return hit ? hit.id : (s.url ? "custom" : "gemini");
}
function saveAiSettings(patch) {
  const s = Object.assign({}, aiSettings(), patch);
  localStorage.setItem(AI_STORE, JSON.stringify(s));
  return s;
}
function renderProviders() {
  const s = aiSettings();
  $("provider-list").innerHTML = AI_PROVIDERS.map((pr) => `
    <button type="button" class="provider-item${pr.id === selectedProvider ? " selected" : ""}"
      data-provider="${pr.id}" role="radio" aria-checked="${pr.id === selectedProvider}">
      <span class="provider-icon" style="background:${pr.color}">${pr.initial}</span>
      <span class="provider-name" dir="ltr">${pr.name}</span>
      ${s.provider === pr.id && s.key ? '<span class="provider-badge">محفوظ ✓</span>' : ""}
      <span class="provider-check" aria-hidden="true">${pr.id === selectedProvider ? "✓" : ""}</span>
    </button>`).join("");
  document.querySelectorAll(".provider-item").forEach((el) => {
    el.onclick = () => selectProvider(el.dataset.provider);
  });
}
function selectProvider(id) {
  selectedProvider = id;
  const pr = providerById(id), s = aiSettings();
  renderProviders();
  $("provider-title").textContent = pr.name;
  $("provider-desc").textContent = pr.desc;
  $("provider-hint").textContent = pr.hint;
  $("ai-url-field").hidden = id !== "custom";
  if (id === "custom") $("ai-url").value = s.provider === "custom" ? (s.url || "") : "";
  $("ai-key").value = s.provider === id ? (s.key || "") : "";
  $("ai-status").textContent = s.provider === id && s.key
    ? "المفتاح محفوظ في هاتفك" + (s.model ? "، والنموذج المختار: " + s.model : "") + ". اضغط حفظ باش تجدد النماذج."
    : "";
  if (s.provider === id && s.model) renderModels([s.model], s.model);
  else { $("model-box").hidden = true; fetchedModels = []; }
}
function fillSettings() {
  const s = aiSettings();
  selectProvider(inferProvider(s));
}
function renderModels(models, chosen) {
  fetchedModels = models;
  $("model-box").hidden = !models.length;
  const q = ($("model-search").value || "").trim().toLowerCase();
  const shown = models.filter((m) => !q || m.toLowerCase().includes(q)).slice(0, 80);
  $("model-list").innerHTML = shown.length ? shown.map((m) => `
    <button type="button" class="model-item${m === chosen ? " selected" : ""}" data-model="${m.replace(/"/g, "&quot;")}"
      role="radio" aria-checked="${m === chosen}">
      <span dir="ltr">${m}</span><span class="provider-check" aria-hidden="true">${m === chosen ? "✓" : ""}</span>
    </button>`).join("")
    : '<p class="muted small">ما لقينا حتى نموذج بهاد الاسم.</p>';
  document.querySelectorAll(".model-item").forEach((el) => {
    el.onclick = () => {
      saveAiSettings({ model: el.dataset.model });
      renderModels(fetchedModels, el.dataset.model);
      renderProviders();
      react("happy"); hearts(4);
      say("تختار النموذج " + el.dataset.model + " ✅ دابا تقدر تسول الذكاء الاصطناعي من تبويب النصائح، ولا تهضر معايا بالصوت.");
    };
  });
}
$("model-search").oninput = () => renderModels(fetchedModels, aiSettings().model || "");
async function fetchModels(pr, url, key) {
  const headers = pr.id === "claude"
    ? { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }
    : { "Authorization": "Bearer " + key };
  const res = await fetch(url.replace(/\/$/, "") + "/models", { headers });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  let ids = (data.data || []).map((m) => String(m.id || "").replace(/^models\//, "")).filter(Boolean);
  if (pr.id === "openai") ids = ids.filter((m) => /^(gpt|o\d|chatgpt)/.test(m) && !/(embedding|whisper|tts|dall-e|moderation|realtime|audio|image|transcribe)/.test(m));
  if (pr.id === "gemini") ids = ids.filter((m) => m.startsWith("gemini") && !/(embedding|aqa|imagen|veo|tts|audio)/.test(m));
  const pref = pr.fallback;
  ids.sort((a, b) => {
    const ia = pref.indexOf(a), ib = pref.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.localeCompare(b);
  });
  return [...new Set(ids)];
}
$("ai-save").onclick = async () => {
  const pr = providerById(selectedProvider);
  const key = $("ai-key").value.trim();
  const url = selectedProvider === "custom" ? $("ai-url").value.trim() : pr.url;
  if (!key) { react("concerned"); say("لصق المفتاح أولاً، من بعد اضغط حفظ 🔑"); return; }
  if (!url) { react("concerned"); say("دخل رابط الخدمة أولاً، بحال https://example.com/v1"); return; }
  const prev = aiSettings();
  saveAiSettings({ provider: selectedProvider, url, key,
    model: prev.provider === selectedProvider ? (prev.model || "") : "" });
  renderProviders();
  $("ai-status").textContent = "تحفظ المفتاح في هاتفك ✅ كنتحققو منو وكنجيبو النماذج…";
  say("تحفظ المفتاح 🔑 دابا كنجيب النماذج المتاحة ليك…");
  try {
    const models = await fetchModels(pr, url, key);
    if (!models.length) throw new Error("empty");
    const chosen = models.includes(aiSettings().model) ? aiSettings().model
      : (pr.fallback.find((m) => models.includes(m)) || models[0]);
    saveAiSettings({ model: chosen });
    $("ai-status").textContent = "المفتاح خدام ✅ لقينا " + models.length + " نموذج — اختار اللي بغيتي لتحت.";
    renderModels(models, chosen);
    react("happy"); hearts(5);
    say("المفتاح خدام ✅ جبت ليك النماذج، اختار اللي يعجبك من اللائحة لتحت 👇");
  } catch (e) {
    $("ai-status").textContent = "ما قدرناش نجيبو النماذج أوتوماتيكياً — تأكد من المفتاح والإنترنت. هاهما نماذج مقترحة تختار منها:";
    if (pr.fallback.length) {
      const chosen = pr.fallback.includes(aiSettings().model) ? aiSettings().model : pr.fallback[0];
      saveAiSettings({ model: chosen });
      renderModels(pr.fallback, chosen);
    }
    react("concerned");
    say("ما وصلناش للخدمة باش نجيبو النماذج 😟 تأكد من المفتاح والإنترنت، ولا اختار من النماذج المقترحة لتحت.");
  }
};
$("ai-clear").onclick = () => {
  localStorage.removeItem(AI_STORE); fillSettings();
  say("تمسح المفتاح من الهاتف. التطبيق باقي خدام عادي بلا بيه ☕");
};
/* One chat call for every provider (Claude uses /messages format). */
async function aiChat(system, user) {
  const s = aiSettings();
  const pr = providerById(s.provider || inferProvider(s));
  const base = (s.url || pr.url || "").replace(/\/$/, "");
  if (!base || !s.key) throw new Error("no-key");
  const models = [s.model, ...pr.fallback].filter((m, i, a) => m && a.indexOf(m) === i);
  let lastErr;
  for (const model of models) {
    try { return await aiChatOnce(base, s, model, system, user); }
    catch (e) { lastErr = e; if (!/HTTP (400|404|422)/.test(e.message)) throw e; }
  }
  throw lastErr || new Error("empty");
}
async function aiChatOnce(base, s, model, system, user) {
  if (s.provider === "claude") {
    const res = await fetch(base + "/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": s.key,
        "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({ model, max_tokens: 1024, system,
        messages: [{ role: "user", content: user }] }),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const reply = (data.content || []).map((c) => c.text || "").join("").trim();
    if (!reply) throw new Error("empty");
    return reply;
  }
  const res = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + s.key },
    body: JSON.stringify({ model, messages: [
      { role: "system", content: system }, { role: "user", content: user }] }),
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  const reply = data.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error("empty");
  return reply;
}
$("ask-ai").onclick = () => {
  const s = aiSettings();
  if (!s.key || !s.model) {
    showTab("settings"); fillSettings();
    react("waving");
    say("باش تسول الذكاء الاصطناعي، دخل مفتاحك في الإعدادات 👇 التطبيق خدام بلا بيه عادي.");
    return;
  }
  const summary = analysisSummary();
  if (!summary) { say("دير الفحص أو الأسئلة الأول، ومن بعد نسولو الذكاء الاصطناعي على النتيجة ☕"); return; }
  $("ai-text").value = summary;
  $("ai-preview").hidden = false;
  $("ai-preview").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
  say("شوف النص اللي غادي يتصيفط، إلا عجبك اضغط «صيفط دابا» 🤖");
};
$("ai-cancel").onclick = () => { $("ai-preview").hidden = true; say("واخا، ما تصيفط والو ☕"); };
$("ai-send").onclick = async () => {
  const s = aiSettings();
  $("ai-preview").hidden = true;
  stage.classList.add("thinking"); setFace("surprised");
  say("كنسول الذكاء الاصطناعي… صبر معايا 🤖");
  try {
    const reply = await aiChat(
      "نتا «صاحب القهوة»، مساعد كيهضر بالدارجة المغربية بروح خفيفة ومريحة. جاوب باختصار وبخطوات عملية مرتبة بالأهمية. ما تقترحش حذف تطبيقات النظام ولا الروت. إلا ما عرفتيش شي حاجة قولها بصراحة.",
      "هادا تحليل هاتفي:\n" + $("ai-text").value + "\nشنو أهم 3 حاجات ندير دابا باش يتحسن هاتفي؟");
    stage.classList.remove("thinking"); setFace("front");
    react("happy"); hearts(6);
    say(reply);
  } catch (e) {
    stage.classList.remove("thinking"); setFace("front");
    react("concerned");
    say("ما وصلنيش جواب من الذكاء الاصطناعي 😟 تأكد من المفتاح والنموذج والإنترنت، وعاود المحاولة. التحليل ديالي باقي خدام بلا بيه ☕");
  }
};


/* ============================================================
   Floating bubble over other apps (overlay permission rules)
   ============================================================ */
let bubbleRunning = false;
async function refreshBubbleStatus(note) {
  const el = $("bubble-status"), btn = $("btn-bubble-toggle");
  try {
    const s = await pluginCall("plugin:phoneinfo|overlay_status");
    if (!s || s.available === false) {
      el.textContent = "الحالة: الفقاعة فوق التطبيقات كاينة غير في أندرويد.";
      btn.disabled = true; return;
    }
    bubbleRunning = !!s.running;
    el.textContent = "الحالة: " + (s.running ? "الفقاعة خدامة فوق التطبيقات ☕"
      : s.granted ? "الإذن معطي، الفقاعة واقفة. اضغط «شغّل الفقاعة»."
      : "إذن «الظهور فوق التطبيقات» ما معطيش بعد — افتحو من الزر لتحت ووافق بنفسك.");
    btn.textContent = s.running ? "وقف الفقاعة" : "شغّل الفقاعة ☕";
    if (note) say(note);
  } catch (e) {
    el.textContent = "الحالة: ما قدرناش نتحققو هنا — الفقاعة كتخدم في تطبيق أندرويد.";
  }
}
$("btn-bubble-permission").onclick = async () => {
  try {
    const s = await pluginCall("plugin:phoneinfo|open_overlay_settings");
    say(s?.note || "فعّل «الظهور فوق التطبيقات» لصاحب القهوة، ومن بعد ارجع واضغط «شغّل الفقاعة» ☕");
  } catch (e) {
    say("افتحها يدوياً: الإعدادات ← التطبيقات ← وصول خاص ← الظهور فوق التطبيقات، وفعّل صاحب القهوة.");
  }
  setTimeout(() => refreshBubbleStatus(), 1500);
};
$("btn-bubble-toggle").onclick = async () => {
  try {
    const s = await pluginCall(bubbleRunning
      ? "plugin:phoneinfo|stop_bubble" : "plugin:phoneinfo|start_bubble");
    if (s && s.available === false) { say(s.note); return; }
    if (s && !s.granted && !bubbleRunning) {
      react("concerned");
      say(s.note || "خاص إذن «الظهور فوق التطبيقات» أولاً 👇");
    } else {
      react("happy"); hearts(5);
      say(s?.note || (bubbleRunning ? "توقفات الفقاعة ☕" : "الفقاعة بدات ☕ جرّها لعلامة ✕ لتحت باش توقفها"));
    }
  } catch (e) {
    say("ما قدرناش نشغلو الفقاعة من هنا 😟 تأكد أنك في تطبيق أندرويد وأن الإذن مفعّل.");
  }
  setTimeout(() => refreshBubbleStatus(), 600);
};

/* ============================================================
   Voice talk: mic -> SpeechRecognizer -> reply (+ TTS)
   With user API key: question + scan summary go to their AI
   (they already consented by setting the key; summary shown in
   bubble). Without key: local Darija rules from real scan data.
   ============================================================ */
let listening = false, speaking = false;
function localVoiceReply(q) {
  const s = scan;
  const has = (...words) => words.some((w) => q.includes(w));
  if (has("مشبوه", "إعلان", "اعلان", "فيروس", "مخفي", "كيفتح بوحدو")) {
    if (!s) return { face: "surprised", text: "باش نكشف التطبيقات المشبوهة خاصني الفحص الفعلي أولاً. اضغط «افحص هاتفي فعلياً» وأنا نقلب ليك عليهم 🕵️", action: "scan" };
    const sus = Array.isArray(s.suspicious) ? s.suspicious : [];
    if (!sus.length) return { face: "happy", text: "فحصت التطبيقات وما لقيت حتى مشبوه بعلامات قوية ✅ بقى حذر من التطبيقات اللي كتثبت من برا المتجر." };
    return { face: "angry", text: `لقيت ${sus.length} تطبيق مشبوه، أخطرهم ${sus[0].name || "بلا اسم"} بشبهة ${fmt(clamp(num(sus[0].score) ?? 0))} على 100. شوف التفاصيل في تبويب الفحص، وما تعطيه حتى إذن.`, action: "scan-tab" };
  }
  if (has("بطارية", "كتشارجا", "الشحن", "كتسالي")) {
    if (!s || num(s.batteryPct) == null) return { face: "surprised", text: "ما عنديش أرقام البطارية بعد. دير الفحص الفعلي وأنا نقول ليك الشحن والصحة والحرارة بالضبط 🔋", action: "scan" };
    return { face: "front", text: `بطاريتك ${fmt(s.batteryPct)} في المائة${s.batteryHealth ? "، صحتها " + s.batteryHealth : ""}${num(s.batteryTempC) != null ? "، حرارتها " + fmt(s.batteryTempC, 1) + " درجة" : ""}. نقص السطوع وقيّد التطبيقات الثقيلة في الخلفية باش تطول معاك.` };
  }
  if (has("تخزين", "عامر", "مساحة", "ذاكرة ممتلئة", "مليان")) {
    if (!s || num(s.storageFreeGb) == null) return { face: "surprised", text: "باش نعرف التخزين بالضبط خاص الفحص الفعلي. اضغط الزر وأنا نحسب ليك شحال خاوي وشكون عامر 💾", action: "scan" };
    const heavy = Array.isArray(s.topBySize) ? s.topBySize[0] : null;
    return { face: "front", text: `التخزين الخاوي ${fmt(s.storageFreeGb, 1)} جيغا من ${fmt(s.storageTotalGb, 1)}.${heavy ? " أثقل تطبيق هو " + (heavy.name || heavy.package) + " بحوالي " + fmt(num(heavy.sizeMb) ?? 0) + " ميغا، مسح الكاش ديالو أول حاجة." : ""}` };
  }
  if (has("بطيء", "ثقيل", "كيعلق", "سرعة", "تسريع", "خفيف")) {
    if (!s) return { face: "surprised", text: "الهاتف بطيء؟ نفحصوه فعلياً أولاً باش نعرف السبب الحقيقي: رام عامرة، تخزين عامر، ولا تطبيق مشبوه. اضغط «افحص هاتفي فعلياً» ⚡", action: "scan" };
    return { face: "front", text: `نقطة صحة هاتفك ${scanScore ?? "—"} على 100. الرام الخاوية ${num(s.ramAvailMb) != null ? fmt(s.ramAvailMb) + " ميغا" : "ما معروفاش"}، والتخزين الخاوي ${num(s.storageFreeGb) != null ? fmt(s.storageFreeGb, 1) + " جيغا" : "ما معروفش"}. عاود شعل الهاتف، مسح كاش التطبيقات الثقيلة، وعطّل اللي ما كتستعملش — وشوف الخطة كاملة في تبويب النصائح.`, action: "tips" };
  }
  if (has("سلام", "أهلا", "اهلا", "صباح", "مساء")) {
    return { face: "happy", text: "أهلاً بيك! أنا صاحب القهوة ☕ سولني على البطارية، التخزين، علاش الهاتف بطيء، ولا التطبيقات المشبوهة." };
  }
  if (has("شكرا", "برافو", "مزيان")) {
    return { face: "happy", text: "العفو! القهوة عليا، والهاتف الخفيف عليك ☕💛" };
  }
  const hasKey = !!aiSettings().key;
  return { face: "surprised", text: s
    ? `سمعتك: «${q}». نقدر نجاوبك بالضبط على البطارية، التخزين، البطء، والتطبيقات المشبوهة.${hasKey ? "" : " وإلا دخلتي مفتاح الذكاء الاصطناعي في الإعدادات، نجاوبك على أي سؤال."}`
    : `سمعتك: «${q}». دير الفحص الفعلي أولاً، ومن بعد سولني على البطارية ولا التخزين ولا البطء وأنا نجاوبك بالأرقام الحقيقية.` };
}
async function speakReply(text) {
  speaking = true;
  $("btn-voice").textContent = "وقف الصوت ⏹️";
  try { await pluginCall("plugin:phoneinfo|speak_text", { text }); }
  catch (e) { /* bubble text already shown */ }
  // TTS duration unknown; reset button after rough estimate.
  setTimeout(() => { speaking = false; $("btn-voice").textContent = "هضر مع صاحب القهوة 🎙️"; },
    Math.min(20000, 2500 + text.length * 90));
}
async function voiceReply(question) {
  const s = aiSettings();
  if (s.key && s.url && s.model) {
    stage.classList.add("thinking"); setFace("surprised");
    say("سمعتك! كنسول الذكاء الاصطناعي… 🤖");
    try {
      const summary = analysisSummary() || "ما كاين حتى فحص بعد.";
      const reply = await aiChat(
        "نتا «صاحب القهوة»، مساعد كيهضر بالدارجة المغربية بروح خفيفة. جاوب باختصار شديد (جوج حتى 3 جمل) حيت الجواب غادي يتقرا بالصوت. ما تقترحش حذف تطبيقات النظام ولا الروت.",
        "تحليل هاتفي:\n" + summary + "\n\nسؤالي بالصوت: " + question);
      stage.classList.remove("thinking");
      react("happy"); hearts(5); say(reply);
      await speakReply(reply);
      return;
    } catch (e) {
      stage.classList.remove("thinking");
      say("المفتاح محفوظ ولكن ما وصلناش للذكاء الاصطناعي دابا 😟 غادي نجاوبك محلياً، وتأكد من الإنترنت ولا بدّل النموذج في الإعدادات.");
      await new Promise((r) => setTimeout(r, 900));
    }
  }
  const r = localVoiceReply(question);
  setFace(r.face === "angry" ? "angry" : r.face);
  if (r.face === "happy") { react("happy"); hearts(5); }
  else if (r.face === "angry") react("concerned");
  say(r.text);
  if (r.action === "scan-tab") showTab("scan");
  if (r.action === "tips") showTab("tips");
  await speakReply(r.text);
}
$("btn-voice").onclick = async () => {
  if (speaking) {
    speaking = false;
    $("btn-voice").textContent = "هضر مع صاحب القهوة 🎙️";
    try { await pluginCall("plugin:phoneinfo|stop_speaking"); } catch (e) {}
    say("واخا، سكت ☕");
    return;
  }
  if (listening) return;
  listening = true;
  stage.classList.add("thinking"); setFace("surprised");
  $("btn-voice").textContent = "كنسمع ليك… 🎙️ هضر دابا";
  say("كنسمع ليك 🎙️ هضر بالدارجة: «هاتفي بطيء» ولا «شنو حالة البطارية؟»");
  try {
    const r = await pluginCall("plugin:phoneinfo|start_listening");
    stage.classList.remove("thinking");
    if (!r || r.available === false) {
      setFace("front");
      say(r?.note || "الهضرة بالصوت كاينة في تطبيق أندرويد 🎙️");
    } else if (!r.text) {
      react("concerned");
      say(r.note || "ما سمعتكش مزيان 😅 عاود المحاولة");
    } else {
      await voiceReply(r.text);
    }
  } catch (e) {
    stage.classList.remove("thinking"); setFace("front");
    say("ما قدرناش نشغلو الميكروفون هنا 😟 الهضرة بالصوت كتخدم في تطبيق أندرويد من بعد إذن الميكروفون.");
  } finally {
    listening = false;
    if (!speaking) $("btn-voice").textContent = "هضر مع صاحب القهوة 🎙️";
  }
};

/* ---------- Wiring ---------- */
["btn-scan", "btn-scan-2", "btn-scan-3", "btn-scan-retry", "btn-rescan"]
  .forEach((id) => { $(id).onclick = runScan; });
["btn-quiz", "btn-quiz-2", "btn-quiz-3", "btn-quiz-4"]
  .forEach((id) => { $(id).onclick = startQuiz; });
$("again").onclick = startQuiz;
$("quiz-cancel").onclick = () => {
  $("quiz").hidden = true;
  if (scan) $("scan-dashboard").hidden = false;
  else $("scan-empty").hidden = false;
  say("واخا، رجعنا. الفحص الفعلي هو الأقوى إلا بغيتي أرقام حقيقية ☕");
};
$("btn-goto-tips").onclick = () => showTab("tips");
$("btn-goto-tips-2").onclick = () => showTab("tips");
$("btn-usage-access").onclick = openUsageAccessSettings;
$("btn-usage-access-2").onclick = openUsageAccessSettings;

/* ---------- Init ---------- */
renderTips();
say("أهلاً بيك! أنا صاحب القهوة ☕ اضغط «افحص هاتفي فعلياً» وأنا نقرا حالة هاتفك الحقيقية — البطارية، التخزين، الرام والتطبيقات المشبوهة — ونعطيك خطة بالدارجة. واضغط عليا إلا بغيتي تضحك شوية!");
react("waving", 2400);
