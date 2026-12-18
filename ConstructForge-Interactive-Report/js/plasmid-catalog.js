/* plasmid-catalog.js — Verified public catalog of standard molecular cloning
 * plasmids and kit references for PCR and restriction digest planning.
 *
 * ConstructForge never invents sequences: every 1-click import entry points to
 * a verified NCBI GenBank accession fetched live on demand. Addgene kit items
 * link directly to the official Addgene sequence pages so downloaded .gbk files
 * can be dropped straight into the viewer.
 */
(function (global) {
  "use strict";

  global.CF_PLASMID_SOURCES = [
    {
      id: "addgene-gg",
      name: "Addgene Golden Gate Kits",
      shortName: "Addgene Golden Gate Kits",
      tag: "Addgene",
      url: "https://www.addgene.org/search/catalog/plasmid-kits/?q=golden+gate",
      description: "Browse MoClo, GoldenBraid, YTK, CIDAR, and modular Type IIS plasmid kits with maps and .gbk downloads."
    },
    {
      id: "addgene-plasmids",
      name: "Addgene Plasmid Catalog",
      shortName: "Addgene Plasmid Catalog",
      tag: "Addgene",
      url: "https://www.addgene.org/search/catalog/plasmids/",
      description: "Search 130,000+ community-deposited plasmids by gene, backbone, promoter, species, or resistance marker."
    },
    {
      id: "addgene-crispr",
      name: "Addgene CRISPR Plasmids",
      shortName: "Addgene CRISPR",
      tag: "Addgene",
      url: "https://www.addgene.org/crispr/",
      description: "Curated SpCas9, Cas12a, base/prime editing, and plant/mammalian gRNA expression backbones."
    },
    {
      id: "ncbi-nuccore",
      name: "NCBI GenBank (Nucleotide)",
      shortName: "NCBI GenBank",
      tag: "Direct import",
      url: "https://www.ncbi.nlm.nih.gov/nuccore",
      description: "Open-access GenBank records. Copy any accession number into the NCBI lookup tab for 1-click import."
    },
    {
      id: "snapgene-plasmids",
      name: "SnapGene Plasmid Library",
      shortName: "SnapGene Plasmids",
      tag: "Annotated maps",
      url: "https://www.snapgene.com/plasmids",
      description: "Well-annotated cloning, expression, plant binary, and CRISPR backbones available to inspect and export."
    },
    {
      id: "igem-parts",
      name: "iGEM Registry of Standard Parts",
      shortName: "iGEM Parts Registry",
      tag: "Parts",
      url: "https://parts.igem.org/",
      description: "Standardized promoters, terminators, reporters, and modular synthetic biology part sequences."
    },
    {
      id: "seva-plasmids",
      name: "SEVA Plasmid Database",
      shortName: "SEVA Plasmids",
      tag: "Modular",
      url: "https://seva-plasmids.com/",
      description: "Standard European Vector Architecture modular bacterial plasmids with standardized origins and markers."
    },
    {
      id: "rebase",
      name: "REBASE Restriction Enzymes",
      shortName: "REBASE Enzymes",
      tag: "Enzymes",
      url: "https://rebase.neb.com/rebase/rebase.html",
      description: "Authoritative restriction enzyme recognition sequences, cut sites, and isoschizomer reference."
    }
  ];

  global.CF_PLASMID_CATALOG = [
    /* ── Golden Gate & Modular Cloning ────────────────────────────────────── */
    {
      id: "pYLsgRNA-OsU6a-LacZ",
      name: "pYLsgRNA-OsU6a/LacZ",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "ncbi",
      accession: "KR029106.1",
      lengthBp: 3491,
      enzymes: "BsaI",
      markers: "AmpR · LacZ",
      summary: "BsaI Golden Gate shuttle vector with LacZ blue/white screening for modular assembly."
    },
    {
      id: "pYLsgRNA-OsU6a",
      name: "pYLsgRNA-OsU6a",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "ncbi",
      accession: "KR029105.1",
      lengthBp: 3289,
      enzymes: "BsaI",
      markers: "AmpR",
      summary: "Monocot U6 promoter shuttle vector for BsaI Golden Gate cassette assembly."
    },
    {
      id: "pYLsgRNA-OsU6b",
      name: "pYLsgRNA-OsU6b",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "ncbi",
      accession: "KR029107.1",
      lengthBp: 3175,
      enzymes: "BsaI",
      markers: "AmpR",
      summary: "Companion OsU6b Golden Gate shuttle vector for multi-cassette assembly."
    },
    {
      id: "GG-eYFP-Part",
      name: "Golden Gate eYFP reporter part",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "ncbi",
      accession: "OK165501.1",
      lengthBp: 1128,
      enzymes: "BsaI / BbsI",
      markers: "Reporter part",
      summary: "Verified modular Golden Gate fluorescent reporter insert (eYFP) for assembly screening."
    },
    {
      id: "GG-mCherry-Part",
      name: "Golden Gate mCherry reporter part",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "ncbi",
      accession: "OK165502.1",
      lengthBp: 852,
      enzymes: "BsaI / BbsI",
      markers: "Reporter part",
      summary: "Verified modular Golden Gate red fluorescent reporter insert (mCherry)."
    },
    {
      id: "addgene-moclo-toolkit",
      name: "MoClo Toolkit (Marillonnet Lab)",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "addgene",
      addgeneId: "1000000044",
      addgeneUrl: "https://www.addgene.org/kits/marillonnet-moclo/",
      enzymes: "BsaI · BpiI (BbsI)",
      markers: "Level 0 / 1 / 2 kit",
      summary: "Standard plant/modular Golden Gate kit (pICH41308, pICH47732, pAGM4673). Download .gbk from Addgene and drop here."
    },
    {
      id: "addgene-moclo-plant",
      name: "MoClo Plant Parts Kit (Patron Lab)",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "addgene",
      addgeneId: "1000000047",
      addgeneUrl: "https://www.addgene.org/kits/patron-moclo/",
      enzymes: "BsaI · BpiI (BbsI)",
      markers: "Plant promoters & terminators",
      summary: "Standardised plant promoters, terminators and selectable markers for MoClo Golden Gate."
    },
    {
      id: "addgene-pICH47732",
      name: "pICH47732 (MoClo Level 1 Pos 1)",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "addgene",
      addgeneId: "48000",
      addgeneUrl: "https://www.addgene.org/48000/sequences/",
      enzymes: "BsaI · BpiI (BbsI)",
      markers: "AmpR · LacZ",
      summary: "MoClo Level 1 position 1 forward acceptor backbone. Download .gbk from Addgene and drop in the file tab."
    },
    {
      id: "addgene-pAGM4673",
      name: "pAGM4673 (MoClo Level 2 Binary)",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "addgene",
      addgeneId: "48014",
      addgeneUrl: "https://www.addgene.org/48014/sequences/",
      enzymes: "BpiI (BbsI) · BsaI",
      markers: "KanR · T-DNA binary",
      summary: "MoClo Level 2 Agrobacterium binary acceptor vector for multigene plant T-DNA assembly."
    },
    {
      id: "addgene-ytk",
      name: "MoClo-YTK Yeast Toolkit (Dueber Lab)",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "addgene",
      addgeneId: "1000000061",
      addgeneUrl: "https://www.addgene.org/kits/dueber-moclo-ytk/",
      enzymes: "BsmBI · BsaI",
      markers: "96-part yeast modular kit",
      summary: "Standardized BsmBI/BsaI Golden Gate toolkit for S. cerevisiae. Download .gbk files from Addgene and drop here."
    },
    {
      id: "addgene-cidar-moclo",
      name: "CIDAR MoClo Kit (Densmore Lab)",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "addgene",
      addgeneId: "1000000059",
      addgeneUrl: "https://www.addgene.org/kits/densmore-cidar-moclo/",
      enzymes: "BsaI · BbsI",
      markers: "E. coli modular assembly kit",
      summary: "Bacterial MoClo Golden Gate toolkit (DVA/DVK destination vectors). Download .gbk from Addgene and drop here."
    },
    {
      id: "addgene-goldenbraid",
      name: "GoldenBraid 2.0 / 3.0 Plant Kit (Orzaez Lab)",
      category: "goldengate",
      categoryLabel: "Golden Gate / MoClo",
      source: "addgene",
      addgeneId: "1000000076",
      addgeneUrl: "https://www.addgene.org/kits/orzaez-goldenbraid/",
      enzymes: "BsaI · BsmBI",
      markers: "Alpha / Omega binary vectors",
      summary: "Iterative plant Golden Gate system (pUPD2, pDGB3α/Ω). Download .gbk files from Addgene and drop in the upload tab."
    },

    /* ── CRISPR / Cas9 Genome Editing Vectors ─────────────────────────────── */
    {
      id: "pYLCRISPR-Cas9Pubi-H",
      name: "pYLCRISPR/Cas9Pubi-H",
      category: "crispr",
      categoryLabel: "CRISPR / Cas9",
      source: "ncbi",
      accession: "KR029109.1",
      lengthBp: 16419,
      enzymes: "BsaI",
      markers: "HygR · KanR · ZmUbi-Cas9",
      summary: "Monocot (barley/rice/maize) multiplex CRISPR/Cas9 binary vector using BsaI Golden Gate assembly."
    },
    {
      id: "pYLCRISPR-Cas9Pubi-B",
      name: "pYLCRISPR/Cas9Pubi-B",
      category: "crispr",
      categoryLabel: "CRISPR / Cas9",
      source: "ncbi",
      accession: "KR029110.1",
      lengthBp: 15889,
      enzymes: "BsaI",
      markers: "Bar (Basta) · KanR · ZmUbi-Cas9",
      summary: "Monocot multiplex CRISPR/Cas9 binary vector with phosphinothricin (Bar) plant selection."
    },
    {
      id: "pYLCRISPR-Cas9P35s-H",
      name: "pYLCRISPR/Cas9P35s-H",
      category: "crispr",
      categoryLabel: "CRISPR / Cas9",
      source: "ncbi",
      accession: "KR029111.1",
      lengthBp: 15227,
      enzymes: "BsaI",
      markers: "HygR · KanR · 35S-Cas9",
      summary: "Dicot multiplex CRISPR/Cas9 binary vector driven by CaMV 35S promoter with BsaI entry."
    },
    {
      id: "addgene-pRGEB32",
      name: "pRGEB32 (Plant Cas9 Binary)",
      category: "crispr",
      categoryLabel: "CRISPR / Cas9",
      source: "addgene",
      addgeneId: "63142",
      addgeneUrl: "https://www.addgene.org/63142/sequences/",
      enzymes: "BsaI",
      markers: "HygR · KanR",
      summary: "Widely used monocot plant binary Cas9 vector with tRNA-gRNA BsaI insertion site."
    },
    {
      id: "addgene-pX330",
      name: "pX330-U6-Chimeric_BB-CBh-hSpCas9",
      category: "crispr",
      categoryLabel: "CRISPR / Cas9",
      source: "addgene",
      addgeneId: "42230",
      addgeneUrl: "https://www.addgene.org/42230/sequences/",
      enzymes: "BbsI",
      markers: "AmpR · CBh-SpCas9",
      summary: "Classic Zhang Lab SpCas9 cloning backbone with BbsI Golden Gate guide insertion."
    },

    /* ── Plant Transformation Binary Vectors ──────────────────────────────── */
    {
      id: "pCAMBIA-1300",
      name: "pCAMBIA-1300",
      category: "binary",
      categoryLabel: "Plant Binary",
      source: "ncbi",
      accession: "AF234296.1",
      lengthBp: 8958,
      enzymes: "MCS (EcoRI–HindIII)",
      markers: "KanR (bacteria) · HygR (plant)",
      summary: "Standard Agrobacterium T-DNA binary vector with pUC18 polylinker and hygromycin selection."
    },
    {
      id: "pCAMBIA-1301",
      name: "pCAMBIA-1301",
      category: "binary",
      categoryLabel: "Plant Binary",
      source: "ncbi",
      accession: "AF234297.1",
      lengthBp: 11849,
      enzymes: "MCS (EcoRI–HindIII)",
      markers: "KanR · HygR · GUS (uidA)",
      summary: "pCAMBIA binary vector carrying intron-containing GUS reporter for transformation validation."
    },
    {
      id: "pBI121",
      name: "pBI121",
      category: "binary",
      categoryLabel: "Plant Binary",
      source: "ncbi",
      accession: "AF485783.1",
      lengthBp: 14758,
      enzymes: "BamHI · SacI · HindIII",
      markers: "KanR (NPTII) · 35S-GUS",
      summary: "Classic plant binary transformation vector with CaMV 35S promoter and NOS terminator."
    },
    {
      id: "pGreen",
      name: "pGreen (0000 backbone)",
      category: "binary",
      categoryLabel: "Plant Binary",
      source: "ncbi",
      accession: "AJ007829.1",
      lengthBp: 3228,
      enzymes: "pBluescript MCS",
      markers: "KanR · compact T-DNA",
      summary: "Compact binary Ti plasmid backbone designed for easy cloning before Agrobacterium co-transformation."
    },

    /* ── Classic Molecular Cloning Backbones ──────────────────────────────── */
    {
      id: "pUC19",
      name: "pUC19",
      category: "classic",
      categoryLabel: "Classic Cloning",
      source: "ncbi",
      accession: "L09137.2",
      lengthBp: 2686,
      enzymes: "EcoRI · BamHI · HindIII · KpnI · SalI",
      markers: "AmpR · lacZα",
      summary: "High-copy E. coli cloning vector with standard multiple cloning site and blue/white screening."
    },
    {
      id: "pUC18",
      name: "pUC18",
      category: "classic",
      categoryLabel: "Classic Cloning",
      source: "ncbi",
      accession: "L08752.1",
      lengthBp: 2686,
      enzymes: "HindIII · BamHI · EcoRI (reverse MCS)",
      markers: "AmpR · lacZα",
      summary: "High-copy E. coli cloning vector with inverted polylinker orientation relative to pUC19."
    },
    {
      id: "pBluescript-II-SK",
      name: "pBluescript II SK(+)",
      category: "classic",
      categoryLabel: "Classic Cloning",
      source: "ncbi",
      accession: "X52328.1",
      lengthBp: 2961,
      enzymes: "KpnI · EcoRI · BamHI · NotI · SacI",
      markers: "AmpR · T3/T7 · lacZα",
      summary: "Phagemid cloning vector with T3/T7 promoters flanking an extended multiple cloning site."
    },
    {
      id: "pBR322",
      name: "pBR322",
      category: "classic",
      categoryLabel: "Classic Cloning",
      source: "ncbi",
      accession: "J01749.1",
      lengthBp: 4361,
      enzymes: "EcoRI · HindIII · BamHI · SalI · PstI",
      markers: "AmpR · TetR",
      summary: "Medium-copy foundational cloning plasmid with dual antibiotic markers."
    },
    {
      id: "pACYC184",
      name: "pACYC184",
      category: "classic",
      categoryLabel: "Classic Cloning",
      source: "ncbi",
      accession: "X06403.1",
      lengthBp: 4245,
      enzymes: "EcoRI · BamHI · HindIII · SalI",
      markers: "CmR · TetR · p15A ori",
      summary: "Low-copy p15A-origin vector compatible with ColE1/pMB1 plasmids for co-expression."
    }
  ];
}(window));
