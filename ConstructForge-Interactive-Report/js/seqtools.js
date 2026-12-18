/* ============================================================================
   seqtools.js — sequence analysis engine for the RubyBarley plasmid viewer.

   No dependencies. Everything here operates on a plain uppercase string.

   Scope note on the enzyme table: it is a CURATED set of widely used enzymes,
   not a complete REBASE mirror. Recognition sites are the standard published
   ones, but before committing an order, confirm any site that matters against
   your supplier's current catalogue. A missing enzyme here is not evidence of
   a missing site.
   ========================================================================= */
(function (global) {
  "use strict";

  const COMPLEMENT = { A:"T", C:"G", G:"C", T:"A", U:"A", N:"N",
    R:"Y", Y:"R", S:"S", W:"W", K:"M", M:"K", B:"V", V:"B", D:"H", H:"D" };

  // IUPAC code -> the set of bases it matches.
  const IUPAC = { A:"A", C:"C", G:"G", T:"T", U:"T", R:"AG", Y:"CT", S:"GC",
    W:"AT", K:"GT", M:"AC", B:"CGT", D:"AGT", H:"ACT", V:"ACG", N:"ACGT" };

  const CODONS = {
    TTT:"F",TTC:"F",TTA:"L",TTG:"L",CTT:"L",CTC:"L",CTA:"L",CTG:"L",
    ATT:"I",ATC:"I",ATA:"I",ATG:"M",GTT:"V",GTC:"V",GTA:"V",GTG:"V",
    TCT:"S",TCC:"S",TCA:"S",TCG:"S",CCT:"P",CCC:"P",CCA:"P",CCG:"P",
    ACT:"T",ACC:"T",ACA:"T",ACG:"T",GCT:"A",GCC:"A",GCA:"A",GCG:"A",
    TAT:"Y",TAC:"Y",TAA:"*",TAG:"*",CAT:"H",CAC:"H",CAA:"Q",CAG:"Q",
    AAT:"N",AAC:"N",AAA:"K",AAG:"K",GAT:"D",GAC:"D",GAA:"E",GAG:"E",
    TGT:"C",TGC:"C",TGA:"*",TGG:"W",CGT:"R",CGC:"R",CGA:"R",CGG:"R",
    AGT:"S",AGC:"S",AGA:"R",AGG:"R",GGT:"G",GGC:"G",GGA:"G",GGG:"G"
  };

  /* Enzyme table. NOT hard-coded here: it is generated from
     constructforge/enzymes.py by `python3 cli.py webdata`, which is itself
     generated from REBASE 611. Hard-coding it a second time in JavaScript is
     how the browser and the command line come to disagree about whether a
     construct carries a site, and only one of them would be right. */
  const ENZYMES = (global.CF_ENZYMES || []).map(e => ({
    name: e.name, site: e.site, cut: e.cut_top,
    type: e.type_iis ? "IIS" : undefined, note: e.note || undefined
  }));
  if (!ENZYMES.length) {
    console.error("SeqTools: no enzyme table. data/enzymes.js must load first " +
                  "(regenerate with `python3 cli.py webdata`).");
  }

  function clean(seq) {
    return (seq || "").toUpperCase().replace(/[^A-Z]/g, "");
  }

  function revcomp(seq) {
    let out = "";
    for (let i = seq.length - 1; i >= 0; i--) out += COMPLEMENT[seq[i]] || "N";
    return out;
  }

  function gcPercent(seq) {
    if (!seq.length) return 0;
    let gc = 0;
    for (const c of seq) if (c === "G" || c === "C") gc++;
    return (100 * gc / seq.length);
  }

  /** Bases that are not an unambiguous A/C/G/T — critical before ordering. */
  function ambiguous(seq) {
    const out = [];
    for (let i = 0; i < seq.length; i++) {
      const c = seq[i];
      if (!"ACGT".includes(c)) out.push({ pos: i + 1, code: c, matches: IUPAC[c] || "?" });
    }
    return out;
  }

  function translate(seq, frame) {
    let aa = "";
    for (let i = (frame || 0); i + 2 < seq.length; i += 3) {
      aa += CODONS[seq.substr(i, 3)] || "X";
    }
    return aa;
  }

  /** Open reading frames across all six frames. Positions are 1-based. */
  function findORFs(seq, minAA) {
    const min = minAA || 100, out = [];
    [["+", seq], ["-", revcomp(seq)]].forEach(([strand, s]) => {
      for (let frame = 0; frame < 3; frame++) {
        let start = null;
        for (let i = frame; i + 2 < s.length; i += 3) {
          const codon = s.substr(i, 3);
          if (codon === "ATG" && start === null) start = i;
          else if ((codon === "TAA" || codon === "TAG" || codon === "TGA") && start !== null) {
            const lenNt = i + 3 - start, lenAA = lenNt / 3 - 1;
            if (lenAA >= min) {
              const a = strand === "+" ? start + 1 : s.length - (i + 3) + 1;
              const b = strand === "+" ? i + 3 : s.length - start;
              out.push({ strand, frame: frame + 1, start: a, end: b,
                         lengthNt: lenNt, lengthAA: lenAA,
                         protein: translate(s.substr(start, lenNt), 0).replace(/\*$/, "") });
            }
            start = null;
          }
        }
      }
    });
    return out.sort((x, y) => y.lengthAA - x.lengthAA);
  }

  function siteToRegex(site) {
    return new RegExp(site.split("").map(c => {
      const set = IUPAC[c] || c;
      return set.length > 1 ? "[" + set + "]" : set;
    }).join(""), "g");
  }

  /**
   * Restriction sites. `circular` lets a site span the origin.
   * Ambiguous bases in the template are NOT treated as wildcards: a W will not
   * match A, because whether the site exists depends on how it is resolved.
   * Such positions are reported separately by `ambiguous()`.
   */
  function findSites(seq, circular) {
    const search = circular ? seq + seq.substr(0, 20) : seq;
    return ENZYMES.map(enz => {
      const hits = [];
      const seen = new Set();
      [["+", search], ["-", revcomp(search)]].forEach(([strand, s]) => {
        const re = siteToRegex(enz.site);
        let m;
        while ((m = re.exec(s)) !== null) {
          let pos = strand === "+" ? m.index + 1 : s.length - m.index - enz.site.length + 1;
          re.lastIndex = m.index + 1;
          if (pos > seq.length) { if (!circular) continue; pos = ((pos - 1) % seq.length) + 1; }
          const key = pos + strand;
          if (seen.has(key)) continue;
          seen.add(key);
          hits.push({ pos, strand, cutAfter: ((pos - 1 + enz.cut) % seq.length) + 1 });
        }
      });
      // A palindromic site is found on both strands at the same position.
      const palindromic = enz.site === revcomp(enz.site);
      const unique = palindromic
        ? hits.filter((h, i, a) => a.findIndex(x => x.pos === h.pos) === i)
        : hits;
      return { ...enz, count: unique.length,
               sites: unique.sort((a, b) => a.pos - b.pos) };
    });
  }

  /** In-silico PCR: find where two primers bind and report the amplicon. */
  function pcr(seq, fwd, rev, circular) {
    const f = clean(fwd), r = clean(rev);
    if (f.length < 10 || r.length < 10) {
      return { error: "Both primers must be at least 10 nt." };
    }
    const template = circular ? seq + seq : seq;
    const fPos = template.indexOf(f);
    const rPos = template.indexOf(revcomp(r));
    const result = {
      forward: { seq: f, length: f.length, tm: tm(f), gc: gcPercent(f), found: fPos >= 0,
                 pos: fPos >= 0 ? (fPos % seq.length) + 1 : null },
      reverse: { seq: r, length: r.length, tm: tm(r), gc: gcPercent(r), found: rPos >= 0,
                 pos: rPos >= 0 ? (rPos % seq.length) + 1 : null }
    };
    if (fPos < 0 || rPos < 0) {
      result.error = "No exact binding site for " +
        (fPos < 0 && rPos < 0 ? "either primer" : fPos < 0 ? "the forward primer" : "the reverse primer") +
        ". This tool matches exactly; it does not model mismatch tolerance.";
      return result;
    }
    if (rPos + r.length <= fPos) {
      result.error = "Primers found, but the reverse site lies upstream of the forward site — no product in this orientation.";
      return result;
    }
    const end = rPos + r.length;
    result.amplicon = {
      start: (fPos % seq.length) + 1, end: ((end - 1) % seq.length) + 1,
      length: end - fPos, gc: gcPercent(template.substring(fPos, end)),
      seq: template.substring(fPos, end)
    };
    return result;
  }

  /**
   * Primer Tm. Nearest-neighbour is the right method but needs thermodynamic
   * tables; this uses Wallace for <14 nt and the common GC formula above that,
   * which is an ESTIMATE suitable for a first look only. Check against your
   * polymerase supplier's calculator before ordering primers.
   */
  function tm(p) {
    const s = clean(p); if (!s.length) return 0;
    const gc = s.split("").filter(c => c === "G" || c === "C").length;
    if (s.length < 14) return 2 * (s.length - gc) + 4 * gc;
    return 64.9 + 41 * (gc - 16.4) / s.length;
  }

  /** Simulate a single- or multi-enzyme restriction digest and return sorted fragment sizes (bp). */
  function digestFragments(seq, enzymeNames, circular) {
    if (!seq || !seq.length || !enzymeNames || !enzymeNames.length) return [];
    const wanted = new Set(enzymeNames);
    const all = findSites(seq, circular).filter(e => wanted.has(e.name));
    const cuts = [];
    all.forEach(e => {
      e.sites.forEach(s => {
        const pos = Math.max(0, Math.min(seq.length, s.cutAfter));
        cuts.push({ pos, enzyme: e.name });
      });
    });
    if (!cuts.length) {
      return [{ length: seq.length, start: 1, end: seq.length, left: "—", right: "—", uncut: true }];
    }
    cuts.sort((a, b) => a.pos - b.pos);
    // Deduplicate identical cut coordinates
    const uniq = [];
    cuts.forEach(c => {
      if (!uniq.length || uniq[uniq.length - 1].pos !== c.pos) uniq.push(c);
    });
    const frags = [];
    if (circular) {
      for (let i = 0; i < uniq.length; i++) {
        const a = uniq[i];
        const b = uniq[(i + 1) % uniq.length];
        const len = i + 1 < uniq.length ? b.pos - a.pos : (seq.length - a.pos) + b.pos;
        if (len > 0) {
          frags.push({
            length: len,
            start: a.pos + 1,
            end: b.pos || seq.length,
            left: a.enzyme,
            right: b.enzyme
          });
        }
      }
    } else {
      let prevPos = 0, prevEnz = "5' end";
      uniq.forEach(c => {
        if (c.pos > prevPos) {
          frags.push({ length: c.pos - prevPos, start: prevPos + 1, end: c.pos, left: prevEnz, right: c.enzyme });
        }
        prevPos = c.pos;
        prevEnz = c.enzyme;
      });
      if (prevPos < seq.length) {
        frags.push({ length: seq.length - prevPos, start: prevPos + 1, end: seq.length, left: prevEnz, right: "3' end" });
      }
    }
    return frags.sort((a, b) => b.length - a.length);
  }

  /** Minimal GenBank parser: sequence, topology, plus simple-span features. */
  function parseGenBank(text) {
    const seqMatch = text.match(/\nORIGIN[^\n]*\n([\s\S]*?)\n\/\//);
    if (!seqMatch) return null;
    const seq = clean(seqMatch[1]);
    const features = [];
    const featBlock = text.split(/\nFEATURES[^\n]*\n/)[1];
    if (featBlock) {
      const body = featBlock.split(/\nORIGIN/)[0];
      const re = /^ {5}(\S+)\s+(complement\()?(\d+)\.\.(\d+)\)?/gm;
      let m;
      while ((m = re.exec(body)) !== null) {
        const nextIdx = body.indexOf("\n     ", m.index + 1);
        const after = nextIdx === -1 ? body.slice(m.index) : body.slice(m.index, nextIdx);
        const label = (after.match(/\/(?:label|gene|product|note)="([^"]+)"/) || [])[1];
        features.push({ type: m[1], start: +m[3], end: +m[4],
                        strand: m[2] ? "-" : "+", label: label || m[1] });
      }
    }
    const locusLine = (text.match(/^LOCUS\s+[^\n]+/m) || [""])[0];
    const name = (locusLine.match(/^LOCUS\s+(\S+)/) || [])[1] || "unnamed";
    const circular = /\bcircular\b/i.test(locusLine);
    const def = (text.match(/\nDEFINITION\s+([^\n]+)/) || [])[1] || "";
    return { name, definition: def, seq, features, circular };
  }

  function parseFasta(text) {
    const lines = text.split(/\r?\n/);
    const header = lines.find(l => l.startsWith(">")) || ">unnamed";
    return { name: header.slice(1).split(/[|\s]/)[0] || "unnamed",
             definition: header.slice(1), features: [], circular: false,
             seq: clean(lines.filter(l => !l.startsWith(">")).join("")) };
  }

  function parseAny(text) {
    if (/^LOCUS\s/m.test(text)) return parseGenBank(text);
    if (/^>/m.test(text)) return parseFasta(text);
    const seq = clean(text);
    return seq ? { name: "pasted", definition: "raw sequence", seq, features: [], circular: false } : null;
  }

  global.SeqTools = { clean, revcomp, gcPercent, ambiguous, translate, findORFs,
                      findSites, digestFragments, pcr, tm, parseAny, parseGenBank, parseFasta,
                      ENZYMES, IUPAC };
}(window));
