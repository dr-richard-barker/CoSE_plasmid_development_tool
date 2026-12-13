/* viewer.js — UI for the RubyBarley plasmid viewer. Depends on seqtools.js. */
(function () {
  "use strict";
  const S = window.SeqTools;
  const RECORDS = window.CF_SEQUENCES || [];
  let current = null, circular = false;

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const FEATURE_COLOUR = {
    CDS: "#B5176B", promoter: "#3B6EA5", terminator: "#54C9BA",
    assembly_gap: "#C2483F", source: "#94A3B8", misc_feature: "#D4AF37"
  };
  const colourFor = t => FEATURE_COLOUR[t] || "#64748B";

  /* ---- sidebar ---------------------------------------------------------- */
  function buildList() {
    const parts = RECORDS.filter(r => r.kind === "part");
    const cons = RECORDS.filter(r => r.kind === "construct");
    const html = [];
    const group = (title, rows) => {
      if (!rows.length) return;
      html.push(`<li style="margin:10px 0 4px;font-size:10.5px;text-transform:uppercase;
                  letter-spacing:.8px;color:var(--text-muted);font-weight:700">${title}</li>`);
      rows.forEach(r => {
        const flag = r.kind === "construct"
          ? (r.order_ready ? "" : `${r.unresolved_gaps} gap(s)`)
          : (r.synthesis_ready ? r.accession : `${r.accession} · ambiguous`);
        html.push(`<li><button class="seq-btn" data-id="${esc(r.id)}">${esc(r.label)}
          <span class="meta">${esc(flag)}</span></button></li>`);
      });
    };
    group("Constructs", cons);
    group("Verified parts", parts);
    $("seq-list").innerHTML = html.join("");
    $("seq-list").querySelectorAll(".seq-btn").forEach(b =>
      b.addEventListener("click", () => select(b.dataset.id)));
  }

  function select(id) {
    const rec = RECORDS.find(r => r.id === id);
    if (!rec) return;
    const parsed = S.parseAny(rec.genbank);
    load({ ...parsed, _meta: rec });
    $("seq-list").querySelectorAll(".seq-btn").forEach(b =>
      b.classList.toggle("active", b.dataset.id === id));
  }

  function load(rec) {
    if (!rec || !rec.seq || !rec.seq.length) { alert("No sequence found in that input."); return; }
    current = rec;
    const amb = S.ambiguous(rec.seq);
    const gaps = (rec.features || []).filter(f => f.type === "assembly_gap").length;
    const ready = gaps === 0 && amb.length === 0;
    const badge = $("ready-badge");
    badge.textContent = ready ? "No gaps or ambiguity" : "Scaffold — not order-ready";
    badge.className = "brand-badge " + (ready ? "" : "warn");

    $("summary").innerHTML = [
      ["Name", esc(rec.name)],
      ["Length", rec.seq.length.toLocaleString() + " bp"],
      ["GC", S.gcPercent(rec.seq).toFixed(1) + "%"],
      ["Features", (rec.features || []).length],
      ["Gaps", gaps ? `<strong style="color:var(--cose-danger)">${gaps}</strong>` : "0"],
      ["Ambiguous", amb.length ? `<strong style="color:var(--cose-danger)">${amb.length}</strong>` : "0"]
    ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");

    renderMap(); renderSequence(); renderRestriction();
    $("orf-table").innerHTML = ""; $("pcr-out").innerHTML = "";
  }

  /* ---- map -------------------------------------------------------------- */
  function renderMap() {
    const feats = (current.features || []).filter(f => f.type !== "source");
    const L = current.seq.length;
    const W = 920, H = 150, pad = 30, track = 60;
    const x = p => pad + (p / L) * (W - 2 * pad);
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" xmlns="http://www.w3.org/2000/svg">`;
    svg += `<line x1="${pad}" y1="${track + 11}" x2="${W - pad}" y2="${track + 11}" stroke="#7C8DA6" stroke-width="2"/>`;
    for (let i = 0; i <= 10; i++) {
      const p = Math.round(L * i / 10);
      svg += `<line x1="${x(p)}" y1="${track + 11}" x2="${x(p)}" y2="${track + 18}" stroke="#7C8DA6"/>`;
      svg += `<text x="${x(p)}" y="${track + 33}" font-size="10" fill="#7C8DA6" text-anchor="middle"
               font-family="JetBrains Mono, monospace">${p.toLocaleString()}</text>`;
    }
    feats.forEach((f, i) => {
      const w = Math.max(2, x(f.end) - x(f.start));
      const row = i % 2 === 0 ? track - 22 : track - 2;
      const c = colourFor(f.type);
      const dashed = f.type === "assembly_gap" ? ' stroke-dasharray="4 3" stroke="#fff" stroke-width="1"' : "";
      svg += `<rect x="${x(f.start)}" y="${row}" width="${w}" height="17" rx="3" fill="${c}"${dashed}>
                <title>${esc(f.label)} — ${f.type} ${f.start}..${f.end} (${(f.end - f.start + 1).toLocaleString()} bp)</title>
              </rect>`;
      if (w > 48) svg += `<text x="${x(f.start) + w / 2}" y="${row + 12}" font-size="9.5" fill="#fff"
        text-anchor="middle" font-family="Inter, sans-serif">${esc(f.label.slice(0, Math.floor(w / 6)))}</text>`;
    });
    svg += "</svg>";
    $("map").innerHTML = svg;

    const kinds = [...new Set(feats.map(f => f.type))];
    $("map-legend").innerHTML = kinds.map(k =>
      `<span style="--k:${colourFor(k)}">${esc(k)}</span>`).join("");

    $("feature-table").innerHTML =
      "<tr><th>Feature</th><th>Type</th><th>Start</th><th>End</th><th>Length</th><th>Strand</th></tr>" +
      (feats.length ? feats.map(f =>
        `<tr><td>${esc(f.label)}</td><td>${esc(f.type)}</td>
         <td class="num">${f.start.toLocaleString()}</td><td class="num">${f.end.toLocaleString()}</td>
         <td class="num">${(f.end - f.start + 1).toLocaleString()}</td><td>${f.strand}</td></tr>`).join("")
        : `<tr><td colspan="6" class="muted">No features — this record carries sequence only.</td></tr>`);
  }

  /* ---- sequence --------------------------------------------------------- */
  function renderSequence() {
    const seq = current.seq, amb = S.ambiguous(seq);
    const ambSet = new Set(amb.map(a => a.pos));
    const find = S.clean($("find-input").value);
    const hits = new Set();
    if (find.length >= 3) {
      let i = seq.indexOf(find);
      while (i !== -1) { for (let k = 0; k < find.length; k++) hits.add(i + k + 1); i = seq.indexOf(find, i + 1); }
      const rc = S.revcomp(find);
      if (rc !== find) {
        let j = seq.indexOf(rc);
        while (j !== -1) { for (let k = 0; k < rc.length; k++) hits.add(j + k + 1); j = seq.indexOf(rc, j + 1); }
      }
    }
    $("amb-note").innerHTML = amb.length
      ? `<div class="callout danger"><div class="callout-head">${amb.length} ambiguous base${amb.length > 1 ? "s" : ""} — must be resolved before synthesis</div>
         <p>${amb.map(a => `position <strong>${a.pos}</strong>: <code>${a.code}</code> (${a.matches.split("").join(" or ")})`).join("; ")}.
         Highlighted in red below. These are not errors in this viewer; they are ambiguity in the deposited record.</p></div>`
      : "";

    const showAA = $("show-aa").checked;
    const out = [];
    for (let i = 0; i < seq.length; i += 60) {
      const chunk = seq.substr(i, 60);
      let line = `<span class="num">${String(i + 1).padStart(7)}</span> `;
      for (let k = 0; k < chunk.length; k++) {
        const pos = i + k + 1, c = chunk[k];
        const cls = ambSet.has(pos) ? "amb" : hits.has(pos) ? "hit" : "";
        line += cls ? `<span class="${cls}">${c}</span>` : c;
        if ((k + 1) % 10 === 0) line += " ";
      }
      out.push(line);
      if (showAA) {
        const off = i % 3 === 0 ? 0 : 3 - (i % 3);
        const aa = S.translate(seq.substr(i + off, chunk.length - off), 0);
        out.push(`<span class="num">${" ".repeat(7)}</span> ` +
          " ".repeat(off) + aa.split("").map(a => a + "  ").join("").trimEnd());
      }
    }
    $("seqview").innerHTML = out.join("\n");
  }

  /* ---- ORFs ------------------------------------------------------------- */
  function renderORFs() {
    const min = parseInt($("orf-min").value, 10) || 100;
    const orfs = S.findORFs(current.seq, min);
    $("orf-table").innerHTML =
      "<tr><th>#</th><th>Strand</th><th>Frame</th><th>Start</th><th>End</th><th>Length (aa)</th><th>Protein (first 40 aa)</th></tr>" +
      (orfs.length ? orfs.map((o, i) =>
        `<tr><td class="num">${i + 1}</td><td>${o.strand}</td><td class="num">${o.frame}</td>
         <td class="num">${o.start.toLocaleString()}</td><td class="num">${o.end.toLocaleString()}</td>
         <td class="num">${o.lengthAA.toLocaleString()}</td>
         <td style="font-family:var(--font-mono);font-size:11.5px">${esc(o.protein.slice(0, 40))}${o.protein.length > 40 ? "…" : ""}</td></tr>`).join("")
        : `<tr><td colspan="7" class="muted">No ORF of at least ${min} aa. Note that assembly_gap runs of N break reading frames, so a scaffold will under-report.</td></tr>`);
  }

  /* ---- restriction ------------------------------------------------------ */
  function renderRestriction() {
    const all = S.findSites(current.seq, circular);
    const mode = $("enz-filter").value;
    const rows = all.filter(e =>
      mode === "all" ? true :
      mode === "cutters" ? e.count > 0 :
      mode === "unique" ? e.count === 1 :
      mode === "none" ? e.count === 0 :
      e.type === "IIS");

    const iisHits = all.filter(e => e.type === "IIS" && e.count > 0);
    $("gg-warning").innerHTML = iisHits.length
      ? `<div class="callout warn"><div class="callout-head">Type IIS sites present — these block Golden Gate assembly</div>
         <p>${iisHits.map(e => `<strong>${e.name}</strong> (${e.site}): ${e.count} site${e.count > 1 ? "s" : ""} at ${e.sites.map(s => s.pos).join(", ")}`).join("; ")}.
         An internal site in a part is cut during assembly, so these must be domesticated out — a silent codon change in a CDS, or a base change elsewhere — before the part can be used.</p></div>`
      : `<div class="callout"><div class="callout-head">No Type IIS sites detected</div>
         <p>None of BsaI, BsmBI, BbsI, SapI or AarI cuts this sequence, so it carries no internal site that would be cleaved during Golden Gate assembly. Verify against the enzyme you actually intend to use.</p></div>`;

    $("enz-table").innerHTML =
      "<tr><th>Enzyme</th><th>Site</th><th>Type</th><th>Sites</th><th>Positions</th><th>Note</th></tr>" +
      rows.map(e => {
        const pos = e.sites.slice(0, 12).map(s => s.pos.toLocaleString()).join(", ") +
          (e.sites.length > 12 ? ` … +${e.sites.length - 12}` : "");
        const hl = e.type === "IIS" && e.count > 0 ? ' style="background:rgba(212,175,55,0.16)"' : "";
        return `<tr${hl}><td><strong>${e.name}</strong></td>
          <td style="font-family:var(--font-mono)">${e.site}</td>
          <td>${e.type || "II"}</td><td class="num">${e.count}</td>
          <td style="font-family:var(--font-mono);font-size:11.5px">${pos || "—"}</td>
          <td class="muted">${esc(e.note || "")}</td></tr>`;
      }).join("");
  }

  /* ---- PCR -------------------------------------------------------------- */
  function renderPCR() {
    const r = S.pcr(current.seq, $("pcr-f").value, $("pcr-r").value, circular);
    if (r.error && !r.forward) { $("pcr-out").innerHTML = `<div class="callout warn"><p>${esc(r.error)}</p></div>`; return; }
    const prim = (p, label) => `<tr><td>${label}</td>
      <td style="font-family:var(--font-mono);font-size:11.5px">${esc(p.seq)}</td>
      <td class="num">${p.length}</td><td class="num">${p.tm.toFixed(1)} °C</td>
      <td class="num">${p.gc.toFixed(1)}%</td>
      <td>${p.found ? "position " + p.pos.toLocaleString() : '<strong style="color:var(--cose-danger)">not found</strong>'}</td></tr>`;
    let html = `<table class="rb"><tr><th>Primer</th><th>Sequence</th><th>nt</th><th>Tm (est.)</th><th>GC</th><th>Binding</th></tr>
      ${prim(r.forward, "Forward")}${prim(r.reverse, "Reverse")}</table>`;
    if (r.error) html += `<div class="callout warn"><p>${esc(r.error)}</p></div>`;
    if (r.amplicon) {
      const a = r.amplicon;
      html += `<div class="callout"><div class="callout-head">Product: ${a.length.toLocaleString()} bp</div>
        <p>Positions ${a.start.toLocaleString()}–${a.end.toLocaleString()}, GC ${a.gc.toFixed(1)}%.</p></div>
        <div class="seqview" style="max-height:200px">${a.seq.replace(/(.{60})/g, "$1\n")}</div>`;
      if (/N{10,}/.test(a.seq)) html += `<div class="callout warn"><p>The product spans an
        <code>assembly_gap</code>. In the real construct that region is not N — this amplicon is only as
        meaningful as the scaffold under it.</p></div>`;
    }
    $("pcr-out").innerHTML = html;
  }

  /* ---- wiring ----------------------------------------------------------- */
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
    document.querySelectorAll(".pane").forEach(p => p.classList.remove("active"));
    t.classList.add("active");
    $("pane-" + t.dataset.pane).classList.add("active");
  }));
  $("circular-toggle").addEventListener("change", e => { circular = e.target.checked; renderRestriction(); });
  $("find-input").addEventListener("input", renderSequence);
  $("show-aa").addEventListener("change", renderSequence);
  $("orf-run").addEventListener("click", renderORFs);
  $("enz-filter").addEventListener("change", renderRestriction);
  $("pcr-run").addEventListener("click", renderPCR);
  $("copy-btn").addEventListener("click", () => {
    navigator.clipboard.writeText(current.seq).then(
      () => { $("copy-btn").textContent = "Copied"; setTimeout(() => $("copy-btn").textContent = "Copy sequence", 1400); },
      () => alert("Clipboard unavailable; select the sequence and copy manually."));
  });
  $("download-btn").addEventListener("click", () => {
    const text = (current._meta && current._meta.genbank) ||
      (">" + current.name + "\n" + current.seq.replace(/(.{70})/g, "$1\n"));
    const blob = new Blob([text], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = current.name + (current._meta && current._meta.genbank ? ".gb" : ".fasta");
    a.click(); URL.revokeObjectURL(a.href);
  });
  $("file-input").addEventListener("change", e => {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => { const p = S.parseAny(r.result); if (p) load(p); else alert("Could not parse that file."); };
    r.readAsText(f);
  });
  $("paste-btn").addEventListener("click", () => {
    const p = S.parseAny($("paste-input").value);
    if (p) load(p); else alert("Could not parse that input.");
  });

  const root = document.documentElement, icon = $("theme-icon");
  try { const t = localStorage.getItem("rubybarley-theme"); if (t) root.setAttribute("data-theme", t); } catch (e) {}
  const sync = () => icon.textContent = root.getAttribute("data-theme") === "dark" ? "☀️ Light" : "🌙 Dark";
  sync();
  $("theme-toggle").addEventListener("click", () => {
    const n = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", n); sync();
    try { localStorage.setItem("rubybarley-theme", n); } catch (e) {}
  });

  buildList();
  if (RECORDS.length) select(RECORDS.find(r => r.kind === "construct") ? RECORDS.find(r => r.kind === "construct").id : RECORDS[0].id);
}());
