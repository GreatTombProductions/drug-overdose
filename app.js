// Drug Overdose Deaths by County — Frontend
// CDC NCHS VSRR Provisional Drug Overdose Death Counts, 2020–2024

const DATA_BASE = "data/";

// --- State ---
let mode = "search";
let currentDetail = null;
let indexCache = {};
let request = 0;


function changeBadgeClass(dc, sp) {
    if (sp) return "change-sup";
    if (dc === null || dc === undefined) return "change-flat";
    if (dc > 5) return "change-up";
    if (dc < -5) return "change-down";
    return "change-flat";
}

function changeBigClass(dc) {
    if (dc === null || dc === undefined) return "neutral";
    if (dc > 0) return "up";
    if (dc < 0) return "down";
    return "neutral";
}

function fmtDeaths(n) {
    if (n === null || n === undefined) return "Suppressed";
    return n.toLocaleString("en-US");
}

function fmtChange(dc) {
    if (dc === null || dc === undefined) return "N/A";
    const sign = dc > 0 ? "+" : "";
    return sign + dc.toFixed(1) + "%";
}

// --- UI Mode ---
function setMode(m) {
    if (mode !== m) hideDetail();
    mode = m;
    document.getElementById("mode-search").classList.toggle("active", m === "search");
    document.getElementById("mode-state").classList.toggle("active", m === "state");
    document.getElementById("search-section").classList.toggle("active", m === "search");
    document.getElementById("state-section").classList.toggle("active", m === "state");
    if (m === "search") {
        document.getElementById("search-input").focus();
    } else if (m === "state") {
        loadStates();
    }
}

// --- Search ---
function handleSearch() {
    const token = ++request;
    hideDetail();
    const q = document.getElementById("search-input").value.trim();
    const container = document.getElementById("search-results");
    if (q.length === 0) { container.innerHTML = ""; return; }

    const letter = q[0].toUpperCase();
    const key = letter >= 'A' && letter <= 'Z' ? letter.toLowerCase() : "other";

    if (indexCache[key]) {
        renderSearchResults(searchIndex(indexCache[key], q), container);
        return;
    }

    container.innerHTML = '<div class="loading">Loading...</div>';
    fetchJson(`${DATA_BASE}index/${key}.json`).then(data => {
        indexCache[key] = data;
        if (token !== request) return;
        renderSearchResults(searchIndex(data, q), container);
    }).catch(() => {
        if (token !== request) return;
        container.innerHTML = '<div class="no-results">No data for this letter.</div>';
    });
}

function searchIndex(entries, q) {
    const ql = q.toLowerCase();
    return entries.filter(e => e.n.toLowerCase().includes(ql)).slice(0, 30);
}

function renderSearchResults(entries, container) {
    if (!entries || entries.length === 0) {
        container.innerHTML = '<div class="no-results">No counties match that name.</div>';
        return;
    }
    container.innerHTML = entries.map(e => {
        const cls = changeBadgeClass(e.dc, e.sp);
        const label = e.sp ? "Suppressed" : (e.d !== null ? fmtDeaths(e.d) + " deaths" : "Suppressed");
        const badge = e.sp ? "Suppressed" : fmtChange(e.dc);
        return `<div class="result-item" onclick="showDetail('${e.f}')">
            <div class="info">
                <div class="name">${esc(e.n)}</div>
                <div class="location">${esc(e.s)} — ${label}</div>
            </div>
            <span class="change-badge ${cls}">${badge}</span>
        </div>`;
    }).join('');
}

// --- State Browse ---
function loadStates() {
    const container = document.getElementById("state-list");
    container.innerHTML = '<div class="loading">Loading...</div>';

    fetchJson(`${DATA_BASE}summary.json`).then(({states}) => {
        container.innerHTML = states.map(st => {
            return `<div class="state-card" onclick="showStateCounties('${esc(st.name)}')">
                <div class="st-name">${esc(st.name)}</div>
                <div class="st-stats">
                    <span>${st.counties} counties</span>
                    ${st.suppressed > 0 ? `<span>${st.suppressed} suppressed</span>` : ''}
                </div>
            </div>`;
        }).join('');
    }).catch(() => {
        container.innerHTML = '<div class="no-results">Could not load data.</div>';
    });
}

function showStateCounties(stateName) {
    document.getElementById("state-list").style.display = "none";
    const container = document.getElementById("state-counties");
    container.style.display = "block";
    container.innerHTML = '<div class="loading">Loading...</div>';

    const stateKey = stateName.toLowerCase().replace(/\s+/g, "-");
    fetchJson(`${DATA_BASE}state/${stateKey}.json`).then(data => {
        const counties = data.entries;
        container.innerHTML = `
            <div style="margin-bottom:14px">
                <button class="back" onclick="backToStates()">← Back to all states</button>
                <h3 style="display:inline;margin-left:10px">${esc(stateName)} — ${counties.length} counties (2024)</h3>
            </div>
            ${counties.map(e => {
                const cls = changeBadgeClass(e.dc, e.sp);
                const label = e.sp ? "Suppressed" : (e.d !== null ? fmtDeaths(e.d) + " deaths" : "Suppressed");
                const badge = e.sp ? "Suppressed" : fmtChange(e.dc);
                return `<div class="result-item" onclick="showDetail('${e.f}')">
                    <div class="info">
                        <div class="name">${esc(e.n)}</div>
                        <div class="location">${label}</div>
                    </div>
                    <span class="change-badge ${cls}">${badge}</span>
                </div>`;
            }).join('')}
        `;
    }).catch(() => {
        container.innerHTML = '<div class="no-results">Could not load state data.</div>';
    });
}

function backToStates() {
    document.getElementById("state-list").style.display = "grid";
    document.getElementById("state-counties").style.display = "none";
    document.getElementById("state-counties").innerHTML = "";
}

// --- Detail ---
async function showDetail(fips) {
    const token = ++request;
    if (mode !== "search") setMode("search");
    const prefix = countyShard(fips);
    const panel = document.getElementById("detail-panel");
    panel.innerHTML = '<div class="loading">Loading...</div>';
    panel.classList.add("active");
    document.getElementById("search-results").innerHTML = "";
    document.getElementById("state-counties").innerHTML = "";
    document.getElementById("state-list").style.display = "grid";
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
        const shard = await fetchJson(`${DATA_BASE}detail/${prefix}.json`);
        if (token !== request) return;
        const d = shard[fips];
        if (!d) { panel.innerHTML = '<div class="no-results">County not found.</div>'; return; }
        currentDetail = d;
        renderDetail(d);
    } catch (e) {
        if (token !== request) return;
        panel.innerHTML = '<div class="no-results">Could not load county data.</div>';
    }
}

function renderDetail(d) {
    const panel = document.getElementById("detail-panel");
    const changeCls = changeBigClass(d.dc);

    const years = Object.keys(d.december).sort();
    panel.innerHTML = `
        <button class="back" onclick="hideDetail()">← Back to search</button>
        <h2>${esc(d.n)}, ${esc(d.s)}</h2>
        <div class="subtitle">County code ${esc(d.f)} · Provisional deaths by residence</div>
        <div class="stats-grid">
            <div class="stat-card"><div class="big">${fmtDeaths(d.d)}</div><div class="small">2024 overdose deaths</div></div>
            <div class="stat-card"><div class="big ${changeCls}">${fmtChange(d.dc)}</div><div class="small">2023 to 2024</div></div>
        </div>
        <div class="section">
          <h3>12 months ending December</h3>
          <table class="yr-table"><thead><tr><th>Year</th><th>Deaths</th></tr></thead>
          <tbody>${years.map(y => `<tr><td>${y}</td><td>${fmtDeaths(d.december[y])}</td></tr>`).join('')}</tbody></table>
          <p>CDC suppresses counts of 1–9. No percentage change is shown with a suppressed count or a zero baseline. Provisional counts may be incomplete and may change after investigation.</p>
          ${['51005','51019'].includes(d.f) ? '<p>CDC lists two names with the same code and matching annual counts. They are shown once, not added together.</p>' : ''}
        </div>`;
}

function hideDetail() {
    document.getElementById("detail-panel").classList.remove("active");
    currentDetail = null;
}

// --- Utilities ---
async function fetchJson(url) {
    const resp = await fetch(url + "?december=1");
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const items = Array.isArray(data) ? data : data.entries;
    if ((items && items.some(e => e.period !== "Dec")) || (!items && !data.states && !Object.values(data).every(e => e.december))) {
        throw new Error("Unexpected period");
    }
    return data;
}

function esc(s) {
    if (!s) return "";
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// First MD5 byte for a five-digit ASCII county FIPS. One padded block.
// Compared with every generated detail key by scripts/check_county_routes.py.
function countyShard(fips) {
    if (!/^\d{5}$/.test(fips)) throw new Error('Expected a five-digit county code');
    const words = new Int32Array(16);
    for (let i = 0; i < 5; i++) words[i >> 2] |= fips.charCodeAt(i) << (8 * (i % 4));
    words[1] |= 0x8000;
    words[14] = 40;
    const shifts = [7,12,17,22, 5,9,14,20, 4,11,16,23, 6,10,15,21];
    let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476;
    for (let i = 0; i < 64; i++) {
        const round = i >> 4;
        const k = [i, 5*i+1, 3*i+5, 7*i][round] % 16;
        const f = [(b & c) | (~b & d), (b & d) | (c & ~d), b ^ c ^ d, c ^ (b | ~d)][round];
        const sum = (a + f + words[k] + Math.floor(2**32 * Math.abs(Math.sin(i+1)))) | 0;
        const s = shifts[4*round + i%4];
        [a,b,c,d] = [d, (b + ((sum << s) | (sum >>> (32-s)))) | 0, b, c];
    }
    return ((a + 0x67452301) & 255).toString(16).padStart(2, '0');
}

// Init
setMode("search");
