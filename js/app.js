const ARCHETYPE_COLORS = {
  "F Defensive Forward":    "#81c784",
  "F Producer":             "#ce93d8",
  "F Enforcer":             "#f06292",
  "F Playmaker":            "#4fc3f7",
  "D Defensive Defenseman": "#90a4ae",
  "D Enforcer":             "#ff8a65",
  "D Playmaker":            "#ffb74d",
  "D Two-Way Player":       "#4db6ac",
};

const NODE_R     = 5;
const SEL_R      = 8;
const NB_R       = 6.5;

let players      = [];
let statRanges   = {};
let selectedIdx  = null;
let filterStrat  = null;
let hoveredNbIdx = null;

const svg         = d3.select("#svg");
const rinkLayer   = svg.select("#rink-layer");
const edgeBgLayer = svg.select("#edges-bg-layer");
const edgeLayer   = svg.select("#edges-layer");
const nodeLayer   = svg.select("#nodes-layer");
const tooltip    = document.getElementById("tooltip");
const card       = document.getElementById("card");

// ── zoom / pan ────────────────────────────────────────────────────────────────

const zoom = d3.zoom()
  .scaleExtent([0.75, 12])
  .on("zoom", e => {
    edgeBgLayer.attr("transform", e.transform);
    edgeLayer.attr("transform", e.transform);
    nodeLayer.attr("transform", e.transform);
  });

svg.call(zoom);

// ── rink background ───────────────────────────────────────────────────────────

function drawRink() {
  rinkLayer.selectAll("*").remove();

  const W = window.innerWidth;
  const H = window.innerHeight;

  // Fit NHL aspect ratio (200ft × 85ft) inside viewport
  const aspect = 200 / 85;
  let rW = W * 0.92;
  let rH = rW / aspect;
  if (rH > H * 0.88) { rH = H * 0.88; rW = rH * aspect; }

  const rx = (W - rW) / 2;
  const ry = (H - rH) / 2;
  const cx = rx + rW / 2;
  const cy = ry + rH / 2;
  const cr = rH * 0.14;     // corner radius

  // Key x positions
  const glL = rx + rW * 0.086;
  const blL = rx + rW * 0.286;
  const blR = rx + rW * 0.714;
  const glR = rx + rW * 0.914;

  // End zone face-off positions
  const ezY  = [cy - rH * 0.225, cy + rH * 0.225];
  const ezXL = rx + rW * 0.183;
  const ezXR = rx + rW * 0.817;
  const circR = rH * 0.188;

  // Crease
  const chH = rH * 0.088;       // half-height of crease opening
  const cdp = rW * 0.038;       // depth of crease

  const lw  = d => Math.max(1.5, rW * d);  // scaled line width helper

  // Ice surface
  rinkLayer.append("rect")
    .attr("x", rx).attr("y", ry).attr("width", rW).attr("height", rH)
    .attr("rx", cr).attr("ry", cr).attr("class", "rink-ice");

  // Goal creases
  rinkLayer.append("path")
    .attr("d", `M ${glL},${cy-chH} Q ${glL+2*cdp},${cy} ${glL},${cy+chH} Z`)
    .attr("class", "rink-crease").attr("stroke-width", lw(0.003));
  rinkLayer.append("path")
    .attr("d", `M ${glR},${cy-chH} Q ${glR-2*cdp},${cy} ${glR},${cy+chH} Z`)
    .attr("class", "rink-crease").attr("stroke-width", lw(0.003));

  // Center circle + dot
  rinkLayer.append("circle")
    .attr("cx", cx).attr("cy", cy).attr("r", circR)
    .attr("class", "rink-bc").attr("stroke-width", lw(0.003));
  rinkLayer.append("circle")
    .attr("cx", cx).attr("cy", cy).attr("r", rH * 0.015)
    .attr("class", "rink-bd");

  // End zone face-off circles + dots
  [[ezXL, ezY[0]], [ezXL, ezY[1]], [ezXR, ezY[0]], [ezXR, ezY[1]]].forEach(([fcx, fcy]) => {
    rinkLayer.append("circle")
      .attr("cx", fcx).attr("cy", fcy).attr("r", circR)
      .attr("class", "rink-rc").attr("stroke-width", lw(0.003));
    rinkLayer.append("circle")
      .attr("cx", fcx).attr("cy", fcy).attr("r", rH * 0.015)
      .attr("class", "rink-rd");
  });

  // Neutral zone face-off dots
  [[blL - rW*0.06, ezY[0]], [blL - rW*0.06, ezY[1]],
   [blR + rW*0.06, ezY[0]], [blR + rW*0.06, ezY[1]]].forEach(([fx, fy]) => {
    rinkLayer.append("circle")
      .attr("cx", fx).attr("cy", fy).attr("r", rH * 0.015)
      .attr("class", "rink-rd");
  });

  // Goal lines
  [glL, glR].forEach(gx => {
    rinkLayer.append("line")
      .attr("x1", gx).attr("y1", ry + rH*0.08)
      .attr("x2", gx).attr("y2", ry + rH*0.92)
      .attr("class", "rink-rl").attr("stroke-width", lw(0.004));
  });

  // Center red line
  rinkLayer.append("line")
    .attr("x1", cx).attr("y1", ry)
    .attr("x2", cx).attr("y2", ry + rH)
    .attr("class", "rink-rl").attr("stroke-width", lw(0.007));

  // Blue lines
  [blL, blR].forEach(bx => {
    rinkLayer.append("line")
      .attr("x1", bx).attr("y1", ry)
      .attr("x2", bx).attr("y2", ry + rH)
      .attr("class", "rink-bl").attr("stroke-width", lw(0.007));
  });

  // Boards (outline on top of everything in rink layer)
  rinkLayer.append("rect")
    .attr("x", rx).attr("y", ry).attr("width", rW).attr("height", rH)
    .attr("rx", cr).attr("ry", cr)
    .attr("class", "rink-board").attr("stroke-width", lw(0.004));
}

// ── scales (set after data loads) ─────────────────────────────────────────────

let xScale, yScale;

function buildScales(data) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const pad = 80;
  xScale = d3.scaleLinear()
    .domain(d3.extent(data, d => d.x))
    .range([pad, W - pad]);
  yScale = d3.scaleLinear()
    .domain(d3.extent(data, d => d.y))
    .range([H - pad, pad]);   // flip y so top of PCA = top of screen
}

// ── jitter: force simulation to prevent overlap ───────────────────────────────

function jitterNodes() {
  const simNodes = players.map(d => ({
    id:  d.id,
    x:   xScale(d.x),
    y:   yScale(d.y),
    ax:  xScale(d.x),  // anchor
    ay:  yScale(d.y),
  }));

  const sim = d3.forceSimulation(simNodes)
    .force("x",       d3.forceX(d => d.ax).strength(0.25))
    .force("y",       d3.forceY(d => d.ay).strength(0.25))
    .force("collide", d3.forceCollide(NODE_R + 0.8).strength(1))
    .alphaDecay(0.015)
    .stop();

  while (sim.alpha() > 0.005) sim.tick();

  simNodes.forEach(n => {
    players[n.id].sx = n.x;
    players[n.id].sy = n.y;
  });
}

// ── neighbour counts: scale 6→3 with distance from archetype centroid ─────────

function computeNeighbourCounts() {
  const groups = d3.group(players, d => d.strat);
  groups.forEach(group => {
    const cx = d3.mean(group, d => d.sx);
    const cy = d3.mean(group, d => d.sy);
    group.forEach(p => { p._dist = Math.hypot(p.sx - cx, p.sy - cy); });
    const maxDist = d3.max(group, d => d._dist) || 1;
    group.forEach(p => {
      const t = p._dist / maxDist;
      p.nLinks = Math.round(6 - 3 * t);
      delete p._dist;
    });
  });
}

// ── background web ────────────────────────────────────────────────────────────

function drawBackgroundWeb() {
  edgeBgLayer.selectAll("line").remove();
  const seen = new Set();
  players.forEach(p => {
    p.neighbours.slice(0, p.nLinks ?? 6).forEach(ni => {
      const key = Math.min(p.id, ni) + "_" + Math.max(p.id, ni);
      if (seen.has(key)) return;
      seen.add(key);
      const nb = players[ni];
      edgeBgLayer.append("line")
        .attr("x1", p.sx).attr("y1", p.sy)
        .attr("x2", nb.sx).attr("y2", nb.sy)
        .attr("stroke", ARCHETYPE_COLORS[nb.strat] ?? "#ffffff")
        .attr("stroke-width", 0.8)
        .attr("opacity", 0.25);
    });
  });
}

// ── edges ─────────────────────────────────────────────────────────────────────

function clearEdges() {
  edgeLayer.selectAll("line").remove();
}

function drawEdges(idx) {
  clearEdges();
  const p = players[idx];
  p.neighbours.slice(0, p.nLinks ?? 6).forEach(ni => {
    const nb = players[ni];
    edgeLayer.append("line")
      .attr("class", "edge visible")
      .attr("x1", p.sx).attr("y1", p.sy)
      .attr("x2", nb.sx).attr("y2", nb.sy)
      .attr("stroke", ARCHETYPE_COLORS[nb.strat] ?? "#ffffff");
  });
}

// ── active links for selected player ──────────────────────────────────────────

function activeLinks() {
  if (selectedIdx === null) return [];
  const p = players[selectedIdx];
  return p.neighbours.slice(0, p.nLinks ?? 6);
}

// ── node visual state ─────────────────────────────────────────────────────────

function refreshNodes() {
  const links = activeLinks();
  nodeLayer.selectAll("circle.node")
    .attr("r", d => {
      if (d.id === selectedIdx) return SEL_R;
      if (d.id === hoveredNbIdx) return NB_R + 2.5;
      if (selectedIdx !== null && links.includes(d.id)) return NB_R;
      return NODE_R;
    })
    .attr("opacity", d => {
      if (filterStrat && d.strat !== filterStrat) return 0.08;
      if (selectedIdx === null) return 0.85;
      if (d.id === selectedIdx) return 1;
      if (d.id === hoveredNbIdx) return 1;
      if (links.includes(d.id)) return 1;
      return 0.15;
    })
    .attr("stroke", d => (d.id === selectedIdx || d.id === hoveredNbIdx) ? "#ffffff" : "none")
    .attr("stroke-width", d => d.id === hoveredNbIdx ? 2.5 : 1.5);
}

// ── comparison overlay ────────────────────────────────────────────────────────

function showComparison(nbIdx) {
  const nb = players[nbIdx];
  card.querySelectorAll(".stat-bar-wrap").forEach(wrap => {
    const lbl   = wrap.dataset.lbl;
    const range = statRanges[lbl];
    const nbVal = nb.stats[lbl];
    const cmp   = wrap.querySelector(".stat-bar-cmp");
    const tick  = wrap.querySelector(".stat-bar-tick");
    if (!cmp || !tick) return;
    if (range && nbVal !== undefined && range.max > range.min) {
      const pct = Math.min(100, Math.max(0,
        (nbVal - range.min) / (range.max - range.min) * 100
      ));
      cmp.style.width   = pct + "%";
      tick.style.left   = pct + "%";
      cmp.style.opacity = "1";
      tick.style.opacity = "1";
    }
  });
}

function hideComparison() {
  card.querySelectorAll(".stat-bar-cmp, .stat-bar-tick").forEach(el => {
    el.style.opacity = "0";
  });
}

// ── stat card ─────────────────────────────────────────────────────────────────

function showCard(idx) {
  const p     = players[idx];
  const color = ARCHETYPE_COLORS[p.strat] ?? "#888";
  const nbHtml = p.neighbours.slice(0, p.nLinks ?? 6).map(ni => {
    const nb = players[ni];
    const nc = ARCHETYPE_COLORS[nb.strat] ?? "#888";
    return `<span class="nb-chip" data-idx="${ni}" style="border-color:${nc};color:${nc}">${nb.name}</span>`;
  }).join("");
  const statsHtml = Object.entries(p.stats).map(([lbl, val]) => {
    const range = statRanges[lbl];
    const pct = (range && range.max > range.min)
      ? Math.min(100, Math.max(0, (val - range.min) / (range.max - range.min) * 100)).toFixed(1)
      : 0;
    return `<div class="stat-row">
      <div class="stat-top"><span class="stat-lbl">${lbl}</span><span class="stat-val">${val}</span></div>
      <div class="stat-bar-wrap" data-lbl="${lbl}">
        <div class="stat-bar" style="width:${pct}%"></div>
        <div class="stat-bar-cmp"></div>
        <div class="stat-bar-tick"></div>
      </div>
    </div>`;
  }).join("");

  const headshotHtml = p.headshot
    ? `<img class="card-headshot" src="${p.headshot}" alt="${p.name}" />`
    : `<div class="card-headshot card-headshot-blank" style="border-color:${color}"></div>`;

  const profileLink = p.profile
    ? `<a class="card-profile-link" href="${p.profile}" target="_blank" rel="noopener">NHL.com ↗</a>`
    : "";

  card.innerHTML = `
    <div class="card-header" style="border-top:3px solid ${color}">
      ${headshotHtml}
      <div class="card-info">
        <div class="card-name">${p.name}</div>
        <div class="card-meta">${p.pos} · ${p.group} · ${p.nation}</div>
        <div class="card-arch" style="color:${color}">${p.strat}</div>
        ${profileLink}
      </div>
    </div>
    <div class="card-stats">${statsHtml}</div>
    <div class="card-nb-label">Nearest neighbours</div>
    <div class="card-nb">${nbHtml}</div>
  `;
  card.classList.add("visible");

  card.querySelectorAll(".nb-chip").forEach(chip => {
    chip.addEventListener("click", e => {
      e.stopPropagation();
      selectPlayer(+chip.dataset.idx);
    });
    chip.addEventListener("mouseenter", () => {
      hoveredNbIdx = +chip.dataset.idx;
      refreshNodes();
      showComparison(hoveredNbIdx);
    });
    chip.addEventListener("mouseleave", () => {
      hoveredNbIdx = null;
      refreshNodes();
      hideComparison();
    });
  });
}

// ── selection ─────────────────────────────────────────────────────────────────

function selectPlayer(idx) {
  selectedIdx = idx;
  drawEdges(idx);
  refreshNodes();
  showCard(idx);
  edgeBgLayer.selectAll("line").attr("opacity", 0.06);
}

function deselect() {
  selectedIdx  = null;
  hoveredNbIdx = null;
  clearEdges();
  refreshNodes();
  card.classList.remove("visible");
  edgeBgLayer.selectAll("line").attr("opacity", 0.25);
}

// ── build scene ───────────────────────────────────────────────────────────────

function buildScene() {
  nodeLayer.selectAll("circle.node")
    .data(players, d => d.id)
    .join("circle")
    .attr("class", "node")
    .attr("cx", d => d.sx)
    .attr("cy", d => d.sy)
    .attr("r", NODE_R)
    .attr("fill", d => ARCHETYPE_COLORS[d.strat] ?? "#888888")
    .attr("opacity", 0.85)
    .on("mouseenter", (e, d) => {
      tooltip.textContent = d.name;
      tooltip.style.color = ARCHETYPE_COLORS[d.strat] ?? "var(--text)";
      tooltip.style.left  = (e.clientX + 12) + "px";
      tooltip.style.top   = (e.clientY - 8)  + "px";
      tooltip.style.display = "block";
    })
    .on("mousemove", e => {
      tooltip.style.left = (e.clientX + 12) + "px";
      tooltip.style.top  = (e.clientY - 8)  + "px";
    })
    .on("mouseleave", () => { tooltip.style.display = "none"; })
    .on("click", (e, d) => {
      e.stopPropagation();
      if (selectedIdx === d.id) deselect();
      else selectPlayer(d.id);
    });
}

// ── deselect on background click ──────────────────────────────────────────────

svg.on("click", deselect);

// ── search ────────────────────────────────────────────────────────────────────

const searchInput   = document.getElementById("search");
const searchResults = document.getElementById("search-results");

searchInput.addEventListener("input", () => {
  const q = searchInput.value.trim().toLowerCase();
  searchResults.innerHTML = "";
  if (!q) { searchResults.style.display = "none"; return; }
  const matches = players.filter(p => p.name.toLowerCase().includes(q)).slice(0, 8);
  if (!matches.length) { searchResults.style.display = "none"; return; }
  matches.forEach(p => {
    const div = document.createElement("div");
    div.className = "result-item";
    div.textContent = p.name;
    div.style.color = ARCHETYPE_COLORS[p.strat] ?? "var(--text)";
    div.addEventListener("click", () => {
      selectPlayer(p.id);
      panToPlayer(p.id);
      searchInput.value = p.name;
      searchResults.style.display = "none";
    });
    searchResults.appendChild(div);
  });
  searchResults.style.display = "block";
});

document.addEventListener("click", e => {
  if (!searchResults.contains(e.target) && e.target !== searchInput)
    searchResults.style.display = "none";
});

// ── pan to player ─────────────────────────────────────────────────────────────

function panToPlayer(idx) {
  const p  = players[idx];
  const W  = window.innerWidth;
  const H  = window.innerHeight;
  const cx = p.sx;
  const cy = p.sy;
  svg.transition().duration(700)
    .call(zoom.transform, d3.zoomIdentity
      .translate(W / 2, H / 2)
      .scale(3)
      .translate(-cx, -cy));
}

// ── legend filter ─────────────────────────────────────────────────────────────

document.querySelectorAll(".legend-item").forEach(item => {
  item.addEventListener("click", () => {
    const strat = item.dataset.strat;
    filterStrat = filterStrat === strat ? null : strat;
    document.querySelectorAll(".legend-item")
      .forEach(el => el.classList.toggle("active", el.dataset.strat === filterStrat));
    refreshNodes();
  });
});

// ── resize ────────────────────────────────────────────────────────────────────

window.addEventListener("resize", () => {
  // drawRink();
  buildScales(players);
  jitterNodes();
  computeNeighbourCounts();
  drawBackgroundWeb();
  nodeLayer.selectAll("circle.node")
    .attr("cx", d => d.sx)
    .attr("cy", d => d.sy);
  if (selectedIdx !== null) drawEdges(selectedIdx);
});

// ── init ──────────────────────────────────────────────────────────────────────

fetch("data/players.json")
  .then(r => { if (!r.ok) throw new Error("fetch failed: " + r.status); return r.json(); })
  .then(data => {
    players    = data.players;
    statRanges = data.stat_ranges || {};
    // drawRink();  // TODO: rink background — needs better zoom/parallax integration
    buildScales(players);
    jitterNodes();
    computeNeighbourCounts();
    drawBackgroundWeb();
    buildScene();
  })
  .catch(err => {
    document.body.insertAdjacentHTML("beforeend",
      `<div style="position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);
       background:#400;color:#fff;padding:20px;border-radius:8px;z-index:999">
       <b>Data load error</b><br>${err.message}</div>`);
  });
