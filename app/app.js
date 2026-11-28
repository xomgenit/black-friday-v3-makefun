// DealBeacon v3 — app logic. Plain ES module, no framework, no network.
import { deals, boardMeta } from "./data.js";

const money = (n) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const pctOff = (d) => Math.round(((d.was - d.price) / d.was) * 100);
const saving = (d) => d.was - d.price;
const dealScore = (d) => {
  let s = pctOff(d);
  if (d.verdict.startsWith("Record low")) s += 25;
  else if (d.verdict.startsWith("Strong")) s += 10;
  else s -= 15;
  if (saving(d) >= 500) s += 10;
  else if (saving(d) >= 200) s += 5;
  return Math.max(1, Math.min(100, s));
};
const verdictClass = (v) =>
  v.startsWith("Record") ? "verdict-record" : v.startsWith("Strong") ? "verdict-strong" : "verdict-routine";
const verdictKey = (v) =>
  v.startsWith("Record") ? "record" : v.startsWith("Strong") ? "strong" : "routine";
const fmtDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${months[m - 1]} ${y}`;
};
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Group same-product listings across stores; grid shows best price once.
const groups = new Map();
for (const d of deals) {
  const key = d.group || d.id;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(d);
}
const bestOf = (list) => list.reduce((a, b) => (b.price < a.price ? b : a), list[0]);
const uniqueProducts = [...groups.values()].map((list) => ({ best: bestOf(list), list }));

const state = { q: "", cat: "", store: "", disc: 0, verdict: "", sort: "saving" };

const $ = (id) => document.getElementById(id);
const grid = $("grid"), detailEl = $("detail"), emptyEl = $("empty"), showingEl = $("showing");

function fillSelect(el, values) {
  for (const v of values) {
    const o = document.createElement("option");
    o.value = v; o.textContent = v;
    el.appendChild(o);
  }
}
fillSelect($("f-cat"), [...new Set(deals.map((d) => d.category))].sort());
fillSelect($("f-store"), [...new Set(deals.map((d) => d.store))].sort());

// Hero stats, all computed from data.
const stores = new Set(deals.map((d) => d.store));
const recordLows = uniqueProducts.filter(({ best }) => best.verdict.startsWith("Record")).length;
const totalSaving = uniqueProducts.reduce((sum, { best }) => sum + saving(best), 0);
const biggestSaving = Math.max(...uniqueProducts.map(({ best }) => saving(best)));
$("hero-lede").textContent =
  `${deals.length} deals checked ${fmtDate(boardMeta.checkedOn)} across ${stores.size} stores — ` +
  `${recordLows} of them at a record low, ${money(totalSaving)} in total savings.`;
$("hero-stats").innerHTML = [
  [String(deals.length), "deals checked"],
  [String(stores.size), "stores"],
  [String(recordLows), "record lows"],
  [money(totalSaving), "total savings"],
  [money(biggestSaving), "biggest saving"],
  [fmtDate(boardMeta.checkedOn), "checked live"],
].map(([v, l], i) => `<div class="stat${i === 3 ? " hot" : ""}"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("");
$("footer-checked").textContent = `All prices re-checked live ${boardMeta.checkedAt}. ${boardMeta.saleWindow}.`;

function matches(d) {
  if (state.cat && d.category !== state.cat) return false;
  if (state.store && d.store !== state.store) return false;
  if (pctOff(d) < state.disc) return false;
  if (state.verdict && verdictKey(d.verdict) !== state.verdict) return false;
  if (state.q) {
    const hay = `${d.title} ${d.store} ${d.category}`.toLowerCase();
    if (!hay.includes(state.q.toLowerCase())) return false;
  }
  return true;
}

const sorters = {
  saving: (a, b) => saving(b.best) - saving(a.best),
  discount: (a, b) => pctOff(b.best) - pctOff(a.best),
  "price-low": (a, b) => a.best.price - b.best.price,
  "price-high": (a, b) => b.best.price - a.best.price,
  score: (a, b) => dealScore(b.best) - dealScore(a.best),
};

function cardHtml({ best: d, list }) {
  const others = list.filter((x) => x.id !== d.id);
  const compare = others.length
    ? `<p class="compare-note">Best price · Also at ${others.map((x) => `${esc(x.store)} ${money(x.price)}`).join(", ")} — compare inside</p>`
    : "";
  return `<article class="card">
    <div class="card-top"><span class="card-store">${esc(d.store)}</span><span class="card-cat">${esc(d.category)}</span></div>
    <h3><a href="#deal-${esc(d.id)}" data-open="${esc(d.id)}">${esc(d.title)}</a></h3>
    <div class="price-row"><span class="price">${money(d.price)}</span><span class="was">${money(d.was)}</span><span class="pct">${pctOff(d)}% off</span></div>
    <div class="save">You save ${money(saving(d))}</div>
    <div><span class="verdict ${verdictClass(d.verdict)}">${esc(d.verdict)}</span></div>
    ${compare}
    <p class="card-meta">Price checked ${fmtDate(d.checked)} · Source: ${esc(d.source)}${d.note ? ` · ${esc(d.note)}` : ""}</p>
    <div class="card-actions">
      <a class="btn btn-buy" href="${esc(d.url)}" target="_blank" rel="noopener">See deal at ${esc(d.store)}</a>
      <button type="button" class="btn btn-more" data-open="${esc(d.id)}">Details</button>
    </div>
  </article>`;
}

function render() {
  const visible = uniqueProducts.filter(({ best }) => matches(best)).sort(sorters[state.sort]);
  grid.innerHTML = visible.map(cardHtml).join("");
  emptyEl.hidden = visible.length > 0;
  showingEl.textContent = `Showing ${visible.length} of ${uniqueProducts.length} products (${deals.length} store listings, all checked ${fmtDate(boardMeta.checkedOn)})`;
  grid.querySelectorAll("[data-open]").forEach((el) =>
    el.addEventListener("click", (e) => { e.preventDefault(); openDetail(el.dataset.open); }));
}

function openDetail(id) {
  const found = uniqueProducts.find(({ list }) => list.some((x) => x.id === id));
  if (!found) return;
  const d = found.list.find((x) => x.id === id) || found.best;
  const rows = [...found.list].sort((a, b) => a.price - b.price).map((x) =>
    `<tr class="${x.id === found.best.id ? "best" : ""}"><td>${esc(x.store)}${x.id === found.best.id ? " · best price" : ""}</td><td>${money(x.price)}</td><td>${pctOff(x)}% off</td><td><a href="${esc(x.url)}" target="_blank" rel="noopener">See deal</a></td></tr>`).join("");
  detailEl.innerHTML = `
    <button type="button" class="back-btn" id="back">← Back to all deals</button>
    <p class="card-store">${esc(d.store)} · ${esc(d.category)}</p>
    <h2>${esc(d.title)}</h2>
    <div class="price-row"><span class="price">${money(d.price)}</span><span class="was">${money(d.was)}</span><span class="pct">${pctOff(d)}% off</span></div>
    <div class="save">You save ${money(saving(d))}</div>
    <p><span class="verdict ${verdictClass(d.verdict)}">${esc(d.verdict)}</span></p>
    <div class="detail-grid">
      <div>
        <h4>Why we call it that</h4>
        <p>${esc(d.evidence)}</p>
        <h4>Price read from</h4>
        <p>${esc(d.source)}</p>
        <h4>Checked</h4>
        <p>${fmtDate(d.checked)} (${esc(boardMeta.checkedAt)})${d.note ? ` · ${esc(d.note)}` : ""}</p>
        <h4>Deal score: ${dealScore(d)}/100</h4>
        <div class="score-bar"><div class="score-fill" style="width:${dealScore(d)}%"></div></div>
        <p style="margin-top:14px"><a class="btn btn-buy" href="${esc(d.url)}" target="_blank" rel="noopener">See deal at ${esc(d.store)}</a></p>
      </div>
      <div>
        <h4>Same product at every store</h4>
        <table class="compare-table"><thead><tr><th>Store</th><th>Price</th><th>Discount</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      </div>
    </div>`;
  detailEl.hidden = false;
  grid.hidden = true;
  $("filters").hidden = true;
  $("how").hidden = true;
  $("back").addEventListener("click", () => {
    detailEl.hidden = true;
    grid.hidden = false;
    $("filters").hidden = false;
    $("how").hidden = false;
    location.hash = "";
  });
  window.scrollTo(0, 0);
}

function readStateFromUI() {
  state.q = $("q").value.trim();
  state.cat = $("f-cat").value;
  state.store = $("f-store").value;
  state.disc = Number($("f-disc").value);
  state.verdict = $("f-verdict").value;
  state.sort = $("f-sort").value;
}
for (const id of ["q", "f-cat", "f-store", "f-disc", "f-verdict", "f-sort"]) {
  $(id).addEventListener("input", () => { readStateFromUI(); render(); });
  $(id).addEventListener("change", () => { readStateFromUI(); render(); });
}
$("clear").addEventListener("click", () => {
  $("q").value = ""; $("f-cat").value = ""; $("f-store").value = "";
  $("f-disc").value = "0"; $("f-verdict").value = ""; $("f-sort").value = "saving";
  readStateFromUI(); render();
});

// Deep links: ?cat=TVs, ?store=Amazon, ?deal=<id>
const params = new URLSearchParams(location.search);
if (params.get("cat")) { $("f-cat").value = params.get("cat"); }
if (params.get("store")) { $("f-store").value = params.get("store"); }
readStateFromUI();
render();
if (params.get("deal")) openDetail(params.get("deal"));
