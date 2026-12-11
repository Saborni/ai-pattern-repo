(() => {
  "use strict";

  const VIEW_W = 880;
  const VIEW_H = 360;
  const NODE_W = 140;
  const SVG_NS = "http://www.w3.org/2000/svg";

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const main = $("#main");

  const state = { pattern: null, idx: -1, timer: null, speed: 1 };

  /* ───────────── helpers ───────────── */

  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  function highlight(code) {
    return esc(code)
      .replace(/("[^"\n]*"|'[^'\n]*')/g, '<span class="tk-str">$1</span>')
      .replace(/\b(def|return|for|in|if|not|while|raise|import|from|async|await|lambda|with|else)\b/g, '<span class="tk-kw">$1</span>')
      .replace(/(#[^\n]*)/g, '<span class="tk-com">$1</span>')
      .replace(/(@\w+(?:\.\w+)*)/g, '<span class="tk-dec">$1</span>');
  }

  const nodeH = (n) => (n.sub ? 52 : 42);

  function boundary(n, toward) {
    const dx = toward.x - n.x;
    const dy = toward.y - n.y;
    if (!dx && !dy) return { x: n.x, y: n.y };
    const hw = NODE_W / 2 + 5;
    const hh = nodeH(n) / 2 + 5;
    const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return { x: n.x + dx * t, y: n.y + dy * t };
  }

  function edgeGeometry(a, b, bend = 0) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const ctrl = { x: (a.x + b.x) / 2 + nx * bend * 2, y: (a.y + b.y) / 2 + ny * bend * 2 };
    const p0 = boundary(a, bend ? ctrl : b);
    const p2 = boundary(b, bend ? ctrl : a);
    const d = bend
      ? `M${p0.x},${p0.y} Q${ctrl.x},${ctrl.y} ${p2.x},${p2.y}`
      : `M${p0.x},${p0.y} L${p2.x},${p2.y}`;
    const c = bend ? ctrl : { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
    const mid = { x: 0.25 * p0.x + 0.5 * c.x + 0.25 * p2.x, y: 0.25 * p0.y + 0.5 * c.y + 0.25 * p2.y };
    return { d, mid };
  }

  /* ───────────── diagram ───────────── */

  function diagramSVG(p) {
    const byId = Object.fromEntries(p.nodes.map((n) => [n.id, n]));

    const edges = p.edges
      .map((e) => {
        const { d, mid } = edgeGeometry(byId[e.from], byId[e.to], e.bend || 0);
        const label = e.label
          ? `<g class="edge-label"><rect x="${mid.x - e.label.length * 3.4 - 6}" y="${mid.y - 10}" width="${e.label.length * 6.8 + 12}" height="20" rx="10"/><text x="${mid.x}" y="${mid.y + 4}">${esc(e.label)}</text></g>`
          : "";
        return `<g class="edge${e.dashed ? " dashed" : ""}" data-edge="${e.from}>${e.to}">
          <path d="${d}" marker-end="url(#arrow)"/>${label}</g>`;
      })
      .join("");

    const nodes = p.nodes
      .map((n) => {
        const h = nodeH(n);
        const rx = n.type === "gate" ? h / 2 : n.type === "data" ? 6 : 12;
        const text = n.sub
          ? `<text class="lbl" x="${n.x}" y="${n.y - 3}">${esc(n.label)}</text><text class="sub" x="${n.x}" y="${n.y + 14}">${esc(n.sub)}</text>`
          : `<text class="lbl" x="${n.x}" y="${n.y + 5}">${esc(n.label)}</text>`;
        return `<g class="node t-${n.type}" data-node="${n.id}">
          <rect x="${n.x - NODE_W / 2}" y="${n.y - h / 2}" width="${NODE_W}" height="${h}" rx="${rx}"/>${text}</g>`;
      })
      .join("");

    return `<svg id="diagram" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="${esc(p.name)} diagram">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" class="arrowhead"/>
        </marker>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>
      <g class="edges">${edges}</g>
      <g class="nodes">${nodes}</g>
      <g class="pulses"></g>
    </svg>`;
  }

  function sendPulse(svg, edgeEl) {
    const path = $("path", edgeEl);
    if (!path) return;
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("r", "5");
    dot.setAttribute("class", "pulse");
    const anim = document.createElementNS(SVG_NS, "animateMotion");
    anim.setAttribute("dur", `${0.7 / state.speed}s`);
    anim.setAttribute("fill", "freeze");
    anim.setAttribute("path", path.getAttribute("d"));
    anim.setAttribute("begin", "indefinite");
    dot.appendChild(anim);
    $(".pulses", svg).appendChild(dot);
    try { anim.beginElement(); } catch (_) { /* older browsers: no pulse */ }
    setTimeout(() => dot.remove(), (900 / state.speed) | 0);
  }

  /* ───────────── simulation ───────────── */

  function resetSim() {
    stopPlay();
    state.idx = -1;
    const svg = $("#diagram");
    if (svg) $$(".active, .visited", svg).forEach((el) => el.classList.remove("active", "visited"));
    const trace = $("#trace");
    if (trace) trace.innerHTML = `<li class="empty">Press <kbd>Run</kbd> or <kbd>Step</kbd> to watch the pattern execute.</li>`;
    updateControls();
  }

  function applyStep() {
    const p = state.pattern;
    const s = p.steps[state.idx];
    const svg = $("#diagram");
    const byId = Object.fromEntries(p.nodes.map((n) => [n.id, n]));

    $$(".active", svg).forEach((el) => {
      el.classList.remove("active");
      el.classList.add("visited");
    });
    (s.edges || []).forEach((key) => {
      const el = svg.querySelector(`[data-edge="${key}"]`);
      if (!el) return console.warn("missing edge", key);
      el.classList.add("active");
      sendPulse(svg, el);
    });
    (s.nodes || []).forEach((id) => svg.querySelector(`[data-node="${id}"]`)?.classList.add("active"));

    const trace = $("#trace");
    $(".empty", trace)?.remove();
    $$("li.current", trace).forEach((li) => li.classList.remove("current"));
    (s.log || []).forEach((entry) => {
      const n = byId[entry.who] || { label: entry.who, type: "llm" };
      const li = document.createElement("li");
      li.className = `current t-${n.type}`;
      li.innerHTML = `<span class="step-no">${state.idx + 1}</span>
        <div><span class="who">${esc(n.label)}</span><div class="msg">${entry.text}</div></div>`;
      if (entry.out) {
        const pre = document.createElement("pre");
        pre.textContent = entry.out;
        li.lastElementChild.appendChild(pre);
      }
      trace.appendChild(li);
    });
    trace.scrollTop = trace.scrollHeight;
    updateControls();
  }

  function stepForward() {
    if (!state.pattern || state.idx >= state.pattern.steps.length - 1) return false;
    state.idx++;
    applyStep();
    return true;
  }

  function startPlay() {
    if (state.idx >= state.pattern.steps.length - 1) resetSim();
    stepForward();
    state.timer = setInterval(() => {
      if (!stepForward()) stopPlay();
    }, 1700 / state.speed);
    updateControls();
  }

  function stopPlay() {
    clearInterval(state.timer);
    state.timer = null;
    updateControls();
  }

  function updateControls() {
    const p = state.pattern;
    if (!p || !$("#btn-run")) return;
    const total = p.steps.length;
    const done = state.idx >= total - 1;
    $("#btn-run").innerHTML = state.timer ? "❚❚ Pause" : done ? "↺ Replay" : "▶ Run";
    $("#btn-step").disabled = done || !!state.timer;
    $("#progress-text").textContent = `Step ${state.idx + 1} / ${total}`;
    $("#progress-bar").style.width = `${((state.idx + 1) / total) * 100}%`;
  }

  /* ───────────── views ───────────── */

  // Reading order: Welcome → Overview → every pattern.
  const PAGES = [
    { id: "", name: "Welcome" },
    { id: "overview", name: "Overview" },
    ...PATTERNS.map((p) => ({ id: p.id, name: p.name })),
  ];

  function pager(id) {
    const i = PAGES.findIndex((x) => x.id === id);
    const prev = PAGES[i - 1];
    const next = PAGES[i + 1];
    return `<nav class="pager" aria-label="Pages">
      ${prev ? `<a href="#/${prev.id}" class="prev" rel="prev"><small>← Previous</small>${esc(prev.name)}</a>` : "<span></span>"}
      ${next ? `<a href="#/${next.id}" class="next" rel="next"><small>Next →</small>${esc(next.name)}</a>` : "<span></span>"}
    </nav>`;
  }

  function meter(n) {
    return `<span class="meter" aria-label="${n} of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span>`;
  }

  const DISCLAIMER = "Scenarios, numbers and traces are illustrative and were written for this site; they're not taken from the sources. Sources checked 5 Dec 2026.";

  function sourceItem(ref, note) {
    const meta = [ref.by, ref.date].filter(Boolean).map(esc).join(" · ");
    return `<li><a href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">${esc(ref.title)} ↗</a>
      <span class="src-meta">${meta}</span>${note ? `<p>${esc(note)}</p>` : ""}</li>`;
  }

  function legend() {
    return `<div class="legend">${Object.entries(NODE_TYPES)
      .map(([k, v]) => `<span class="lg t-${k}"><i></i>${v}</span>`)
      .join("")}</div>`;
  }

  function renderWelcome() {
    state.pattern = null;
    document.title = "Welcome · AI Patterns";
    const orbit = ["Workflows", "Agents", "RAG", "MCP", "Memory", "Guardrails"]
      .map((t, i) => `<span class="orb" style="--i:${i}">${t}</span>`).join("");
    main.innerHTML = `
      <section class="welcome">
        <div class="w-visual" aria-hidden="true">
          <div class="w-ring r1"></div><div class="w-ring r2"></div>
          <div class="w-core">◆</div>
          <div class="w-orbit">${orbit}</div>
        </div>
        <span class="eyebrow w-in" style="--d:0">Welcome</span>
        <h1 class="w-in" style="--d:1">Explore the patterns behind <span class="grad">LLM apps &amp; agents</span></h1>
        <p class="lead w-in" style="--d:2">${PATTERNS.length} interactive, animated patterns. Step through simulated runs, compare trade-offs and copy the pseudocode.</p>
        <div class="w-cta w-in" style="--d:3"><a class="btn primary" href="#/overview">Get started →</a>
          <a class="btn ghost" href="#/${PATTERNS[0].id}">Jump to first pattern</a></div>
      </section>${pager("")}`;
  }

  function renderHome() {
    state.pattern = null;
    document.title = "AI Patterns: an interactive field guide";
    const groups = CATEGORIES.map((c) => {
      const cards = PATTERNS.filter((p) => p.category === c.name)
        .map((p) => `<a class="card" href="#/${p.id}">
            <div class="card-top"><h3>${esc(p.name)}</h3>${meter(p.meta.complexity)}</div>
            <p>${esc(p.tagline)}</p>
            <span class="card-cta">Explore →</span>
          </a>`)
        .join("");
      return `<section class="group"><div class="group-head"><h2>${esc(c.name)}</h2><p>${esc(c.blurb)}</p></div><div class="cards">${cards}</div></section>`;
    }).join("");

    main.innerHTML = `
      <section class="hero">
        <span class="eyebrow">Interactive field guide · ${PATTERNS.length} patterns</span>
        <h1>Patterns for building with <span class="grad">LLMs &amp; agents</span></h1>
        <p class="lead">Each pattern has an animated diagram and a simulated run you can step through, plus when to use it, trade-offs and pseudocode.</p>
        <div class="ladder" aria-label="Complexity ladder">
          <div><b>Single call</b><span>+ good prompt, retrieval, examples</span></div>
          <div><b>Workflows</b><span>chaining, routing, parallel…</span></div>
          <div><b>Agents</b><span>tool loops, planning</span></div>
          <div><b>Multi-agent</b><span>specialists + supervisor</span></div>
        </div>
        <p class="tip">💡 <strong>Rule of thumb:</strong> start with the simplest thing that works. Only move up the ladder when it measurably improves results, because every step adds cost, latency and things that can go wrong. <a class="cite" href="${SRC.bea.url}" target="_blank" rel="noopener noreferrer">Anthropic, “Building effective agents” ↗</a></p>
      </section>
      ${groups}
      <section class="group"><div class="group-head"><h2>Diagram legend</h2></div>${legend()}</section>
      <section class="group"><div class="group-head"><h2>References</h2><p>Every source cited on this site.</p></div>
        <div class="panel"><ol class="sources">${Object.values(SRC).map((r) => sourceItem(r)).join("")}</ol>
        <p class="src-disclaimer">${esc(DISCLAIMER)}</p></div>
      </section>
      ${pager("overview")}`;
  }

  function renderPattern(p) {
    state.pattern = p;
    document.title = `${p.name} · AI Patterns`;
    const list = (items, cls = "") => `<ul class="${cls}">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;

    main.innerHTML = `
      <article class="pattern">
        <header class="p-head">
          <a class="crumb" href="#/overview">All patterns</a><span class="crumb-sep">/</span><span class="crumb">${esc(p.category)}</span>
          <h1>${esc(p.name)}</h1>
          <p class="lead">${esc(p.tagline)}</p>
          <div class="chips">
            <span class="chip">Complexity ${meter(p.meta.complexity)}</span>
            <span class="chip">Latency <b>${esc(p.meta.latency)}</b></span>
            <span class="chip">Cost <b>${esc(p.meta.cost)}</b></span>
          </div>
        </header>

        <section class="demo panel">
          <div class="scenario"><span class="tag">Scenario</span>${esc(p.scenario)}</div>
          <div class="demo-grid">
            <div class="stage">${diagramSVG(p)}</div>
          </div>
          <div class="controls">
            <button id="btn-run" class="btn primary"></button>
            <button id="btn-step" class="btn">Step →</button>
            <button id="btn-reset" class="btn ghost">Reset</button>
            <label class="speed">Speed
              <select id="speed">
                <option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option>
              </select>
            </label>
            <div class="progress"><div class="progress-track"><div id="progress-bar"></div></div><span id="progress-text"></span></div>
          </div>
          <ol class="trace" id="trace" aria-live="polite"></ol>
          <p class="kbd-hint"><kbd>/</kbd> search · <kbd>Space</kbd> run/pause · <kbd>→</kbd> step · <kbd>R</kbd> reset · <kbd>[</kbd> <kbd>]</kbd> prev/next pattern · <kbd>B</kbd> sidebar</p>
        </section>

        <section class="info-grid">
          <div class="panel span-2"><h2>How it works</h2><p>${p.how}</p></div>
          <div class="panel"><h2>When to use</h2>${list(p.whenToUse, "checks")}</div>
          <div class="panel"><h2>Trade-offs</h2>${list(p.pros, "pros")}${list(p.cons, "cons")}</div>
          <div class="panel span-2 code-panel">
            <div class="code-head"><h2>Pseudocode</h2><button class="btn ghost small" id="btn-copy">Copy</button></div>
            <pre class="code"><code>${highlight(p.code)}</code></pre>
          </div>
          <div class="panel span-2"><h2>Real-world examples</h2>${list(p.examples, "tags")}</div>
          <div class="panel span-2" id="sources"><h2>Sources</h2>
            <ol class="sources">${p.sources.map((x) => sourceItem(x.ref, x.note)).join("")}</ol>
            <p class="src-disclaimer">${esc(DISCLAIMER)}</p>
          </div>
        </section>

        ${pager(p.id)}
      </article>`;

    $("#btn-run").onclick = () => (state.timer ? stopPlay() : startPlay());
    $("#btn-step").onclick = () => { stopPlay(); stepForward(); };
    $("#btn-reset").onclick = resetSim;
    $("#speed").value = String(state.speed);
    $("#speed").onchange = (e) => {
      state.speed = parseFloat(e.target.value);
      if (state.timer) { stopPlay(); startPlay(); }
    };
    $("#btn-copy").onclick = async (e) => {
      try {
        await navigator.clipboard.writeText(p.code);
        e.target.textContent = "Copied ✓";
      } catch (_) {
        e.target.textContent = "Copy failed";
      }
      setTimeout(() => (e.target.textContent = "Copy"), 1500);
    };
    resetSim();

    // Deep link to a step, e.g. index.html?step=4#/routing (handy for slides / sharing)
    const jump = parseInt(new URLSearchParams(location.search).get("step"), 10);
    for (let k = 0; k < Math.min(jump || 0, p.steps.length); k++) stepForward();
  }

  /* ───────────── nav & routing ───────────── */

  function buildNav() {
    $("#nav").innerHTML =
      `<a href="#/" data-id="">Welcome</a><a href="#/overview" data-id="overview">Overview</a>` +
      CATEGORIES.map((c) => `<div class="nav-group" data-group="${esc(c.name)}"><h4><button type="button" aria-expanded="true">${esc(c.name)}</button></h4>${PATTERNS.filter((p) => p.category === c.name)
        .map((p) => `<a href="#/${p.id}" data-id="${p.id}">${esc(p.name)}</a>`)
        .join("")}</div>`).join("");
  }

  function loadCollapsed() {
    try { return JSON.parse(localStorage.getItem("navCollapsed")) || []; } catch (e) { return []; }
  }

  function setGroup(g, collapsed) {
    g.classList.toggle("collapsed", collapsed);
    $("h4 button", g).setAttribute("aria-expanded", String(!collapsed));
  }

  function initNavGroups() {
    const saved = loadCollapsed();
    $$(".nav-group").forEach((g) => {
      setGroup(g, saved.includes(g.dataset.group));
      $("h4 button", g).onclick = () => {
        setGroup(g, !g.classList.contains("collapsed"));
        try {
          localStorage.setItem("navCollapsed", JSON.stringify($$(".nav-group.collapsed").map((x) => x.dataset.group)));
        } catch (e) { /* storage unavailable */ }
      };
    });
  }

  function setSidebar(collapsed) {
    document.documentElement.classList.toggle("sidebar-collapsed", collapsed);
    $("#sidebar-collapse").setAttribute("aria-expanded", String(!collapsed));
    $("#sidebar-expand").setAttribute("aria-expanded", String(!collapsed));
    $("#sidebar-expand").hidden = !collapsed;
    try { localStorage.setItem("sidebar", collapsed ? "collapsed" : "open"); } catch (e) { /* storage unavailable */ }
  }
  const toggleSidebar = () => setSidebar(!document.documentElement.classList.contains("sidebar-collapsed"));

  function route() {
    stopPlay();
    const id = location.hash.replace(/^#\/?/, "");
    const p = PATTERNS.find((x) => x.id === id);
    if (p) renderPattern(p);
    else if (id === "overview") renderHome();
    else renderWelcome();
    $$("#nav a").forEach((a) => {
      const cur = a.dataset.id === (p ? p.id : id === "overview" ? "overview" : "");
      a.classList.toggle("current", cur);
      if (cur) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    const curLink = $("#nav a.current");
    const curGroup = curLink && curLink.closest(".nav-group");
    if (curGroup && curGroup.classList.contains("collapsed")) setGroup(curGroup, false);
    setNav(false);
    main.classList.remove("page-in");
    void main.offsetWidth; // restart the entrance animation
    main.classList.add("page-in");
    window.scrollTo({ top: 0 });
    main.focus({ preventScroll: true });
  }

  function setNav(open) {
    document.body.classList.toggle("nav-open", open);
    $("#nav-toggle").setAttribute("aria-expanded", String(open));
  }

  function filterNav(q) {
    q = q.trim().toLowerCase();
    let shown = 0;
    $$("#nav a[data-id]").forEach((a) => {
      const p = PATTERNS.find((x) => x.id === a.dataset.id);
      if (!p) return; // Welcome / Overview links stay visible
      const hit = !q || `${p.name} ${p.tagline} ${p.category}`.toLowerCase().includes(q);
      a.hidden = !hit;
      if (hit) shown++;
    });
    $$(".nav-group").forEach((g) => (g.hidden = !$$("a", g).some((a) => !a.hidden)));
    $("#no-results").hidden = !q || shown > 0;
    document.body.classList.toggle("searching", !!q);
  }

  function onKey(e) {
    if (e.key === "Escape" && document.body.classList.contains("nav-open")) setNav(false);
    if (e.target.closest("input, select, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "/") {
      e.preventDefault();
      if (document.documentElement.classList.contains("sidebar-collapsed")) setSidebar(false);
      setNav(true);
      $("#search").focus();
      return;
    }
    const p = state.pattern;
    const i = p ? PATTERNS.indexOf(p) : -1;
    if (e.key.toLowerCase() === "t") toggleTheme();
    else if (e.key.toLowerCase() === "b") toggleSidebar();
    else if (e.key === "[" && i > 0) location.hash = `#/${PATTERNS[i - 1].id}`;
    else if (e.key === "]" && i < PATTERNS.length - 1) location.hash = `#/${PATTERNS[i + 1].id}`;
    if (!p) return;
    if (e.key === " " && !e.target.closest("button")) {
      e.preventDefault();
      state.timer ? stopPlay() : startPlay();
    } else if (e.key === "ArrowRight") {
      stopPlay();
      stepForward();
    } else if (e.key.toLowerCase() === "r") resetSim();
  }

  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    const next = t === "light" ? "dark" : "light";
    $$("[data-theme-toggle]").forEach((b) => {
      b.innerHTML = `<span aria-hidden="true">${t === "light" ? "☾" : "☀"}</span><span class="tt-label">${next === "dark" ? "Dark" : "Light"} mode</span><kbd>T</kbd>`;
      b.setAttribute("aria-label", `Switch to ${next} mode`);
      b.title = `Switch to ${next} mode (T)`;
    });
  }
  function toggleTheme() {
    const t = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    try { localStorage.setItem("theme", t); } catch (e) { /* storage unavailable */ }
    applyTheme(t);
  }

  buildNav();
  initNavGroups();
  setSidebar(document.documentElement.classList.contains("sidebar-collapsed"));
  $("#sidebar-collapse").onclick = toggleSidebar;
  $("#sidebar-expand").onclick = toggleSidebar;
  applyTheme(document.documentElement.dataset.theme || "dark");
  $$("[data-theme-toggle]").forEach((b) => (b.onclick = toggleTheme));
  $("#nav-toggle").onclick = () => setNav(!document.body.classList.contains("nav-open"));
  $("#backdrop").onclick = () => setNav(false);
  const search = $("#search");
  search.addEventListener("input", () => filterNav(search.value));
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const first = $$("#nav a").find((a) => !a.hidden && PATTERNS.some((p) => p.id === a.dataset.id));
      if (first) { location.hash = first.getAttribute("href"); search.blur(); }
    } else if (e.key === "Escape") {
      search.value = ""; filterNav(""); search.blur();
    }
  });
  const bar = $("#scroll-bar");
  window.addEventListener("scroll", () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
  }, { passive: true });
  // cursor spotlight on cards
  document.addEventListener("pointermove", (e) => {
    const c = e.target.closest?.(".card");
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty("--mx", `${e.clientX - r.left}px`);
    c.style.setProperty("--my", `${e.clientY - r.top}px`);
  });
  window.addEventListener("hashchange", route);
  document.addEventListener("keydown", onKey);
  route();
})();
