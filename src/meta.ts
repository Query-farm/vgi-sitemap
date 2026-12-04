import { field, type VgiDataType, type VgiField } from "@query-farm/vgi";
export const VERSION = "0.1.0";
export const CATALOG_NAME = "sitemap";
export const SOURCE_URL = "https://github.com/Query-farm/vgi-sitemap";
export const SCHEMA_CATEGORIES = [
  {
    name: "analysis",
    title: "Analysis",
    description: "Typed document analysis with provenance and explicit diagnostics.",
  },
];
export function column(name: string, type: VgiDataType, comment: string, nullable = true): VgiField {
  return field(name, type, nullable, new Map([["comment", comment]]));
}
export function objectTags(o: {
  title: string;
  category: string;
  keywords: string;
  docLlm: string;
  docMd: string;
}): Record<string, string> {
  return {
    "vgi.title": o.title,
    "vgi.category": o.category,
    "vgi.keywords": JSON.stringify(o.keywords.split(",").map((s) => s.trim())),
    "vgi.doc_llm": o.docLlm,
    "vgi.doc_md": o.docMd,
  };
}
export const CATALOG_COMMENT =
  "Sitemap URL coverage, index relationships and language alternates with bounded traversal and explicit failure evidence.";
export const CATALOG_DOC_LLM =
  "Analyze sitemap coverage in DuckDB by joining published URLs to traffic, content inventories or migration lists. XML parsing preserves duplicate entries and typed optional fields, while nested index traversal retains source and depth. Missing documents and traversal limits stay visible as observations. Public fetching uses checked DNS destinations, same-origin references, pacing and a whole-traversal deadline. This worker does not fetch the pages named by URL entries and does not establish search-engine indexation or ranking.";
export const CATALOG_DOC_MD =
  "# XML Sitemaps\n\nAnalyze sitemap coverage in DuckDB by joining published URLs to traffic, content inventories or migration lists. XML parsing preserves duplicate entries and typed optional fields, while nested index traversal retains source and depth. Missing documents and traversal limits stay visible as observations. Public fetching uses checked DNS destinations, same-origin references, pacing and a whole-traversal deadline. This worker does not fetch the pages named by URL entries and does not establish search-engine indexation or ranking.\n\nUse local XML parsing for exported documents and bounded traversal for an explicitly supplied sitemap root. Preserve duplicate entries until your analysis deliberately deduplicates them. Filter URL rows for page coverage, and inspect document and error rows before claiming completeness. Language and alternate-URL arrays use matching positions; missing dates remain unknown.";
export const SCHEMA_COMMENT = "Turn sitemap trees into auditable URL coverage and language-alternate data.";
export const SCHEMA_DOC_LLM =
  "Use local XML parsing for exported documents and bounded traversal for an explicitly supplied sitemap root. Preserve duplicate entries until your analysis deliberately deduplicates them. Filter URL rows for page coverage, and inspect document and error rows before claiming completeness. Language and alternate-URL arrays use matching positions; missing dates remain unknown.";
export const SCHEMA_DOC_MD =
  "## Document analysis\n\nUse local XML parsing for exported documents and bounded traversal for an explicitly supplied sitemap root. Preserve duplicate entries until your analysis deliberately deduplicates them. Filter URL rows for page coverage, and inspect document and error rows before claiming completeness. Language and alternate-URL arrays use matching positions; missing dates remain unknown.\n\nReaders accept correlated inputs. Invalid documents return a diagnostic row and successful empty results produce zero rows. LEFT JOIN LATERAL retains the input relation when the output is empty. Use metadata for output columns and the README for exact resource and format boundaries.";
export const AGENT_TEST_TASKS = [
  { name: "parse", prompt: "Count URL entries in a sitemap containing only https://example.com/a. Return n." },
  { name: "crawl", prompt: "Diagnose ftp://example.com/sitemap.xml without a network request. Return error." },
];
export const CATALOG_TAGS: Record<string, string> = {
  "vgi.title": "XML Sitemaps",
  "vgi.subtitle": "Turn sitemap trees into auditable URL coverage and language-alternate data.",
  "vgi.doc_llm": CATALOG_DOC_LLM,
  "vgi.doc_md": `${CATALOG_DOC_MD}\n\nSource format: [Sitemap protocol](https://www.sitemaps.org/protocol.html).`,
  "vgi.source_url": SOURCE_URL,
  "vgi.support_contact": `${SOURCE_URL}/issues`,
  "vgi.support_policy_url": `${SOURCE_URL}#support`,
  "vgi.icon_url": "https://query.farm/media-kit/products/vgi/vgi-logo.png",
  "vgi.license": "0BSD",
  "vgi.author": "Query.Farm",
  "vgi.copyright": "Copyright 2026 Query.Farm LLC",
  "vgi.keywords": JSON.stringify(["sitemap", "XML", "DuckDB", "SQL", "audit", "reports"]),
  "vgi.agent_test_tasks": JSON.stringify(AGENT_TEST_TASKS),
};
export const SCHEMA_TAGS: Record<string, string> = {
  domain: "sitemap",
  "vgi.keywords": JSON.stringify(["sitemap", "XML", "SQL", "audit"]),
  "vgi.title": "Document analysis",
  "vgi.doc_llm": SCHEMA_DOC_LLM,
  "vgi.doc_md": SCHEMA_DOC_MD,
  "vgi.categories": JSON.stringify(SCHEMA_CATEGORIES),
};
