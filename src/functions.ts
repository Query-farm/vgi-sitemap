import { field, float64, int32, list, utf8 } from "@query-farm/vgi";
import { type Field, reader } from "./rows.ts";
import { crawl, parseSitemap } from "./sitemap.ts";

const text = utf8(),
  texts = list(field("item", text, false));
const FIELDS: Field[] = [
  ["kind", text, "VARCHAR", "url or sitemap entry; crawl also emits document and error rows."],
  ["entry_index", int32, "INTEGER", "Zero-based entry position within this document; duplicates are preserved."],
  ["loc", text, "VARCHAR", "Original decoded loc text, including invalid values for diagnosis."],
  ["lastmod", text, "VARCHAR", "Original date or datetime text; no assumed timezone or freshness claim."],
  ["changefreq", text, "VARCHAR", "Original optional crawl-frequency hint."],
  ["priority", float64(), "DOUBLE", "Valid priority from zero to one, otherwise NULL; not a search ranking score."],
  ["alternate_languages", texts, "VARCHAR[]", "hreflang labels in the same order as alternate_urls."],
  [
    "alternate_urls",
    texts,
    "VARCHAR[]",
    "Valid XHTML alternate URLs; language positions align with alternate_languages.",
  ],
  ["warnings", texts, "VARCHAR[]", "Missing namespace or invalid optional-value diagnostics."],
];
export const readers = [
  reader({
    name: "parse",
    title: "Parse a sitemap document",
    description: "Turn sitemap XML entries into typed SQL rows, preserving duplicates and hreflang alternatives.",
    fields: FIELDS,
    inputDoc: "UTF-8 XML text containing a sitemap urlset or sitemapindex. No network requests.",
    doc: "Parse XML urlsets and indexes locally. DTDs and custom entities are rejected. Keep kind='url' for page coverage and kind='sitemap' for index references. Alternate language and URL arrays have matching positions. Inspect error and warnings; invalid loc values remain visible. Duplicate URLs are not removed. Maximum 8 MiB XML and 50,000 entries per document.",
    run: (input) => parseSitemap(String(input)).rows,
    example:
      "SELECT kind, loc FROM sitemap.main.parse('<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\"><url><loc>https://example.com/a</loc></url></urlset>') ORDER BY loc",
    expected: [["url", "https://example.com/a"]],
  }),
  reader({
    name: "crawl",
    title: "Traverse sitemap indexes",
    description: "Read a bounded tree of same-origin sitemaps with explicit document, entry and failure observations.",
    fields: [
      ["source", text, "VARCHAR", "Requested or final sitemap document URL; never a fetched page URL."],
      ["depth", int32, "INTEGER", "Index depth, with zero for the supplied root."],
      ["document_type", text, "VARCHAR", "urlset or sitemapindex on successful document rows."],
      ["http_status", int32, "INTEGER", "HTTP response status when available."],
      ["entry_count", int32, "INTEGER", "Entries advertised by a successfully parsed document."],
      ...FIELDS,
    ],
    inputDoc: "Explicit HTTPS sitemap URL. HTTP is accepted only for an explicitly allowed loopback fixture origin.",
    doc: "Traverse only sitemap references on the exact root origin; never fetch page locs or alternate URLs. Emits document, url, sitemap and error rows. Cycle, duplicate-document and limit errors make skipped work visible; inspect errors before claiming complete coverage. Redirects must remain on the root origin. Public DNS addresses are checked and pinned; private/reserved destinations are refused. Gzip is detected by magic bytes, including .xml.gz files without Content-Encoding. One request per second per origin with bounded retries; resident transports share pacing. robots.txt is not fetched or evaluated: this function reads the supplied sitemap tree, not a page crawler. Use only where you are authorized to read those documents.",
    args: {
      max_documents: {
        value: 20,
        min: 1,
        max: 200,
        doc: "Maximum sitemap documents fetched, 1..200; skipped children are reported.",
      },
      max_depth: { value: 3, min: 0, max: 10, doc: "Maximum nested index depth, 0..10." },
      max_entries: {
        value: 100000,
        min: 1,
        max: 200000,
        doc: "Maximum total URL/index entries returned before an explicit limit error.",
      },
      timeout_ms: {
        value: 30000,
        min: 100,
        max: 60000,
        doc: "Deadline for the whole traversal, including origin waits and retries.",
      },
    },
    run: (input, args) => crawl(String(input), args),
    volatile: true,
    example: "SELECT kind, error FROM sitemap.main.crawl('ftp://example.com/sitemap.xml') ORDER BY kind, error",
    expected: [["error", "https_required"]],
  }),
];
