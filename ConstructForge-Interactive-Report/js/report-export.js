/* report-export.js — Self-contained PDF 1.4 & printable document exporter for
 * ConstructForge Interactive Report. Runs 100% in the browser with zero
 * external dependencies and no window.open/window.alert calls.
 */
(function () {
  "use strict";

  var SECTION_DEFS = [
    { id: "exec", label: "Overview — What it is", desc: "Five-step pipeline, scope boundaries and rationale" },
    { id: "refusals", label: "Refusal semantics — Why it refuses", desc: "Unsourced protocol refusal and order-readiness exit codes" },
    { id: "construct", label: "Construct & order-readiness", desc: "Sequence metrics, SHA-256 and active synthesis blockers" },
    { id: "enzymes", label: "Restriction screen", desc: "Declared enzymes, Type IIS verdict table and scan details" },
    { id: "funnel", label: "Screening funnel", desc: "Sourced stage efficiencies, scenario counts and invariant" },
    { id: "evidence", label: "Evidence & provenance", desc: "Stage library status, REBASE 611 provenance and parts table" },
    { id: "limits", label: "Limits & compliance status", desc: "Design-stage disclaimers, known limitations and compliance" },
    { id: "features", label: "Construct feature map & annotations", desc: "Linear feature diagram and GenBank feature coordinates" },
    { id: "rebase", label: "Appendix: Full REBASE 611 enzyme table", desc: "All 39 recognition sites, cut positions and notes" }
  ];

  /* ── Shared helpers ─────────────────────────────────────────────────────── */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function num(n) {
    return Number(n).toLocaleString("en-GB");
  }

  function cleanText(s) {
    return String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  }

  var IUPAC = {
    A: "A", C: "C", G: "G", T: "T", U: "T", R: "AG", Y: "CT", S: "GC",
    W: "AT", K: "GT", M: "AC", B: "CGT", D: "AGT", H: "ACT", V: "ACG", N: "ACGT"
  };
  var COMP = {
    A: "T", C: "G", G: "C", T: "A", U: "A", N: "N", R: "Y", Y: "R", S: "S",
    W: "W", K: "M", M: "K", B: "V", V: "B", D: "H", H: "D"
  };

  function rc(s) {
    return s.split("").reverse().map(function (c) { return COMP[c] || "N"; }).join("");
  }

  function hasSite(seq, site) {
    for (var i = 0; i + site.length <= seq.length; i++) {
      var ok = true;
      for (var j = 0; j < site.length; j++) {
        var have = IUPAC[seq[i + j]];
        if (!have || have.length === 4) { ok = false; break; }
        var want = IUPAC[site[j]];
        var inter = have.split("").filter(function (b) { return want.indexOf(b) >= 0; });
        if (!inter.length || inter.length !== have.length) { ok = false; break; }
      }
      if (ok) { return true; }
    }
    return false;
  }

  function seqOf(rec) {
    var m = /\nORIGIN\s*\n([\s\S]*?)\n\/\//.exec((rec && rec.genbank) || "");
    return m ? m[1].replace(/[^A-Za-z]/g, "").toUpperCase() : "";
  }

  function parseGenBankFeatures(gbText) {
    if (!gbText) { return []; }
    var lines = gbText.split(/\r?\n/);
    var inFeat = false;
    var feats = [];
    var cur = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (/^FEATURES\s/.test(line)) { inFeat = true; continue; }
      if (/^(ORIGIN|BASE COUNT|\/\/)/.test(line)) { break; }
      if (!inFeat) { continue; }
      var m = /^ {5}(\S+)\s+(.+)$/.exec(line);
      if (m) {
        if (cur) { feats.push(cur); }
        var type = m[1];
        var loc = m[2].trim();
        var strand = loc.indexOf("complement(") === 0 ? "-" : "+";
        var nums = loc.match(/\d+/g) || ["1", "1"];
        var start = parseInt(nums[0], 10);
        var end = parseInt(nums[nums.length - 1], 10);
        cur = { type: type, start: start, end: end, strand: strand, label: "", note: "", db_xref: "" };
      } else if (cur && /^ {21}/.test(line)) {
        var q = line.trim();
        if (q.indexOf("/") === 0) {
          var qm = /^\/([^=]+)=?"?([^"]*)"?$/.exec(q);
          if (qm) {
            var k = qm[1], v = qm[2].replace(/"$/, "");
            if ((k === "label" || k === "gene" || k === "product") && !cur.label) {
              cur.label = v;
            } else if (k === "note" && !cur.note) {
              cur.note = v;
            } else if (k === "db_xref" && !cur.db_xref) {
              cur.db_xref = v;
            }
          }
        } else if (cur.note && cur.note.length < 180) {
          cur.note += " " + q.replace(/"$/, "");
        }
      }
    }
    if (cur) { feats.push(cur); }
    return feats.filter(function (f) { return f.type !== "source"; }).map(function (f) {
      var lbl = f.label;
      if (!lbl && f.note) {
        lbl = f.note.replace(/^UNRESOLVED:\s*/i, "").split(".")[0].trim();
      }
      if (!lbl) { lbl = f.type; }
      return {
        type: f.type,
        label: lbl,
        start: f.start,
        end: f.end,
        length: Math.max(0, f.end - f.start + 1),
        strand: f.strand,
        db_xref: f.db_xref || ""
      };
    });
  }

  function computeTypeIISVerdicts(enzymes, sequences) {
    var cdsRecords = (sequences || []).filter(function (r) { return r.kind === "part"; });
    return (enzymes || []).filter(function (e) { return e.type_iis; }).map(function (e) {
      var blocked = cdsRecords.filter(function (r) {
        var s = seqOf(r);
        return hasSite(s, e.site) || hasSite(s, rc(e.site));
      }).map(function (r) { return r.id; });
      return {
        name: e.name,
        site: e.site,
        blocked: blocked,
        usable: blocked.length === 0,
        verdict: blocked.length ? blocked.length + " to domesticate" : "usable as-is"
      };
    });
  }

  function getReportBundle() {
    var D = window.CF_DATA || { protocols: [], constructs: [] };
    var ENZ = window.CF_ENZYMES || [];
    var SEQ = window.CF_SEQUENCES || [];
    var first = (D.constructs && D.constructs[0]) || null;
    var generatedUtc = first ? first.generated_utc : "";
    var constructs = D.constructs || [];
    var protocols = D.protocols || [];
    var parts = SEQ.filter(function (r) { return r.kind === "part"; });
    var seqConstructs = SEQ.filter(function (r) { return r.kind === "construct"; }).map(function (r) {
      var rawSeq = seqOf(r);
      return {
        id: r.id,
        label: r.label,
        description: r.description || "",
        length: rawSeq.length,
        order_ready: !!r.order_ready,
        verified_elements: r.verified_elements || 0,
        unresolved_gaps: r.unresolved_gaps || 0,
        features: parseGenBankFeatures(r.genbank)
      };
    });
    return {
      generatedUtc: generatedUtc,
      exportedUtc: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      constructs: constructs,
      protocols: protocols,
      enzymes: ENZ,
      typeIIS: computeTypeIISVerdicts(ENZ, SEQ),
      parts: parts,
      seqConstructs: seqConstructs,
      funnel: first ? first.funnel : null
    };
  }

  /* ── Inline SVG Feature Map (literal hex only for WebKit / print safety) ─ */
  var FEATURE_COLOUR = {
    CDS: "#B5176B",
    promoter: "#3B6EA5",
    terminator: "#54C9BA",
    assembly_gap: "#C2483F",
    misc_feature: "#D4AF37"
  };

  function featureColor(type) {
    return FEATURE_COLOUR[type] || "#64748B";
  }

  function buildFeatureSvg(sc) {
    var feats = sc.features || [];
    var L = sc.length || 1;
    var W = 760, H = 128, pad = 24, track = 54;
    function x(p) { return pad + (p / L) * (W - 2 * pad); }
    var svg = '<svg viewBox="0 0 ' + W + " " + H + '" width="100%" height="' + H +
      '" xmlns="http://www.w3.org/2000/svg" style="display:block;max-width:100%">';
    svg += '<line x1="' + pad + '" y1="' + (track + 10) + '" x2="' + (W - pad) + '" y2="' + (track + 10) +
      '" stroke="#64748B" stroke-width="2"/>';
    for (var i = 0; i <= 8; i++) {
      var p = Math.round((L * i) / 8);
      var xp = x(p).toFixed(1);
      svg += '<line x1="' + xp + '" y1="' + (track + 10) + '" x2="' + xp + '" y2="' + (track + 17) + '" stroke="#64748B"/>';
      svg += '<text x="' + xp + '" y="' + (track + 30) +
        '" font-size="9.5" fill="#475569" text-anchor="middle" font-family="JetBrains Mono, monospace">' +
        num(p) + "</text>";
    }
    feats.forEach(function (f, idx) {
      var x1 = x(f.start);
      var w = Math.max(3, x(f.end) - x1);
      var row = idx % 2 === 0 ? track - 22 : track - 2;
      var col = featureColor(f.type);
      var dash = f.type === "assembly_gap" ? ' stroke-dasharray="4 2" stroke="#FFFFFF" stroke-width="1"' : "";
      svg += '<rect x="' + x1.toFixed(1) + '" y="' + row + '" width="' + w.toFixed(1) +
        '" height="17" rx="3" fill="' + col + '"' + dash + "/>";
      if (w > 44) {
        var maxChars = Math.max(4, Math.floor(w / 6.2));
        var lbl = f.label.length > maxChars ? f.label.slice(0, maxChars - 1) + "…" : f.label;
        svg += '<text x="' + (x1 + w / 2).toFixed(1) + '" y="' + (row + 12) +
          '" font-size="9" fill="#FFFFFF" text-anchor="middle" font-family="Inter, Helvetica, sans-serif">' +
          esc(lbl) + "</text>";
      }
    });
    svg += "</svg>";
    return svg;
  }

  /* ── Shared Printable HTML Document Builder ─────────────────────────────── */
  function buildPrintableBodyHtml(selectedIds, bundle) {
    var sel = {};
    selectedIds.forEach(function (id) { sel[id] = true; });
    var partsHtml = [];

    // Cover / Masthead
    partsHtml.push(
      '<header class="cf-print-cover">' +
        '<div class="cf-print-kicker">CoSE ConstructForge · Full Interactive Report Export</div>' +
        '<h1 class="cf-print-title">Sourced Construct Design Report</h1>' +
        '<p class="cf-print-sub">Design tooling for plant transformation constructs: sourced parts, gap-honest assembly, restriction screening and a screening funnel that refuses to guess.</p>' +
        '<div class="cf-print-meta">' +
          '<span><strong>Status:</strong> Design stage — nothing synthesised or transformed</span>' +
          (bundle.generatedUtc ? '<span><strong>Report data:</strong> ' + esc(bundle.generatedUtc) + "</span>" : "") +
          '<span><strong>Exported:</strong> ' + esc(bundle.exportedUtc) + "</span>" +
          '<span><strong>Enzymes:</strong> ' + bundle.enzymes.length + " (REBASE 611)</span>" +
        "</div>" +
      "</header>"
    );

    // Clone static & dynamic content cleanly from the live views for exact fidelity
    var viewOrder = ["exec", "refusals", "construct", "enzymes", "funnel", "evidence", "limits"];
    var secNum = 0;
    viewOrder.forEach(function (id) {
      if (!sel[id]) { return; }
      var el = document.getElementById("view-" + id);
      if (!el) { return; }
      secNum += 1;
      var clone = el.cloneNode(true);
      // Remove duplicate IDs inside the cloned document
      clone.removeAttribute("id");
      clone.querySelectorAll("[id]").forEach(function (n) { n.removeAttribute("id"); });
      // Remove "Open any of these in the sequence viewer" interactive-only link hint? Keep links readable
      var h1 = clone.querySelector("h1.view-title");
      if (h1) {
        var titleText = h1.textContent;
        h1.innerHTML = '<span class="cf-sec-num">' + String(secNum).padStart(2, "0") + "</span> " + esc(titleText);
      }
      partsHtml.push('<section class="cf-print-section">' + clone.innerHTML + "</section>");
    });

    // Optional Section: Construct Feature Map & Table
    if (sel.features && bundle.seqConstructs.length) {
      secNum += 1;
      var fh = '<section class="cf-print-section">' +
        '<h1 class="view-title"><span class="cf-sec-num">' + String(secNum).padStart(2, "0") + "</span> Construct feature map &amp; annotations</h1>" +
        '<p class="view-sub">Linear feature coordinates parsed from the bundled GenBank construct scaffold(s).</p>';
      bundle.seqConstructs.forEach(function (sc) {
        fh += '<div class="card">' +
          '<div class="card-title">' + esc(sc.id) + " (" + num(sc.length) + " bp) " +
          (sc.order_ready ? '<span class="verdict ok">order-ready</span>' : '<span class="verdict no">scaffold — not order-ready</span>') +
          "</div>" +
          (sc.description ? "<p>" + esc(sc.description) + "</p>" : "") +
          '<div class="cf-print-map">' + buildFeatureSvg(sc) +
          '<div class="cf-print-legend">' +
            '<span><i style="background:#B5176B"></i>CDS (verified part)</span>' +
            '<span><i style="background:#C2483F"></i>assembly_gap (placeholder N-run)</span>' +
          "</div></div>" +
          '<table class="rb"><tr><th>Feature</th><th>Type</th><th class="num">Start</th><th class="num">End</th><th class="num">Length (bp)</th><th>Strand</th><th>Reference</th></tr>';
        sc.features.forEach(function (f) {
          fh += "<tr><td>" + esc(f.label) + "</td><td><code>" + esc(f.type) + "</code></td>" +
            '<td class="num">' + num(f.start) + '</td><td class="num">' + num(f.end) +
            '</td><td class="num">' + num(f.length) + "</td><td>" + esc(f.strand) +
            "</td><td>" + (f.db_xref ? "<code>" + esc(f.db_xref) + "</code>" : "—") + "</td></tr>";
        });
        fh += "</table></div>";
      });
      fh += "</section>";
      partsHtml.push(fh);
    }

    // Optional Appendix: Full REBASE 611 Enzyme Table
    if (sel.rebase && bundle.enzymes.length) {
      secNum += 1;
      var rh = '<section class="cf-print-section">' +
        '<h1 class="view-title"><span class="cf-sec-num">' + String(secNum).padStart(2, "0") + "</span> Appendix: REBASE 611 enzyme library</h1>" +
        '<p class="view-sub">All ' + bundle.enzymes.length + " enzymes generated from <code>constructforge/enzymes.py</code> (REBASE v611).</p>" +
        '<table class="rb"><tr><th>Enzyme</th><th>Recognition site</th><th>Type</th><th class="num">Top cut</th><th>Note</th></tr>';
      bundle.enzymes.forEach(function (e) {
        rh += "<tr><td><strong>" + esc(e.name) + "</strong></td><td><code>" + esc(e.site) + "</code></td>" +
          "<td>" + (e.type_iis ? "Type IIS" : "Type II") + '</td><td class="num">' + esc(e.cut_top) +
          '</td><td class="muted">' + esc(e.note || "—") + "</td></tr>";
      });
      rh += "</table></section>";
      partsHtml.push(rh);
    }

    partsHtml.push(
      '<footer class="cf-print-footer">' +
        "CoSE ConstructForge · Design-stage tooling — nothing here has been ordered, synthesised or transformed · " +
        (bundle.generatedUtc ? "Data generated " + esc(bundle.generatedUtc) : "") +
      "</footer>"
    );

    return partsHtml.join("\n");
  }

  function buildStandaloneHtml(selectedIds, bundle) {
    var bodyContent = buildPrintableBodyHtml(selectedIds, bundle);
    var css = [
      ":root { --cose-primary:#3B6EA5; --cose-primary-dark:#2F5985; --cose-accent:#3FB6A8; --cose-danger:#EF4444; --cose-warning:#F59E0B; --bg-app:#FFFFFF; --bg-card:#FFFFFF; --bg-card-hover:#F8FAFC; --text-main:#0F172A; --text-muted:#475569; --text-light:#64748B; --border-light:#E2E8F0; --border-medium:#CBD5E1; --font-sans:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif; --font-mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }",
      "*, *::before, *::after { box-sizing:border-box; margin:0; padding:0; }",
      "body { font-family:var(--font-sans); background:#F1F5F9; color:var(--text-main); line-height:1.58; -webkit-print-color-adjust:exact; print-color-adjust:exact; }",
      ".standalone-bar { position:sticky; top:0; z-index:10; background:#2F5985; color:#fff; padding:10px 24px; display:flex; align-items:center; justify-content:space-between; gap:12px; font-size:13px; }",
      ".standalone-bar button { background:#3FB6A8; color:#0F172A; border:none; border-radius:6px; padding:7px 14px; font-weight:700; cursor:pointer; font-family:inherit; font-size:13px; }",
      ".standalone-page { max-width:960px; margin:24px auto; background:#fff; padding:40px 48px; border-radius:10px; box-shadow:0 4px 20px rgba(15,23,42,0.08); }",
      ".cf-print-cover { border-bottom:3px solid #3B6EA5; padding-bottom:18px; margin-bottom:26px; }",
      ".cf-print-kicker { font-family:var(--font-mono); font-size:11px; text-transform:uppercase; letter-spacing:1px; color:#3B6EA5; font-weight:700; margin-bottom:6px; }",
      ".cf-print-title { font-size:28px; font-weight:800; letter-spacing:-0.6px; color:#0F172A; margin-bottom:8px; }",
      ".cf-print-sub { font-size:14.5px; color:#475569; margin-bottom:14px; }",
      ".cf-print-meta { display:flex; flex-wrap:wrap; gap:8px 18px; font-size:12px; color:#334155; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; padding:10px 14px; }",
      ".cf-print-section { margin-bottom:28px; padding-bottom:18px; border-bottom:1px solid #E2E8F0; }",
      ".cf-print-section:last-of-type { border-bottom:none; }",
      "h1.view-title { font-size:20px; font-weight:800; letter-spacing:-0.3px; margin:0 0 6px; color:#0F172A; break-after:avoid; }",
      ".cf-sec-num { font-family:var(--font-mono); color:#3FB6A8; font-size:15px; margin-right:4px; }",
      ".view-sub { color:#475569; font-size:13.5px; margin-bottom:14px; }",
      "h2.sec-title { font-size:15.5px; font-weight:700; margin:18px 0 8px; color:#2F5985; break-after:avoid; }",
      "p { font-size:13.5px; line-height:1.62; margin-bottom:10px; }",
      "ul, ol { margin:0 0 12px 20px; font-size:13.5px; line-height:1.6; }",
      "li { margin-bottom:4px; }",
      "code { font-family:var(--font-mono); font-size:11.5px; background:#F1F5F9; padding:1px 4px; border-radius:3px; }",
      "pre.code { font-family:var(--font-mono); font-size:11.5px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; padding:12px 14px; overflow-x:auto; white-space:pre-wrap; margin:10px 0 12px; break-inside:avoid; }",
      ".cf-flow { display:grid; grid-template-columns:repeat(5,1fr); gap:10px; margin:12px 0 16px; }",
      ".cf-step { border:1px solid #E2E8F0; border-radius:6px; padding:10px; background:#F8FAFC; break-inside:avoid; }",
      ".cf-step .n { font-family:var(--font-mono); font-size:10.5px; color:#2A8C80; font-weight:700; }",
      ".cf-step .t { font-weight:700; font-size:12.5px; margin:2px 0 4px; }",
      ".cf-step .d { font-size:11.5px; color:#475569; line-height:1.45; }",
      ".card { border:1px solid #CBD5E1; border-radius:8px; padding:16px 18px; margin-bottom:14px; break-inside:avoid; }",
      ".card-title { font-size:15px; font-weight:700; margin-bottom:8px; }",
      ".callout { border:1px solid #E2E8F0; border-left:4px solid #3FB6A8; border-radius:0 6px 6px 0; padding:12px 15px; margin:12px 0; background:#F8FAFC; break-inside:avoid; }",
      ".callout.danger { border-left-color:#EF4444; background:#FEF2F2; }",
      ".callout.warn { border-left-color:#F59E0B; background:#FFFBEB; }",
      ".callout-head { font-weight:700; font-size:13px; margin-bottom:4px; }",
      ".callout p:last-child { margin-bottom:0; }",
      ".kv { display:grid; grid-template-columns:150px 1fr; gap:5px 14px; font-size:13px; margin:8px 0 12px; }",
      ".kv dt { color:#475569; font-weight:600; }",
      "table.rb { width:100%; border-collapse:collapse; margin:10px 0 14px; font-size:12.5px; }",
      "table.rb th { background:#2F5985; color:#fff; text-align:left; padding:8px 10px; font-weight:600; font-size:11.5px; }",
      "table.rb td { padding:7px 10px; border-top:1px solid #E2E8F0; vertical-align:top; }",
      "table.rb tr:nth-child(even) td { background:#F8FAFC; }",
      "table.rb td.num, table.rb th.num { font-family:var(--font-mono); text-align:right; }",
      "table.rb tr { break-inside:avoid; }",
      ".verdict { display:inline-block; padding:2px 8px; border-radius:10px; font-size:10.5px; font-weight:700; }",
      ".verdict.ok { background:rgba(16,185,129,0.16); color:#047857; }",
      ".verdict.no { background:rgba(239,68,68,0.16); color:#B91C1C; }",
      ".muted { color:#64748B; font-size:12px; }",
      ".cf-print-map { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; padding:12px; margin:10px 0 12px; break-inside:avoid; }",
      ".cf-print-legend { display:flex; gap:16px; font-size:11.5px; color:#475569; margin-top:6px; }",
      ".cf-print-legend i { display:inline-block; width:10px; height:10px; border-radius:2px; margin-right:5px; vertical-align:-1px; }",
      ".cf-print-footer { margin-top:24px; padding-top:12px; border-top:1px solid #CBD5E1; font-size:11px; color:#64748B; text-align:center; }",
      "a { color:#3B6EA5; }",
      "@page { size: auto; margin: 14mm 14mm 16mm; }",
      "@media print { body { background:#fff; } .standalone-bar { display:none !important; } .standalone-page { max-width:none; margin:0; padding:0; box-shadow:none; border-radius:0; } }"
    ].join("\n");

    return "<!DOCTYPE html>\n<html lang=\"en\" data-theme=\"light\">\n<head>\n<meta charset=\"UTF-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n" +
      "<title>ConstructForge — Full Report (Printable)</title>\n" +
      "<style>\n" + css + "\n</style>\n</head>\n<body>\n" +
      '<div class="standalone-bar"><span><strong>CoSE ConstructForge</strong> — Printable Full Report</span>' +
      '<button type="button" onclick="window.print()">Print / Save as PDF</button></div>\n' +
      '<article class="standalone-page">\n' + bodyContent + "\n</article>\n</body>\n</html>\n";
  }

  /* ── Pure-JS Vector PDF 1.4 Writer ──────────────────────────────────────── */
  var WINANSI_MAP = {
    "\u2014": "\\227", // em-dash
    "\u2013": "\\226", // en-dash
    "\u2018": "\\221", // left single quote
    "\u2019": "\\222", // right single quote
    "\u201C": "\\223", // left double quote
    "\u201D": "\\224", // right double quote
    "\u2022": "\\225", // bullet
    "\u2026": "\\205", // ellipsis
    "\u00B7": "\\267", // middle dot
    "\u00A0": " ",     // nbsp
    "\u2192": "->",    // right arrow
    "\u2190": "<-",    // left arrow
    "\u00D7": "\\327", // multiplication sign
    "\u00B0": "\\260", // degree
    "\u00B1": "\\261"  // plus-minus
  };

  function pdfEscape(str) {
    var s = String(str == null ? "" : str);
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === "\\") { out += "\\\\"; }
      else if (ch === "(") { out += "\\("; }
      else if (ch === ")") { out += "\\)"; }
      else if (WINANSI_MAP[ch]) { out += WINANSI_MAP[ch]; }
      else {
        var code = ch.charCodeAt(0);
        if (code >= 32 && code <= 126) { out += ch; }
        else if (code === 9 || code === 10 || code === 13) { out += " "; }
        else { out += "?"; }
      }
    }
    return out;
  }

  // Approximate character width ratio for Helvetica (F1/F2) and Courier (F3/F4)
  function charWidthRatio(ch, fontKey) {
    if (fontKey === "F3" || fontKey === "F4") { return 0.60; }
    var boldBoost = fontKey === "F2" ? 1.05 : 1.0;
    if ("ilI1.,:;'|! ".indexOf(ch) >= 0) { return 0.28 * boldBoost; }
    if ("fjrt()-[]".indexOf(ch) >= 0) { return 0.34 * boldBoost; }
    if ("mwMW@%".indexOf(ch) >= 0) { return 0.84 * boldBoost; }
    if ("\u2014".indexOf(ch) >= 0) { return 0.95 * boldBoost; }
    if (ch >= "A" && ch <= "Z") { return 0.67 * boldBoost; }
    if (ch >= "0" && ch <= "9") { return 0.56 * boldBoost; }
    return 0.53 * boldBoost;
  }

  function measureText(str, size, fontKey) {
    var s = String(str == null ? "" : str);
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      w += charWidthRatio(s[i], fontKey) * size;
    }
    return w;
  }

  function wrapLines(text, maxWidth, size, fontKey) {
    var raw = String(text == null ? "" : text).replace(/\r\n/g, "\n").split("\n");
    var out = [];
    raw.forEach(function (para) {
      if (!para.trim()) { out.push(""); return; }
      var words = para.split(/\s+/);
      var line = "";
      words.forEach(function (word) {
        if (!word) { return; }
        var cand = line ? line + " " + word : word;
        if (measureText(cand, size, fontKey) <= maxWidth) {
          line = cand;
        } else {
          if (line) { out.push(line); }
          // Break overlong token (e.g. sha256 or long accession)
          if (measureText(word, size, fontKey) > maxWidth) {
            var chunk = "";
            for (var i = 0; i < word.length; i++) {
              if (measureText(chunk + word[i], size, fontKey) > maxWidth && chunk) {
                out.push(chunk);
                chunk = word[i];
              } else {
                chunk += word[i];
              }
            }
            line = chunk;
          } else {
            line = word;
          }
        }
      });
      if (line) { out.push(line); }
    });
    return out.length ? out : [""];
  }

  function hexToRgb(hex) {
    var h = hex.replace("#", "");
    return [
      (parseInt(h.slice(0, 2), 16) / 255).toFixed(3),
      (parseInt(h.slice(2, 4), 16) / 255).toFixed(3),
      (parseInt(h.slice(4, 6), 16) / 255).toFixed(3)
    ].join(" ");
  }

  function PdfDoc(options) {
    var isA4 = options && options.pageSize === "a4";
    this.W = isA4 ? 595.28 : 612;
    this.H = isA4 ? 841.89 : 792;
    this.M = 46; // left/right margin
    this.topY = this.H - 52;
    this.bottomY = 50;
    this.contentW = this.W - 2 * this.M;
    this.pages = [];
    this.cur = null;
    this.y = this.topY;
    this.metaFooter = (options && options.footerText) || "CoSE ConstructForge";
    this.newPage(true);
  }

  PdfDoc.prototype.newPage = function (isFirst) {
    var cmds = [];
    if (!isFirst) {
      // Running header on pages 2+
      cmds.push(hexToRgb("#E2E8F0") + " RG 0.6 w " + this.M + " " + (this.H - 36).toFixed(2) + " m " +
        (this.W - this.M).toFixed(2) + " " + (this.H - 36).toFixed(2) + " l S");
      cmds.push("BT /F2 8 Tf " + hexToRgb("#3B6EA5") + " rg " + this.M + " " + (this.H - 28).toFixed(2) +
        " Td (CoSE ConstructForge \\227 Sourced Construct Design Report) Tj ET");
      cmds.push("BT /F1 8 Tf " + hexToRgb("#64748B") + " rg " + (this.W - this.M - 122).toFixed(2) + " " +
        (this.H - 28).toFixed(2) + " Td (Design stage \\227 not synthesised) Tj ET");
    }
    this.cur = cmds;
    this.pages.push(cmds);
    this.y = isFirst ? this.H - 42 : this.topY;
  };

  PdfDoc.prototype.ensureSpace = function (needed) {
    if (this.y - needed < this.bottomY) {
      this.newPage(false);
    }
  };

  PdfDoc.prototype.rect = function (x, yTop, w, h, fillHex, strokeHex, lineW) {
    var yBottom = yTop - h;
    var cmd = "";
    if (fillHex) { cmd += hexToRgb(fillHex) + " rg "; }
    if (strokeHex) { cmd += hexToRgb(strokeHex) + " RG " + (lineW || 0.6) + " w "; }
    cmd += x.toFixed(2) + " " + yBottom.toFixed(2) + " " + w.toFixed(2) + " " + h.toFixed(2) + " re ";
    cmd += fillHex && strokeHex ? "B" : fillHex ? "f" : "S";
    this.cur.push(cmd);
  };

  PdfDoc.prototype.line = function (x1, y1, x2, y2, strokeHex, lineW, dash) {
    var cmd = "q " + hexToRgb(strokeHex) + " RG " + (lineW || 0.6) + " w ";
    if (dash) { cmd += "[" + dash + "] 0 d "; }
    cmd += x1.toFixed(2) + " " + y1.toFixed(2) + " m " + x2.toFixed(2) + " " + y2.toFixed(2) + " l S Q";
    this.cur.push(cmd);
  };

  PdfDoc.prototype.text = function (str, x, yBaseline, size, fontKey, colorHex) {
    this.cur.push(
      "BT /" + fontKey + " " + size + " Tf " + hexToRgb(colorHex || "#0F172A") + " rg " +
      x.toFixed(2) + " " + yBaseline.toFixed(2) + " Td (" + pdfEscape(str) + ") Tj ET"
    );
  };

  PdfDoc.prototype.sectionHeader = function (numStr, title, subtitle) {
    this.ensureSpace(subtitle ? 58 : 38);
    if (this.y < this.topY - 6) {
      this.y -= 10;
    }
    // Teal accent bar + title
    this.rect(this.M, this.y, 4, 18, "#3FB6A8", null);
    this.text(numStr, this.M + 10, this.y - 13, 11, "F4", "#2A8C80");
    this.text(title, this.M + 30, this.y - 14, 15, "F2", "#0F172A");
    this.y -= 22;
    this.line(this.M, this.y, this.W - this.M, this.y, "#CBD5E1", 0.7);
    this.y -= 10;
    if (subtitle) {
      this.paragraph(subtitle, { size: 9.5, color: "#475569", after: 10 });
    }
  };

  PdfDoc.prototype.subHeading = function (title) {
    this.ensureSpace(28);
    this.y -= 4;
    this.text(title, this.M, this.y - 11, 11.5, "F2", "#2F5985");
    this.y -= 18;
  };

  PdfDoc.prototype.paragraph = function (text, opts) {
    var o = opts || {};
    var size = o.size || 9.5;
    var font = o.font || "F1";
    var color = o.color || "#1E293B";
    var leading = o.leading || size * 1.45;
    var indent = o.indent || 0;
    var lines = wrapLines(text, this.contentW - indent, size, font);
    for (var i = 0; i < lines.length; i++) {
      this.ensureSpace(leading + 2);
      this.text(lines[i], this.M + indent, this.y - size, size, font, color);
      this.y -= leading;
    }
    this.y -= (o.after != null ? o.after : 6);
  };

  PdfDoc.prototype.bulletList = function (items, opts) {
    var o = opts || {};
    var size = o.size || 9.2;
    var color = o.color || "#1E293B";
    var leading = size * 1.45;
    var indent = 14;
    items.forEach(function (item) {
      var lines = wrapLines(item, this.contentW - indent, size, "F1");
      this.ensureSpace(lines.length * leading + 4);
      this.text("\u2022", this.M + 4, this.y - size, size, "F2", o.bulletColor || "#3B6EA5");
      for (var i = 0; i < lines.length; i++) {
        this.text(lines[i], this.M + indent, this.y - size, size, "F1", color);
        this.y -= leading;
      }
      this.y -= 2;
    }, this);
    this.y -= 5;
  };

  PdfDoc.prototype.callout = function (heading, bodyLines, variant) {
    var accent = variant === "danger" ? "#EF4444" : variant === "warn" ? "#F59E0B" : "#3FB6A8";
    var bg = variant === "danger" ? "#FEF2F2" : variant === "warn" ? "#FFFBEB" : "#F8FAFC";
    var padX = 12, padY = 9;
    var wrapped = [];
    (Array.isArray(bodyLines) ? bodyLines : [bodyLines]).forEach(function (p) {
      wrapped = wrapped.concat(wrapLines(p, this.contentW - padX * 2 - 4, 9, "F1"));
    }, this);
    var boxH = padY * 2 + (heading ? 15 : 0) + wrapped.length * 13;
    this.ensureSpace(boxH + 8);
    this.rect(this.M, this.y, this.contentW, boxH, bg, "#E2E8F0", 0.6);
    this.rect(this.M, this.y, 3.5, boxH, accent, null);
    var ty = this.y - padY;
    if (heading) {
      this.text(heading, this.M + padX + 2, ty - 9.5, 9.8, "F2", variant === "danger" ? "#991B1B" : "#0F172A");
      ty -= 15;
    }
    wrapped.forEach(function (ln) {
      this.text(ln, this.M + padX + 2, ty - 9, 9, "F1", "#1E293B");
      ty -= 13;
    }, this);
    this.y -= boxH + 9;
  };

  PdfDoc.prototype.codeBlock = function (text) {
    var raw = String(text || "").split(/\r?\n/);
    var lines = [];
    raw.forEach(function (ln) {
      var w = wrapLines(ln, this.contentW - 20, 8, "F3");
      lines = lines.concat(w);
    }, this);
    var boxH = 14 + lines.length * 11.2;
    this.ensureSpace(boxH + 8);
    this.rect(this.M, this.y, this.contentW, boxH, "#F8FAFC", "#CBD5E1", 0.6);
    var ty = this.y - 8;
    lines.forEach(function (ln) {
      this.text(ln, this.M + 10, ty - 8, 8, "F3", "#0F172A");
      ty -= 11.2;
    }, this);
    this.y -= boxH + 9;
  };

  PdfDoc.prototype.table = function (columns, rows) {
    // columns: [{ header, width (fraction 0..1), align, font }]
    var colWidths = columns.map(function (c) { return c.width * this.contentW; }, this);
    var headerH = 20;
    var cellPadX = 6;
    var cellPadY = 5;
    var fontSize = 8.4;
    var lineH = 11.4;
    var self = this;

    function drawHeader() {
      self.rect(self.M, self.y, self.contentW, headerH, "#2F5985", "#2F5985", 0.5);
      var cx = self.M;
      columns.forEach(function (col, idx) {
        var cw = colWidths[idx];
        var tx = cx + cellPadX;
        if (col.align === "right") {
          tx = cx + cw - cellPadX - measureText(col.header, 8.2, "F2");
        }
        self.text(col.header, tx, self.y - 13, 8.2, "F2", "#FFFFFF");
        cx += cw;
      });
      self.y -= headerH;
    }

    this.ensureSpace(headerH + 24);
    drawHeader();

    rows.forEach(function (row, rIdx) {
      var cellLines = columns.map(function (col, cIdx) {
        var val = row[cIdx];
        var text = typeof val === "object" && val !== null ? val.text : String(val == null ? "" : val);
        var fnt = (typeof val === "object" && val !== null && val.font) || col.font || "F1";
        return {
          lines: wrapLines(text, colWidths[cIdx] - cellPadX * 2, fontSize, fnt),
          font: fnt,
          color: (typeof val === "object" && val !== null && val.color) || "#0F172A"
        };
      });
      var maxLines = Math.max.apply(null, cellLines.map(function (c) { return c.lines.length; }));
      var rowH = Math.max(18, cellPadY * 2 + maxLines * lineH);

      if (self.y - rowH < self.bottomY) {
        self.newPage(false);
        drawHeader();
      }

      var bg = rIdx % 2 === 1 ? "#F8FAFC" : "#FFFFFF";
      self.rect(self.M, self.y, self.contentW, rowH, bg, "#E2E8F0", 0.4);
      var cx = self.M;
      columns.forEach(function (col, cIdx) {
        var cw = colWidths[cIdx];
        var cell = cellLines[cIdx];
        var ty = self.y - cellPadY;
        cell.lines.forEach(function (ln) {
          var tx = cx + cellPadX;
          if (col.align === "right") {
            tx = cx + cw - cellPadX - measureText(ln, fontSize, cell.font);
          }
          self.text(ln, tx, ty - fontSize, fontSize, cell.font, cell.color);
          ty -= lineH;
        });
        cx += cw;
      });
      self.y -= rowH;
    });
    this.y -= 10;
  };

  PdfDoc.prototype.drawFeatureMap = function (sc) {
    var boxH = 92;
    this.ensureSpace(boxH + 10);
    this.rect(this.M, this.y, this.contentW, boxH, "#F8FAFC", "#CBD5E1", 0.6);
    var pad = 16;
    var left = this.M + pad;
    var right = this.M + this.contentW - pad;
    var span = right - left;
    var L = sc.length || 1;
    var trackY = this.y - 52;

    // Backbone line
    this.line(left, trackY, right, trackY, "#64748B", 1.4);
    for (var i = 0; i <= 6; i++) {
      var bp = Math.round((L * i) / 6);
      var x = left + (bp / L) * span;
      this.line(x, trackY, x, trackY - 5, "#64748B", 0.7);
      var lbl = num(bp);
      var lw = measureText(lbl, 7, "F3");
      this.text(lbl, x - lw / 2, trackY - 14, 7, "F3", "#475569");
    }

    (sc.features || []).forEach(function (f, idx) {
      var x1 = left + (f.start / L) * span;
      var w = Math.max(3, ((f.end - f.start) / L) * span);
      var yTop = idx % 2 === 0 ? trackY + 26 : trackY + 12;
      var col = featureColor(f.type);
      this.rect(x1, yTop, w, 12, col, f.type === "assembly_gap" ? "#FFFFFF" : null, 0.5);
      if (w > 40) {
        var shortLbl = f.label.length > 14 ? f.label.slice(0, 13) + "…" : f.label;
        var tw = measureText(shortLbl, 6.8, "F2");
        if (tw < w - 4) {
          this.text(shortLbl, x1 + (w - tw) / 2, yTop - 8.8, 6.8, "F2", "#FFFFFF");
        }
      }
    }, this);

    // Legend
    var legY = this.y - boxH + 10;
    this.rect(left, legY + 7, 8, 8, "#B5176B", null);
    this.text("CDS (verified part)", left + 12, legY, 7.5, "F1", "#475569");
    this.rect(left + 110, legY + 7, 8, 8, "#C2483F", null);
    this.text("assembly_gap (placeholder N-run)", left + 122, legY, 7.5, "F1", "#475569");

    this.y -= boxH + 10;
  };

  PdfDoc.prototype.toBlob = function () {
    var totalPages = this.pages.length;
    for (var p = 0; p < totalPages; p++) {
      var cmds = this.pages[p];
      // Add footer to every page
      cmds.push(hexToRgb("#E2E8F0") + " RG 0.6 w " + this.M + " 38 m " +
        (this.W - this.M).toFixed(2) + " 38 l S");
      cmds.push("BT /F1 7.8 Tf " + hexToRgb("#64748B") + " rg " + this.M + " 26 Td (" +
        pdfEscape(this.metaFooter) + ") Tj ET");
      var pgStr = "Page " + (p + 1) + " of " + totalPages;
      var pgW = measureText(pgStr, 7.8, "F2");
      cmds.push("BT /F2 7.8 Tf " + hexToRgb("#475569") + " rg " + (this.W - this.M - pgW).toFixed(2) +
        " 26 Td (" + pdfEscape(pgStr) + ") Tj ET");
    }

    // Object numbering:
    // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold,
    // 5: F3 Courier, 6: F4 Courier-Bold, 7..: Page + Content pairs
    var objects = [];
    var pageObjNums = [];
    var firstPageObj = 7;

    for (var i = 0; i < totalPages; i++) {
      pageObjNums.push(firstPageObj + i * 2);
    }

    objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    objects.push("2 0 obj\n<< /Type /Pages /Kids [" +
      pageObjNums.map(function (n) { return n + " 0 R"; }).join(" ") +
      "] /Count " + totalPages + " >>\nendobj\n");
    objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");
    objects.push("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n");
    objects.push("5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n");
    objects.push("6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>\nendobj\n");

    for (var j = 0; j < totalPages; j++) {
      var pageObj = firstPageObj + j * 2;
      var contentObj = pageObj + 1;
      var stream = this.pages[j].join("\n") + "\n";
      objects.push(
        pageObj + " 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
        this.W.toFixed(2) + " " + this.H.toFixed(2) + "] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> " +
        "/Contents " + contentObj + " 0 R >>\nendobj\n"
      );
      objects.push(
        contentObj + " 0 obj\n<< /Length " + stream.length + " >>\nstream\n" +
        stream + "endstream\nendobj\n"
      );
    }

    var pdf = "%PDF-1.4\n";
    var offsets = [0];
    objects.forEach(function (obj) {
      offsets.push(pdf.length);
      pdf += obj;
    });

    var xrefStart = pdf.length;
    pdf += "xref\n0 " + (objects.length + 1) + "\n";
    pdf += "0000000000 65535 f \n";
    for (var k = 1; k < offsets.length; k++) {
      pdf += String(offsets[k]).padStart(10, "0") + " 00000 n \n";
    }
    pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" +
      xrefStart + "\n%%EOF\n";

    return new Blob([pdf], { type: "application/pdf" });
  };

  function generatePdfBlob(selectedIds, bundle, pageSize) {
    var sel = {};
    selectedIds.forEach(function (id) { sel[id] = true; });
    var footer = "CoSE ConstructForge · Design stage (nothing synthesised)" +
      (bundle.generatedUtc ? " · Data: " + bundle.generatedUtc : "");
    var doc = new PdfDoc({ pageSize: pageSize || "letter", footerText: footer });

    // Cover Banner
    var bannerH = 98;
    doc.rect(doc.M, doc.y, doc.contentW, bannerH, "#2F5985", "#2F5985", 0.5);
    doc.rect(doc.M, doc.y, doc.contentW, 5, "#3FB6A8", null);
    doc.text("CoSE CONSTRUCTFORGE  ·  FULL INTERACTIVE REPORT", doc.M + 16, doc.y - 22, 8.5, "F4", "#7BE0D3");
    doc.text("Sourced Construct Design Report", doc.M + 16, doc.y - 44, 19, "F2", "#FFFFFF");
    var coverSub = wrapLines(
      "Design tooling for plant transformation constructs: sourced parts, gap-honest assembly, restriction screening and a screening funnel that refuses to guess.",
      doc.contentW - 32, 9.2, "F1"
    );
    var cy = doc.y - 60;
    coverSub.forEach(function (ln) {
      doc.text(ln, doc.M + 16, cy, 9.2, "F1", "#E2E8F0");
      cy -= 12.5;
    });
    doc.y -= bannerH + 8;

    // Metadata strip
    doc.rect(doc.M, doc.y, doc.contentW, 24, "#F8FAFC", "#CBD5E1", 0.6);
    var metaLine = "Status: Design stage — nothing synthesised" +
      (bundle.generatedUtc ? "   ·   Data: " + bundle.generatedUtc : "") +
      "   ·   Exported: " + bundle.exportedUtc;
    doc.text(metaLine, doc.M + 10, doc.y - 15, 8, "F3", "#334155");
    doc.y -= 34;

    var secNum = 0;
    function nextNum() { secNum += 1; return String(secNum).padStart(2, "0"); }

    // 1. Overview
    if (sel.exec) {
      doc.sectionHeader(
        nextNum(),
        "Sourced construct design",
        "Fetch parts by accession, assemble them with every unresolved element left visible, screen for the restriction sites that would block assembly, and compute a screening funnel only from sourced figures."
      );
      doc.table(
        [
          { header: "Step", width: 0.08, font: "F4" },
          { header: "Stage", width: 0.24, font: "F2" },
          { header: "Behaviour", width: 0.68, font: "F1" }
        ],
        [
          ["01", "Parts registry", "Fetch by accession, verify the length against the record, keep IUPAC codes and report them."],
          ["02", "Gap-honest assembly", "An element nobody has sourced becomes a marked assembly_gap, never silent sequence."],
          ["03", "Restriction screen", "Both strands, IUPAC-aware. Declared enzymes block order-readiness."],
          ["04", "Screening funnel", "Computed from sourced efficiencies, or refused outright."],
          ["05", "Order-readiness", "What still blocks synthesis, in writing, with a non-zero exit code."]
        ]
      );
      doc.callout(
        "What it is not",
        "Not a sequence editor, not an alignment tool, not a LIMS. Those are solved elsewhere and solved better. The scope is locked to the five steps above in constructforge/__init__.py."
      );
      doc.subHeading("Why this exists");
      doc.paragraph("It generalises the one-off scripts written for CoSE RubyBarley into a tool that works for any construct and any chassis. The proof that it is a generalisation rather than a rewrite: given a spec file, it reproduces RubyBarley's hand-assembled T-DNA byte for byte, and the test suite pins that checksum.");
      doc.paragraph("It also carries no regulatory exposure of its own — it designs, it does not transform — which is why it was built before the biology programmes it supports.");
    }

    // 2. Refusals
    if (sel.refusals) {
      doc.sectionHeader(
        nextNum(),
        "Why it refuses",
        "Two behaviours look like bugs and are the point of the tool."
      );
      doc.subHeading("An unsourced protocol produces no funnel at all");
      doc.paragraph("A partial funnel would understate how much input material is needed by exactly the factor nobody can quantify. And a number with a caveat attached survives being copied into a budget — the caveat does not travel with it. So no number is produced.");
      doc.codeBlock(
        "$ python3 cli.py funnel --chassis arabidopsis_thaliana --method agrobacterium_floral_dip\n" +
        "REFUSED: arabidopsis_thaliana/agrobacterium_floral_dip is not fully sourced.\n\n" +
        "Missing stages:\n" +
        "  - transformation (Independent transformants per dipped plant...)\n" +
        "  - single_insertion (Fraction of primary transformants carrying a single T-DNA locus)"
      );
      doc.paragraph("Exit code 3, distinct from both success and error: a refusal is a real answer.", { color: "#475569", size: 9 });
      doc.subHeading("An incomplete construct exits non-zero");
      doc.paragraph("build returns 1 while any gap, ambiguous base or forbidden restriction site remains, so no pipeline can green-light ordering a construct that is not ready to order.");
      doc.callout(
        "An unrun check is not a passed check",
        "If a spec declares no enzymes, the restriction screen does not run, and the report says exactly that rather than printing a clean result. Which enzyme matters depends on the assembly method, so guessing one would block orders for no stated reason."
      );
    }

    // 3. Construct
    if (sel.construct) {
      doc.sectionHeader(
        nextNum(),
        "Construct",
        "The worked example, built from specs/rubybarley_tdna1.json."
      );
      if (!bundle.constructs.length) {
        doc.callout("No construct generated", "Run python3 cli.py webdata to populate construct data.", "danger");
      } else {
        bundle.constructs.forEach(function (rep) {
          var c = rep.construct;
          doc.subHeading(c.name + "  [" + (c.order_ready ? "ORDER-READY" : "NOT ORDER-READY") + "]");
          doc.paragraph(c.description || "");
          doc.table(
            [
              { header: "Property", width: 0.25, font: "F2" },
              { header: "Value", width: 0.75, font: "F1" }
            ],
            [
              ["Status", { text: c.order_ready ? "Order-ready" : "Not order-ready", font: "F2", color: c.order_ready ? "#047857" : "#B91C1C" }],
              ["Length", { text: num(c.length_bp) + " bp", font: "F3" }],
              ["Elements", c.verified_elements + " verified, " + c.gaps + " gap(s)"],
              ["SHA-256", { text: c.sha256, font: "F3" }],
              ["Screened for", c.domesticate && c.domesticate.length ? c.domesticate.slice().sort().join(", ") : "nothing declared — screen not run"]
            ]
          );
          if (c.blockers && c.blockers.length) {
            doc.paragraph("Blocking items preventing synthesis order:", { font: "F2", color: "#991B1B", after: 4 });
            doc.bulletList(c.blockers, { bulletColor: "#EF4444" });
          }
        });
      }
    }

    // 4. Restriction screen
    if (sel.enzymes) {
      doc.sectionHeader(
        nextNum(),
        "Restriction screen",
        "A construct for Golden Gate must carry no internal site for the enzyme doing the assembly."
      );
      var dec = (bundle.constructs[0] && bundle.constructs[0].construct.domesticate) || [];
      doc.callout(
        "What this construct declares",
        dec.length
          ? "The spec requires " + dec.slice().sort().join(" and ") + " to be absent. Any site found blocks order-readiness."
          : "This spec declares no enzymes, so the restriction screen did not run. That is not the same as passing it."
      );
      doc.subHeading("Which Type IIS enzyme is usable");
      doc.paragraph("Each coding sequence in the worked example carries at least one Type IIS site — but no single enzyme is blocked by all of them, so the fix is domestication rather than abandoning Golden Gate.");
      if (bundle.typeIIS.length) {
        doc.table(
          [
            { header: "Enzyme", width: 0.18, font: "F2" },
            { header: "Site", width: 0.18, font: "F3" },
            { header: "Blocked by", width: 0.36, font: "F1" },
            { header: "Verdict", width: 0.28, font: "F2" }
          ],
          bundle.typeIIS.map(function (v) {
            return [
              v.name,
              v.site,
              v.blocked.length ? v.blocked.join(", ") : "—",
              { text: v.verdict, font: "F2", color: v.usable ? "#047857" : "#B91C1C" }
            ];
          })
        );
      }
      doc.subHeading("Two things a naive scan gets wrong");
      doc.paragraph("Type IIS sites are not palindromic. BsaI is GGTCTC, whose reverse complement GAGACC is a different string, so a single-strand scan misses roughly half the sites. Most of the sites found in this construct are on the minus strand and would have been missed.");
      doc.paragraph("An ambiguous base makes a site uncertain, not absent. A site overlapping an IUPAC code that could supply the needed base is reported as possible. An N is treated as no information instead: calling every window across a placeholder run a possible site produced over a thousand phantom hits that buried the real ones.");
    }

    // 5. Screening funnel
    if (sel.funnel) {
      doc.sectionHeader(
        nextNum(),
        "Screening funnel",
        "How much input material is needed to reach a target number of events — computed only from sourced figures."
      );
      var F = bundle.funnel;
      if (!F) {
        doc.callout("No funnel attached", "No funnel was attached to the construct.", "danger");
      } else if (F.status === "refused") {
        var missingLines = (F.missing_stages || []).map(function (g) { return g.key + " — " + g.why; });
        doc.callout("Refused — " + F.protocol + " is not fully sourced", missingLines.concat(["No funnel is produced."]), "danger");
      } else {
        doc.paragraph("Protocol " + F.protocol + ", target " + F.target_events + " independent events.", { font: "F2" });
        doc.table(
          [
            { header: "Stage", width: 0.34, font: "F1" },
            { header: "Value", width: 0.12, align: "right", font: "F3" },
            { header: "Reported range", width: 0.28, font: "F1" },
            { header: "Source", width: 0.26, font: "F3" }
          ],
          F.stages.map(function (s) {
            var rng = (s.lo !== null && s.hi !== null)
              ? (s.lo * 100).toFixed(1) + "–" + (s.hi * 100).toFixed(1) + "%"
              : "point value, no reported variance";
            return [s.label, (s.value * 100).toFixed(1) + "%", rng, s.source];
          })
        );
        doc.table(
          [
            { header: "Scenario", width: 0.34, font: "F2" },
            { header: "Events per input", width: 0.22, align: "right", font: "F3" },
            { header: "Inputs required", width: 0.22, align: "right", font: "F3" },
            { header: "9 cm dishes", width: 0.22, align: "right", font: "F3" }
          ],
          F.scenarios.map(function (s) {
            return [s.name, (s.per_input * 100).toFixed(2) + "%", num(s.inputs_required), s.dishes ? String(s.dishes) : "—"];
          })
        );
        doc.callout("The number that does not move — " + F.lines_to_screen + " lines to screen", F.invariant);
        if (F.sources && F.sources.length) {
          doc.paragraph(
            "Verified sources: " + F.sources.map(function (s) {
              return (s.doi || s.accession) + " (verified " + s.verified + ")";
            }).join(" · "),
            { size: 8.5, color: "#475569" }
          );
        }
      }
    }

    // 6. Evidence & provenance
    if (sel.evidence) {
      doc.sectionHeader(nextNum(), "Evidence & provenance", "Stage library status, enzyme snapshot provenance and verified sequence records.");
      doc.subHeading("Stage library");
      doc.paragraph("A protocol is usable only when every stage carries a source. The rest name their gaps.");
      doc.table(
        [
          { header: "Protocol", width: 0.56, font: "F3" },
          { header: "Sourced stages", width: 0.16, align: "right", font: "F3" },
          { header: "Gaps", width: 0.12, align: "right", font: "F3" },
          { header: "Usable", width: 0.16, font: "F2" }
        ],
        bundle.protocols.map(function (p) {
          return [
            p.id,
            String(p.stages_sourced),
            String(p.gaps),
            { text: p.usable ? "yes" : "refuses", font: "F2", color: p.usable ? "#047857" : "#B91C1C" }
          ];
        })
      );
      doc.subHeading("Enzyme definitions");
      doc.paragraph("All " + bundle.enzymes.length + " recognition sequences and cut positions are generated from REBASE version 611, retrieved 3 November 2026. The snapshot is vendored and the test suite re-checks the library against it offline, because a single mistyped site would produce a confidently clean scan — the worst failure this tool could have.");
      doc.paragraph("The table in this report is generated from the same Python module by python3 cli.py webdata. It is not maintained a second time in JavaScript.", { size: 8.8, color: "#475569" });
      doc.subHeading("Sequence records");
      doc.paragraph("Parts are fetched by accession and their length checked against the record. An IUPAC code is preserved and reported rather than stripped — a parser that drops one shortens a coding sequence by a base and frameshifts everything downstream.");
      if (bundle.parts.length) {
        doc.table(
          [
            { header: "Part", width: 0.17, font: "F2" },
            { header: "Accession", width: 0.18, font: "F3" },
            { header: "Organism", width: 0.31, font: "F1" },
            { header: "Ambiguous", width: 0.16, font: "F3" },
            { header: "Synthesis-ready", width: 0.18, font: "F2" }
          ],
          bundle.parts.map(function (r) {
            var amb = (r.ambiguous || []).map(function (a) { return a.position + " " + a.code; }).join(", ") || "—";
            return [
              r.id,
              r.accession || "—",
              r.organism || "—",
              amb,
              { text: r.synthesis_ready ? "yes" : "no", font: "F2", color: r.synthesis_ready ? "#047857" : "#B91C1C" }
            ];
          })
        );
      }
    }

    // 7. Limits & status
    if (sel.limits) {
      doc.sectionHeader(nextNum(), "Limits & status", "Design-stage tooling. Stated rather than implied.");
      doc.callout(
        "Nothing here has been ordered, synthesised or transformed",
        "The barley funnel reproduces published figures. It has not been validated against a bench run at CoSE, because there has not been one.",
        "danger"
      );
      doc.table(
        [
          { header: "Limitation", width: 0.32, font: "F2" },
          { header: "Detail", width: 0.68, font: "F1" }
        ],
        [
          ["Only one chassis is fully sourced", "Barley. Arabidopsis and B. rapa refuse by design until someone sources them."],
          ["The MoClo enzyme pair is assumed", "RubyBarley's design doc specifies \"Golden Gate / MoClo, level 2\" and names no enzyme. The spec assumes BsaI + BbsI. That list is the only thing deciding which sites block an order — confirm it against the actual kit and backbone."],
          ["Enzyme table is a subset", bundle.enzymes.length + " enzymes, REBASE-verified. An enzyme absent from the list is not evidence of an absent site."],
          ["Gaps are a fixed 100 bp", "A placeholder length, not an estimate. Marked /estimated_length=\"unknown\" so it cannot be read as a measurement."],
          ["No codon optimisation or domestication suggestions", "The scan finds sites; fixing them is still manual. Out of scope for v1."]
        ]
      );
      doc.subHeading("Compliance");
      doc.paragraph("ConstructForge designs; it does not transform. It carries no IBC, APHIS or FDA exposure of its own. Any construct it designs remains fully gated before bench work.");
      if (bundle.generatedUtc) {
        doc.paragraph("Report data generated " + bundle.generatedUtc + " by python3 cli.py webdata.", { size: 8.5, color: "#475569" });
      }
    }

    // 8. Construct feature map & annotations
    if (sel.features && bundle.seqConstructs.length) {
      doc.sectionHeader(nextNum(), "Construct feature map & annotations", "Linear feature diagram and coordinates parsed from the bundled GenBank construct record(s).");
      bundle.seqConstructs.forEach(function (sc) {
        doc.subHeading(sc.id + " (" + num(sc.length) + " bp) — " + (sc.order_ready ? "Order-ready" : "Scaffold, not order-ready"));
        if (sc.description) { doc.paragraph(sc.description); }
        doc.drawFeatureMap(sc);
        doc.table(
          [
            { header: "Feature", width: 0.31, font: "F1" },
            { header: "Type", width: 0.16, font: "F3" },
            { header: "Start", width: 0.10, align: "right", font: "F3" },
            { header: "End", width: 0.10, align: "right", font: "F3" },
            { header: "Length", width: 0.11, align: "right", font: "F3" },
            { header: "Strand", width: 0.07, align: "right", font: "F3" },
            { header: "Reference", width: 0.15, font: "F3" }
          ],
          sc.features.map(function (f) {
            return [
              f.label,
              f.type,
              num(f.start),
              num(f.end),
              num(f.length),
              f.strand,
              f.db_xref || "—"
            ];
          })
        );
      });
    }

    // 9. Appendix: Full REBASE 611 Enzyme Library
    if (sel.rebase && bundle.enzymes.length) {
      doc.sectionHeader(nextNum(), "Appendix: REBASE 611 enzyme library", "Complete list of " + bundle.enzymes.length + " enzymes generated from constructforge/enzymes.py.");
      doc.table(
        [
          { header: "Enzyme", width: 0.18, font: "F2" },
          { header: "Recognition site", width: 0.22, font: "F3" },
          { header: "Type", width: 0.14, font: "F1" },
          { header: "Top cut", width: 0.11, align: "right", font: "F3" },
          { header: "Note", width: 0.35, font: "F1" }
        ],
        bundle.enzymes.map(function (e) {
          return [
            e.name,
            e.site,
            e.type_iis ? "Type IIS" : "Type II",
            String(e.cut_top),
            e.note || "—"
          ];
        })
      );
    }

    return doc.toBlob();
  }

  /* ── Download helper ────────────────────────────────────────────────────── */
  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function defaultFilenameBase(bundle) {
    var name = (bundle.constructs[0] && bundle.constructs[0].construct.name) || "ConstructForge-Report";
    return "ConstructForge-" + name.replace(/[^A-Za-z0-9_-]+/g, "_");
  }

  /* ── UI Controller ──────────────────────────────────────────────────────── */
  function init() {
    var modal = document.getElementById("export-modal");
    var openBtns = [].slice.call(document.querySelectorAll("[data-open-export]"));
    var closeBtns = [].slice.call(document.querySelectorAll("[data-close-export]"));
    var checklist = document.getElementById("export-sections");
    var pageSizeSel = document.getElementById("export-page-size");
    var statusEl = document.getElementById("export-status");
    var printRoot = document.getElementById("cf-print-document");
    var previewBar = document.getElementById("cf-preview-bar");
    var previewContent = document.getElementById("cf-preview-content");

    if (!modal || !checklist || !printRoot) { return; }

    // Build section checkboxes
    var html = "";
    SECTION_DEFS.forEach(function (sec) {
      var checked = sec.id !== "rebase" ? " checked" : "";
      html += '<label class="export-check">' +
        '<input type="checkbox" value="' + esc(sec.id) + '"' + checked + ">" +
        '<span><strong>' + esc(sec.label) + '</strong><small>' + esc(sec.desc) + "</small></span>" +
        "</label>";
    });
    checklist.innerHTML = html;

    function getSelectedIds() {
      return [].slice.call(checklist.querySelectorAll('input[type="checkbox"]:checked')).map(function (cb) {
        return cb.value;
      });
    }

    function setStatus(msg, isError) {
      if (!statusEl) { return; }
      statusEl.textContent = msg || "";
      statusEl.className = "export-status" + (isError ? " error" : msg ? " ok" : "");
    }

    function openModal() {
      setStatus("");
      modal.classList.add("open");
      modal.setAttribute("aria-hidden", "false");
    }

    function closeModal() {
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
    }

    openBtns.forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        openModal();
      });
    });
    closeBtns.forEach(function (btn) {
      btn.addEventListener("click", closeModal);
    });
    modal.addEventListener("click", function (e) {
      if (e.target === modal) { closeModal(); }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (modal.classList.contains("open")) { closeModal(); }
        else if (document.body.classList.contains("cf-preview-mode")) { exitPreview(); }
      }
    });

    var selectAllBtn = document.getElementById("export-select-all");
    var selectCoreBtn = document.getElementById("export-select-core");
    if (selectAllBtn) {
      selectAllBtn.addEventListener("click", function () {
        checklist.querySelectorAll('input[type="checkbox"]').forEach(function (cb) { cb.checked = true; });
      });
    }
    if (selectCoreBtn) {
      selectCoreBtn.addEventListener("click", function () {
        checklist.querySelectorAll('input[type="checkbox"]').forEach(function (cb) {
          cb.checked = cb.value !== "rebase";
        });
      });
    }

    function requireSelection() {
      var ids = getSelectedIds();
      if (!ids.length) {
        setStatus("Select at least one section to export.", true);
        return null;
      }
      return ids;
    }

    function runPdfDownload() {
      var ids = requireSelection();
      if (!ids) { return; }
      try {
        var bundle = getReportBundle();
        var size = pageSizeSel ? pageSizeSel.value : "letter";
        var blob = generatePdfBlob(ids, bundle, size);
        var filename = defaultFilenameBase(bundle) + ".pdf";
        triggerDownload(blob, filename);
        setStatus("Downloaded " + filename + " (" + Math.max(1, Math.round(blob.size / 1024)) + " KB).");
      } catch (err) {
        setStatus("PDF export failed: " + (err && err.message ? err.message : String(err)), true);
      }
    }

    function runHtmlDownload() {
      var ids = requireSelection();
      if (!ids) { return; }
      try {
        var bundle = getReportBundle();
        var docHtml = buildStandaloneHtml(ids, bundle);
        var blob = new Blob([docHtml], { type: "text/html;charset=utf-8" });
        var filename = defaultFilenameBase(bundle) + "-Printable.html";
        triggerDownload(blob, filename);
        setStatus("Downloaded " + filename + " (" + Math.max(1, Math.round(blob.size / 1024)) + " KB).");
      } catch (err) {
        setStatus("HTML export failed: " + (err && err.message ? err.message : String(err)), true);
      }
    }

    function populatePrintRoot(ids) {
      var bundle = getReportBundle();
      previewContent.innerHTML = buildPrintableBodyHtml(ids, bundle);
    }

    function enterPreview() {
      var ids = requireSelection();
      if (!ids) { return; }
      populatePrintRoot(ids);
      closeModal();
      document.body.classList.add("cf-preview-mode");
      printRoot.scrollTop = 0;
    }

    function exitPreview() {
      document.body.classList.remove("cf-preview-mode");
    }

    function runPrint(fromPreview) {
      var ids = fromPreview ? (getSelectedIds().length ? getSelectedIds() : SECTION_DEFS.map(function (s) { return s.id; })) : requireSelection();
      if (!ids) { return; }
      if (!fromPreview) {
        populatePrintRoot(ids);
        closeModal();
      }
      document.body.classList.add("cf-printing-full");
      var cleaned = false;
      function cleanup() {
        if (cleaned) { return; }
        cleaned = true;
        document.body.classList.remove("cf-printing-full");
        window.removeEventListener("afterprint", cleanup);
      }
      window.addEventListener("afterprint", cleanup);
      setTimeout(function () {
        window.print();
        // Safety fallback if browser does not fire afterprint (e.g. restricted iframe)
        setTimeout(cleanup, 1500);
      }, 60);
    }

    // Also prepare the full print document when the user invokes native Cmd/Ctrl+P
    window.addEventListener("beforeprint", function () {
      if (!document.body.classList.contains("cf-printing-full") && !document.body.classList.contains("cf-preview-mode")) {
        var ids = getSelectedIds();
        if (!ids.length) {
          ids = SECTION_DEFS.filter(function (s) { return s.id !== "rebase"; }).map(function (s) { return s.id; });
        }
        populatePrintRoot(ids);
        document.body.classList.add("cf-printing-full");
      }
    });
    window.addEventListener("afterprint", function () {
      document.body.classList.remove("cf-printing-full");
    });

    var btnPdf = document.getElementById("btn-export-pdf");
    var btnPrint = document.getElementById("btn-export-print");
    var btnHtml = document.getElementById("btn-export-html");
    var btnPreview = document.getElementById("btn-export-preview");
    if (btnPdf) { btnPdf.addEventListener("click", runPdfDownload); }
    if (btnPrint) { btnPrint.addEventListener("click", function () { runPrint(false); }); }
    if (btnHtml) { btnHtml.addEventListener("click", runHtmlDownload); }
    if (btnPreview) { btnPreview.addEventListener("click", enterPreview); }

    if (previewBar) {
      var pPdf = document.getElementById("preview-btn-pdf");
      var pPrint = document.getElementById("preview-btn-print");
      var pHtml = document.getElementById("preview-btn-html");
      var pClose = document.getElementById("preview-btn-close");
      if (pPdf) { pPdf.addEventListener("click", runPdfDownload); }
      if (pPrint) { pPrint.addEventListener("click", function () { runPrint(true); }); }
      if (pHtml) { pHtml.addEventListener("click", runHtmlDownload); }
      if (pClose) { pClose.addEventListener("click", exitPreview); }
    }
  }

  window.CFReportExport = {
    SECTION_DEFS: SECTION_DEFS,
    getReportBundle: getReportBundle,
    generatePdfBlob: generatePdfBlob,
    buildStandaloneHtml: buildStandaloneHtml,
    init: init
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
}());
