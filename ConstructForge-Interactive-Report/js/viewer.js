/* viewer.js — UI for the ConstructForge plasmid viewer, standard plasmid
 * importer, restriction digest planner, and in-silico PCR simulator.
 * Depends on seqtools.js and plasmid-catalog.js.
 */
(function () {
  "use strict";
  const S = window.SeqTools;
  const BUNDLED_RECORDS = window.CF_SEQUENCES || [];
  const CATALOG = window.CF_PLASMID_CATALOG || [];
  const SOURCES = window.CF_PLASMID_SOURCES || [];
  const STORAGE_KEY = "constructforge-imported-plasmids-v1";
  const ncbiUrlFor = acc => `https://www.ncbi.nlm.nih.gov/nuccore/${encodeURIComponent(String(acc || "").trim())}`;
  const addgeneSearchUrlFor = q => `https://www.addgene.org/search/catalog/plasmids/?q=${encodeURIComponent(String(q || "").trim())}`;

  let importedRecords = loadImportedFromStorage();
  let current = null;
  let circular = false;
  let digestSelected = new Set();

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const FEATURE_COLOUR = {
    CDS: "#B5176B", promoter: "#3B6EA5", terminator: "#54C9BA",
    assembly_gap: "#C2483F", source: "#94A3B8", misc_feature: "#D4AF37",
    rep_origin: "#0D9488", gene: "#7C3AED", primer_bind: "#0284C7",
    regulatory: "#2563EB", misc_RNA: "#D97706"
  };
  const colourFor = t => FEATURE_COLOUR[t] || "#64748B";

  function allRecords() {
    return [...BUNDLED_RECORDS, ...importedRecords];
  }

  function showNotice(msg, isError) {
    const el = $("viewer-status");
    if (!el) return;
    if (!msg) { el.className = "viewer-notice"; el.textContent = ""; return; }
    el.textContent = msg;
    el.className = "viewer-notice show " + (isError ? "err" : "ok");
  }

  function setCatalogStatus(msg, isError) {
    const el = $("catalog-status");
    if (!el) return;
    el.textContent = msg || "";
    el.className = "export-status" + (isError ? " error" : msg ? " ok" : "");
  }

  function loadImportedFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveImportedToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(importedRecords));
    } catch {
      showNotice("Imported in this session (browser storage quota full; could not persist across reloads).", false);
    }
  }

  function addImportedPlasmid(meta) {
    // Replace if same id already imported
    const existingIdx = importedRecords.findIndex(r => r.id === meta.id);
    if (existingIdx >= 0) importedRecords[existingIdx] = meta;
    else importedRecords.unshift(meta);
    saveImportedToStorage();
    buildList();
    select(meta.id);
  }

  function removeImportedPlasmid(id) {
    importedRecords = importedRecords.filter(r => r.id !== id);
    saveImportedToStorage();
    buildList();
    if (current && current._meta && current._meta.id === id) {
      const first = allRecords().find(r => r.kind === "construct") || allRecords()[0];
      if (first) select(first.id);
    }
  }

  /* ---- sidebar ---------------------------------------------------------- */
  function buildList() {
    const recs = allRecords();
    const parts = recs.filter(r => r.kind === "part");
    const cons = recs.filter(r => r.kind === "construct");
    const imp = recs.filter(r => r.kind === "imported");
    const html = [];
    const group = (title, rows, removable) => {
      if (!rows.length) return;
      html.push(`<li style="margin:10px 0 4px;font-size:10.5px;text-transform:uppercase;
                  letter-spacing:.8px;color:var(--text-muted);font-weight:700">${title}</li>`);
      rows.forEach(r => {
        const flag = r.kind === "construct"
          ? (r.order_ready ? "" : `${r.unresolved_gaps} gap(s)`)
          : r.kind === "imported"
            ? `${r.accession || r.sourceLabel || "imported"} · ${Number(r.length_bp || 0).toLocaleString()} bp`
            : (r.synthesis_ready ? r.accession : `${r.accession} · ambiguous`);
        html.push(`<li>
          <button class="seq-btn${removable ? " removable" : ""}" data-id="${esc(r.id)}">${esc(r.label)}
            <span class="meta">${esc(flag)}</span>
          </button>
          ${removable ? `<button type="button" class="seq-del" data-del="${esc(r.id)}" title="Remove imported plasmid" aria-label="Remove ${esc(r.label)}">×</button>` : ""}
        </li>`);
      });
    };
    group("Imported plasmids", imp, true);
    group("Constructs", cons, false);
    group("Verified parts", parts, false);
    $("seq-list").innerHTML = html.join("");
    $("seq-list").querySelectorAll(".seq-btn").forEach(b =>
      b.addEventListener("click", () => select(b.dataset.id)));
    $("seq-list").querySelectorAll(".seq-del").forEach(b =>
      b.addEventListener("click", e => { e.stopPropagation(); removeImportedPlasmid(b.dataset.del); }));
    if (current && current._meta) {
      $("seq-list").querySelectorAll(".seq-btn").forEach(b =>
        b.classList.toggle("active", b.dataset.id === current._meta.id));
    }
  }

  function select(id) {
    const rec = allRecords().find(r => r.id === id);
    if (!rec) return;
    const parsed = S.parseAny(rec.genbank);
    if (!parsed) {
      showNotice(`Could not parse sequence record "${rec.label}".`, true);
      return;
    }
    load({ ...parsed, _meta: rec });
    $("seq-list").querySelectorAll(".seq-btn").forEach(b =>
      b.classList.toggle("active", b.dataset.id === id));
  }

  function load(rec) {
    if (!rec || !rec.seq || !rec.seq.length) {
      showNotice("No DNA sequence found in that input.", true);
      return;
    }
    current = rec;
    digestSelected.clear();

    // Sync circular topology automatically from GenBank LOCUS when available
    circular = !!rec.circular;
    $("circular-toggle").checked = circular;

    const amb = S.ambiguous(rec.seq);
    const gaps = (rec.features || []).filter(f => f.type === "assembly_gap").length;
    const ready = gaps === 0 && amb.length === 0;
    const badge = $("ready-badge");
    badge.textContent = ready
      ? (rec._meta && rec._meta.kind === "imported" ? "Imported plasmid · verified" : "No gaps or ambiguity")
      : "Scaffold — not order-ready";
    badge.className = "brand-badge " + (ready ? "" : "warn");

    const rows = [
      ["Name", esc(rec.name)],
      ["Length", rec.seq.length.toLocaleString() + " bp"],
      ["Topology", circular ? "Circular" : "Linear"],
      ["GC", S.gcPercent(rec.seq).toFixed(1) + "%"],
      ["Features", (rec.features || []).length],
      ["Gaps", gaps ? `<strong style="color:var(--cose-danger)">${gaps}</strong>` : "0"],
      ["Ambiguous", amb.length ? `<strong style="color:var(--cose-danger)">${amb.length}</strong>` : "0"]
    ];
    if (rec._meta && rec._meta.accession) {
      const acc = rec._meta.accession;
      rows.push(["Source", `<a href="${esc(ncbiUrlFor(acc))}" target="_blank" rel="noopener noreferrer">NCBI ${esc(acc)} ↗</a>`]);
    } else if (rec._meta && rec._meta.sourceUrl) {
      rows.push(["Source", `<a href="${esc(rec._meta.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(rec._meta.sourceLabel || "External record")} ↗</a>`]);
    } else if (rec._meta && rec._meta.sourceLabel) {
      rows.push(["Source", esc(rec._meta.sourceLabel)]);
    }
    if (rec._meta && rec._meta.kind === "imported" && rec._meta.label) {
      rows.push(["Addgene", `<a href="${esc(addgeneSearchUrlFor(rec._meta.label))}" target="_blank" rel="noopener noreferrer">Find on Addgene ↗</a>`]);
    }
    $("summary").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");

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
         <p>${amb.slice(0, 12).map(a => `position <strong>${a.pos}</strong>: <code>${a.code}</code> (${a.matches.split("").join(" or ")})`).join("; ")}${amb.length > 12 ? ` … +${amb.length - 12} more` : ""}.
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

  /* ---- restriction & digest planner ------------------------------------- */
  function renderDigest() {
    const box = $("digest-out");
    if (!box || !current) return;
    const names = [...digestSelected];
    if (!names.length) {
      box.innerHTML = '<span class="muted">Select one or more cutting enzymes in the table below to calculate expected fragment lengths (bp).</span>';
      return;
    }
    const frags = S.digestFragments(current.seq, names, circular);
    const chips = names.map(n =>
      `<span class="digest-chip">${esc(n)} <button type="button" data-uncheck="${esc(n)}" aria-label="Remove ${esc(n)}">×</button></span>`
    ).join("");
    let html = `<div class="digest-chips">${chips}</div>`;
    if (frags.length === 1 && frags[0].uncut) {
      html += `<p class="muted" style="margin:6px 0 0">Selected enzyme(s) do not cut this ${circular ? "circular" : "linear"} sequence (1 uncut band: <strong>${frags[0].length.toLocaleString()} bp</strong>).</p>`;
    } else {
      html += `<p style="font-size:12.5px;margin:6px 0 8px"><strong>${frags.length} fragment${frags.length > 1 ? "s" : ""}</strong> (${circular ? "circular" : "linear"} digest, sorted largest to smallest): ` +
        frags.map(f => `<code>${f.length.toLocaleString()} bp</code>`).join(" · ") + "</p>";
      html += '<table class="rb" style="margin:6px 0 0"><tr><th>#</th><th class="num">Size (bp)</th><th class="num">Coords</th><th>Left end</th><th>Right end</th></tr>' +
        frags.map((f, i) =>
          `<tr><td class="num">${i + 1}</td><td class="num"><strong>${f.length.toLocaleString()}</strong></td>` +
          `<td class="num">${f.start.toLocaleString()}..${f.end.toLocaleString()}</td>` +
          `<td><code>${esc(f.left)}</code></td><td><code>${esc(f.right)}</code></td></tr>`
        ).join("") + "</table>";
    }
    box.innerHTML = html;
    box.querySelectorAll("[data-uncheck]").forEach(btn => {
      btn.addEventListener("click", () => {
        digestSelected.delete(btn.dataset.uncheck);
        renderRestriction();
      });
    });
  }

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
      ? `<div class="callout warn"><div class="callout-head">Type IIS sites present — check compatibility for Golden Gate assembly</div>
         <p>${iisHits.map(e => `<strong>${e.name}</strong> (${e.site}): ${e.count} site${e.count > 1 ? "s" : ""} at ${e.sites.slice(0, 6).map(s => s.pos).join(", ")}${e.sites.length > 6 ? "…" : ""}`).join("; ")}.</p></div>`
      : `<div class="callout"><div class="callout-head">No Type IIS sites detected</div>
         <p>None of BsaI, BsmBI, BbsI, SapI or AarI cuts this sequence, so it carries no internal site that would be cleaved during Golden Gate assembly.</p></div>`;

    $("enz-table").innerHTML =
      "<tr><th style='width:36px'>Digest</th><th>Enzyme</th><th>Site</th><th>Type</th><th>Sites</th><th>Positions</th><th>Note</th></tr>" +
      rows.map(e => {
        const pos = e.sites.slice(0, 12).map(s => s.pos.toLocaleString()).join(", ") +
          (e.sites.length > 12 ? ` … +${e.sites.length - 12}` : "");
        const hl = e.type === "IIS" && e.count > 0 ? ' style="background:rgba(212,175,55,0.16)"' : "";
        const checked = digestSelected.has(e.name) ? " checked" : "";
        const disabled = e.count === 0 ? " disabled" : "";
        return `<tr${hl}>
          <td style="text-align:center"><input type="checkbox" class="digest-cb" value="${esc(e.name)}"${checked}${disabled}></td>
          <td><strong>${e.name}</strong></td>
          <td style="font-family:var(--font-mono)">${e.site}</td>
          <td>${e.type || "II"}</td><td class="num">${e.count}</td>
          <td style="font-family:var(--font-mono);font-size:11.5px">${pos || "—"}</td>
          <td class="muted">${esc(e.note || "")}</td></tr>`;
      }).join("");

    $("enz-table").querySelectorAll(".digest-cb").forEach(cb => {
      cb.addEventListener("change", () => {
        if (cb.checked) digestSelected.add(cb.value);
        else digestSelected.delete(cb.value);
        renderDigest();
      });
    });
    renderDigest();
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

  /* ---- Standard Plasmid Importer (NCBI + Catalog + File Drop) ----------- */
  async function importFromNcbi(accession, displayName) {
    setCatalogStatus(`Fetching ${displayName || accession} (${accession}) from NCBI GenBank…`, false);
    try {
      const resp = await fetch(`/api/ncbi/fetch?accession=${encodeURIComponent(accession)}`);
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setCatalogStatus(data.error || `Failed to fetch ${accession} from NCBI.`, true);
        return false;
      }
      const parsed = S.parseAny(data.content);
      if (!parsed || !parsed.seq.length) {
        setCatalogStatus(`Retrieved ${accession}, but could not parse a DNA sequence.`, true);
        return false;
      }
      const id = "ncbi-" + accession.replace(/[^A-Za-z0-9_.-]/g, "_");
      addImportedPlasmid({
        id,
        kind: "imported",
        label: displayName || parsed.name || accession,
        accession: data.accession,
        sourceLabel: "NCBI GenBank",
        length_bp: parsed.seq.length,
        genbank: data.content
      });
      setCatalogStatus(`Imported ${displayName || parsed.name} (${parsed.seq.length.toLocaleString()} bp, ${parsed.circular ? "circular" : "linear"}).`, false);
      showNotice(`Imported ${displayName || parsed.name} (${accession}, ${parsed.seq.length.toLocaleString()} bp) for PCR and restriction digest planning.`, false);
      closeCatalogModal();
      return true;
    } catch (err) {
      setCatalogStatus(`Network error importing ${accession}: ${err && err.message ? err.message : String(err)}`, true);
      return false;
    }
  }

  function importFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    let importedCount = 0;
    let failed = [];
    let remaining = files.length;
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || "");
        const parsed = S.parseAny(text);
        if (parsed && parsed.seq && parsed.seq.length) {
          const baseName = file.name.replace(/\.(gb|gbk|genbank|fa|fasta|txt|seq)$/i, "");
          const label = parsed.name && parsed.name !== "unnamed" && parsed.name !== "pasted" ? parsed.name : baseName;
          const id = "file-" + baseName.replace(/[^A-Za-z0-9_.-]/g, "_") + "-" + parsed.seq.length;
          addImportedPlasmid({
            id,
            kind: "imported",
            label,
            sourceLabel: file.name,
            length_bp: parsed.seq.length,
            genbank: text
          });
          importedCount++;
        } else {
          failed.push(file.name);
        }
        remaining--;
        if (remaining === 0) {
          if (importedCount) {
            const msg = `Imported ${importedCount} sequence file${importedCount > 1 ? "s" : ""}` +
              (failed.length ? ` (could not parse: ${failed.join(", ")})` : ".");
            setCatalogStatus(msg, failed.length > 0 && !importedCount);
            showNotice(msg, false);
            closeCatalogModal();
          } else {
            const errMsg = `Could not parse sequence file${failed.length > 1 ? "s" : ""}: ${failed.join(", ")}. Expected GenBank (.gb/.gbk) or FASTA.`;
            setCatalogStatus(errMsg, true);
            showNotice(errMsg, true);
          }
        }
      };
      reader.onerror = () => {
        failed.push(file.name);
        remaining--;
      };
      reader.readAsText(file);
    });
  }

  function renderSourcesUI() {
    const sidebarList = $("sidebar-sources-list");
    if (sidebarList) {
      sidebarList.innerHTML = SOURCES.map(s => `
        <li>
          <a class="source-link-item" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" title="${esc(s.description)}">
            <span>${esc(s.shortName || s.name)}</span>
            <span class="ext-arrow">↗</span>
          </a>
        </li>
      `).join("");
    }
    const modalGrid = $("modal-sources-grid");
    if (modalGrid) {
      modalGrid.innerHTML = SOURCES.map(s => `
        <a class="source-card" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">
          <div>
            <div class="source-card-head">
              <span>${esc(s.name)}</span>
              <span class="src-tag${s.tag === "Addgene" ? " addgene" : ""}">${esc(s.tag)} ↗</span>
            </div>
            <div class="source-card-desc" style="margin-top:5px">${esc(s.description)}</div>
          </div>
          <div class="source-card-url">${esc(s.url.replace(/^https?:\/\//, ""))}</div>
        </a>
      `).join("");
    }
    const quickSources = SOURCES.slice(0, 5);
    const quickHtml = '<span class="muted" style="font-size:11.5px;font-weight:600">Direct sources:</span>' +
      quickSources.map(s =>
        `<a class="quick-source-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.shortName || s.name)} ↗</a>`
      ).join("");
    const catQuick = $("catalog-quick-sources");
    if (catQuick) catQuick.innerHTML = quickHtml;
    const upQuick = $("upload-quick-sources");
    if (upQuick) upQuick.innerHTML = quickHtml;
  }

  /* ---- Catalog Modal Rendering ------------------------------------------ */
  let activeCat = "all";

  function renderCatalog() {
    const list = $("catalog-list");
    if (!list) return;
    const q = ($("catalog-search").value || "").trim().toLowerCase();
    const filtered = CATALOG.filter(item => {
      if (activeCat !== "all" && item.category !== activeCat) return false;
      if (!q) return true;
      const hay = `${item.name} ${item.categoryLabel} ${item.accession || ""} ${item.addgeneId || ""} ${item.enzymes} ${item.markers} ${item.summary}`.toLowerCase();
      return hay.includes(q);
    });
    if (!filtered.length) {
      const addgeneLink = q ? ` or <a href="${esc(addgeneSearchUrlFor(q))}" target="_blank" rel="noopener noreferrer">search "${esc(q)}" on Addgene ↗</a>` : "";
      list.innerHTML = `<div class="muted" style="padding:14px">No catalog plasmids match that filter. Try the <strong>NCBI GenBank lookup</strong> tab${addgeneLink}.</div>`;
      return;
    }
    list.innerHTML = filtered.map(item => {
      const isNcbi = item.source === "ncbi";
      const already = isNcbi && importedRecords.some(r => r.accession === item.accession);
      const badge = isNcbi
        ? `<a class="src-tag" href="${esc(ncbiUrlFor(item.accession))}" target="_blank" rel="noopener noreferrer" style="text-decoration:none" title="Open record on NCBI GenBank">NCBI ${esc(item.accession)} ↗</a>`
        : `<a class="src-tag addgene" href="${esc(item.addgeneUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none" title="Open on Addgene">Addgene #${esc(item.addgeneId)} ↗</a>`;
      const actionBtn = isNcbi
        ? `<button type="button" class="btn sm${already ? " sec" : ""}" data-import-acc="${esc(item.accession)}" data-import-name="${esc(item.name)}">${already ? "Re-import" : "Import"}</button>
           <a class="cat-sub-link" href="${esc(ncbiUrlFor(item.accession))}" target="_blank" rel="noopener noreferrer">View on NCBI ↗</a>`
        : `<a class="btn sec sm" href="${esc(item.addgeneUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Open on Addgene ↗</a>`;
      return `<div class="cat-item">
        <div>
          <div class="cat-item-title">${esc(item.name)} ${badge}</div>
          <div class="cat-item-meta">${esc(item.categoryLabel)}${item.lengthBp ? " · " + item.lengthBp.toLocaleString() + " bp" : ""} · Enzymes: ${esc(item.enzymes)} · ${esc(item.markers)}</div>
          <div class="cat-item-desc">${esc(item.summary)}</div>
        </div>
        <div class="cat-item-actions">${actionBtn}</div>
      </div>`;
    }).join("");

    list.querySelectorAll("[data-import-acc]").forEach(btn => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        const orig = btn.textContent;
        btn.textContent = "Fetching…";
        await importFromNcbi(btn.dataset.importAcc, btn.dataset.importName);
        btn.disabled = false;
        btn.textContent = orig;
      });
    });
  }

  async function runNcbiSearch() {
    const q = ($("ncbi-search-input").value || "").trim();
    const out = $("ncbi-results");
    if (q.length < 2) {
      setCatalogStatus("Enter at least 2 characters to search NCBI GenBank.", true);
      return;
    }
    setCatalogStatus(`Searching NCBI GenBank for "${q}"…`, false);
    out.innerHTML = '<div class="muted" style="padding:10px">Searching NCBI nuccore…</div>';
    try {
      const resp = await fetch(`/api/ncbi/search?q=${encodeURIComponent(q)}`);
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setCatalogStatus(data.error || "NCBI search failed.", true);
        out.innerHTML = "";
        return;
      }
      const results = data.results || [];
      if (!results.length) {
        setCatalogStatus(`No vector records matched "${q}". Try a broader term or paste an exact accession above.`, false);
        out.innerHTML = `<div class="muted" style="padding:10px">No NCBI hits for "${esc(q)}". Try <a href="${esc(addgeneSearchUrlFor(q))}" target="_blank" rel="noopener noreferrer">searching Addgene for "${esc(q)}" ↗</a> or <a href="https://www.snapgene.com/plasmids" target="_blank" rel="noopener noreferrer">SnapGene Plasmids ↗</a>.</div>`;
        return;
      }
      setCatalogStatus(`Found ${results.length} NCBI GenBank vector record${results.length > 1 ? "s" : ""}.`, false);
      out.innerHTML = `<div class="muted" style="font-size:11.5px;margin-bottom:4px">Also check: <a href="${esc(addgeneSearchUrlFor(q))}" target="_blank" rel="noopener noreferrer">Search "${esc(q)}" on Addgene ↗</a></div>` +
        results.map(r => `
        <div class="cat-item">
          <div>
            <div class="cat-item-title">
              <a href="${esc(ncbiUrlFor(r.accession))}" target="_blank" rel="noopener noreferrer" style="text-decoration:none"><code>${esc(r.accession)}</code></a>
              <span class="src-tag">${Number(r.length).toLocaleString()} bp</span>
            </div>
            <div class="cat-item-desc" style="margin-top:3px">${esc(r.title)}</div>
          </div>
          <div class="cat-item-actions">
            <button type="button" class="btn sm" data-ncbi-pick="${esc(r.accession)}" data-ncbi-title="${esc(r.title.slice(0, 48))}">Import</button>
            <a class="cat-sub-link" href="${esc(ncbiUrlFor(r.accession))}" target="_blank" rel="noopener noreferrer">View on NCBI ↗</a>
          </div>
        </div>
      `).join("");
      out.querySelectorAll("[data-ncbi-pick]").forEach(btn => {
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          btn.textContent = "Fetching…";
          await importFromNcbi(btn.dataset.ncbiPick, btn.dataset.ncbiPick);
          btn.disabled = false;
          btn.textContent = "Import";
        });
      });
    } catch (err) {
      setCatalogStatus(`Search failed: ${err && err.message ? err.message : String(err)}`, true);
      out.innerHTML = "";
    }
  }

  function openCatalogModal() {
    const m = $("catalog-modal");
    if (!m) return;
    setCatalogStatus("", false);
    renderCatalog();
    m.classList.add("open");
    m.setAttribute("aria-hidden", "false");
  }

  function closeCatalogModal() {
    const m = $("catalog-modal");
    if (!m) return;
    m.classList.remove("open");
    m.setAttribute("aria-hidden", "true");
  }

  /* ---- wiring ----------------------------------------------------------- */
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
    document.querySelectorAll(".pane").forEach(p => p.classList.remove("active"));
    t.classList.add("active");
    $("pane-" + t.dataset.pane).classList.add("active");
  }));
  $("circular-toggle").addEventListener("change", e => {
    circular = e.target.checked;
    if (current) {
      current.circular = circular;
      renderRestriction();
      const dts = $("summary").querySelectorAll("dt");
      dts.forEach(dt => { if (dt.textContent === "Topology" && dt.nextElementSibling) dt.nextElementSibling.textContent = circular ? "Circular" : "Linear"; });
    }
  });
  $("find-input").addEventListener("input", renderSequence);
  $("show-aa").addEventListener("change", renderSequence);
  $("orf-run").addEventListener("click", renderORFs);
  $("enz-filter").addEventListener("change", renderRestriction);
  $("digest-clear-btn").addEventListener("click", () => { digestSelected.clear(); renderRestriction(); });
  $("pcr-run").addEventListener("click", renderPCR);
  $("print-viewer-btn").addEventListener("click", () => window.print());

  $("copy-btn").addEventListener("click", () => {
    navigator.clipboard.writeText(current.seq).then(
      () => { $("copy-btn").textContent = "Copied"; setTimeout(() => $("copy-btn").textContent = "Copy sequence", 1400); },
      () => showNotice("Clipboard unavailable in this browser context; select the sequence text to copy manually.", true));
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
    importFiles(e.target.files);
    e.target.value = "";
  });
  $("paste-btn").addEventListener("click", () => {
    const raw = $("paste-input").value;
    const p = S.parseAny(raw);
    if (p && p.seq && p.seq.length) {
      const id = "pasted-" + (p.name || "seq").replace(/[^A-Za-z0-9_.-]/g, "_") + "-" + p.seq.length;
      addImportedPlasmid({
        id,
        kind: "imported",
        label: p.name && p.name !== "pasted" ? p.name : `Pasted (${p.seq.length.toLocaleString()} bp)`,
        sourceLabel: "pasted",
        length_bp: p.seq.length,
        genbank: raw
      });
      showNotice(`Loaded pasted sequence (${p.seq.length.toLocaleString()} bp).`, false);
    } else {
      showNotice("Could not parse pasted input. Paste a GenBank record, FASTA, or raw DNA bases.", true);
    }
  });

  // Catalog modal events
  $("open-catalog-btn").addEventListener("click", openCatalogModal);
  $("sidebar-catalog-btn").addEventListener("click", openCatalogModal);
  $("catalog-close-btn").addEventListener("click", closeCatalogModal);
  $("catalog-modal").addEventListener("click", e => { if (e.target === $("catalog-modal")) closeCatalogModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeCatalogModal(); });

  document.querySelectorAll(".modal-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".modal-tab").forEach(x => x.classList.remove("active"));
      document.querySelectorAll(".modal-pane").forEach(p => p.classList.remove("active"));
      tab.classList.add("active");
      $("mpane-" + tab.dataset.mtab).classList.add("active");
    });
  });

  document.querySelectorAll(".cat-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      activeCat = btn.dataset.cat;
      document.querySelectorAll(".cat-btn").forEach(x => x.classList.remove("active"));
      btn.classList.add("active");
      renderCatalog();
    });
  });
  $("catalog-search").addEventListener("input", renderCatalog);

  $("ncbi-acc-btn").addEventListener("click", async () => {
    const acc = ($("ncbi-acc-input").value || "").trim();
    if (!acc) { setCatalogStatus("Enter an NCBI GenBank accession first (e.g. L09137.2).", true); return; }
    $("ncbi-acc-btn").disabled = true;
    await importFromNcbi(acc, "");
    $("ncbi-acc-btn").disabled = false;
  });
  $("ncbi-acc-input").addEventListener("keydown", e => { if (e.key === "Enter") $("ncbi-acc-btn").click(); });
  $("ncbi-search-btn").addEventListener("click", runNcbiSearch);
  $("ncbi-search-input").addEventListener("keydown", e => { if (e.key === "Enter") runNcbiSearch(); });

  const dropZone = $("plasmid-drop-zone");
  const modalFileInput = $("modal-file-input");
  $("modal-file-btn").addEventListener("click", () => modalFileInput.click());
  modalFileInput.addEventListener("change", e => { importFiles(e.target.files); e.target.value = ""; });
  ["dragenter", "dragover"].forEach(evt => dropZone.addEventListener(evt, e => {
    e.preventDefault(); e.stopPropagation(); dropZone.classList.add("over");
  }));
  ["dragleave", "drop"].forEach(evt => dropZone.addEventListener(evt, e => {
    e.preventDefault(); e.stopPropagation(); dropZone.classList.remove("over");
  }));
  dropZone.addEventListener("drop", e => { importFiles(e.dataTransfer && e.dataTransfer.files); });

  const root = document.documentElement, icon = $("theme-icon");
  try { const t = localStorage.getItem("constructforge-theme") || localStorage.getItem("rubybarley-theme"); if (t) root.setAttribute("data-theme", t); } catch (e) {}
  const sync = () => icon.textContent = root.getAttribute("data-theme") === "dark" ? "☀️ Light" : "🌙 Dark";
  sync();
  $("theme-toggle").addEventListener("click", () => {
    const n = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", n); sync();
    try { localStorage.setItem("constructforge-theme", n); } catch (e) {}
  });

  renderSourcesUI();
  buildList();
  const initial = allRecords().find(r => r.kind === "construct") || allRecords()[0];
  if (initial) select(initial.id);
}());
