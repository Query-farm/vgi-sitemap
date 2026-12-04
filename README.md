# XML sitemaps in DuckDB

Read sitemap URL sets and bounded index trees as typed SQL rows. Preserve
original URLs, duplicate entries, lastmod text and hreflang alternatives, then
join them to traffic or content inventories.

TypeScript implementation, version 0.1.0. The [executed coverage article](examples/audit/report.html)
shows duplicate URLs, missing traffic matches and incomplete traversal evidence.

## Attach a released worker

Use DuckDB 2.0.1 with VGI protocol 3.4. The release resolver selects the archive
for Linux x86-64/arm64, macOS arm64 or Windows x86-64:

```sql
SET allow_extension_repositories = 'allowed';
CREATE EXTENSION REPOSITORY IF NOT EXISTS query_farm
WITH PREFIX 'https://duckdb-extensions.query.farm';
INSTALL vgi FROM query_farm;
LOAD vgi FROM query_farm;
ATTACH 'sitemap' (TYPE vgi, LOCATION 'github-auto://Query-farm/vgi-sitemap@v0.1.0');
```

Archives, SHA-256 checksums, Sigstore signature bundles and build provenance are
available on the [release page](https://github.com/Query-farm/vgi-sitemap/releases/tag/v0.1.0).
For resident HTTP operation, download the matching archive and run the executable
with the flags below; compilation is only needed when working from source.

## Build and attach

Requires Bun 1.3.14 and uv. Compile and run a resident process:

```sh
make compile
./dist/vgi-sitemap-worker --http --host 127.0.0.1 --port 8000
```

Tested with stock DuckDB 2.0.1 and signed VGI extension `9773130dde`:

```sql
SET allow_extension_repositories='allowed';
CREATE EXTENSION REPOSITORY IF NOT EXISTS query_farm
WITH PREFIX 'https://duckdb-extensions.query.farm';
INSTALL vgi FROM query_farm; LOAD vgi FROM query_farm;
INSTALL httpfs; LOAD httpfs;
ATTACH 'sitemap' (TYPE vgi, LOCATION 'http://127.0.0.1:8000');

SELECT loc, lastmod, priority, alternate_languages, alternate_urls, error
FROM sitemap.main.parse('<urlset><url><loc>https://example.com/a</loc></url></urlset>');

CREATE TEMP TABLE inventory AS
SELECT * FROM sitemap.main.crawl('https://your-site.example/sitemap-index.xml');
SELECT kind, count(*) FROM inventory GROUP BY kind ORDER BY kind;
SELECT source, error FROM inventory WHERE error IS NOT NULL ORDER BY source;
```

`parse(xml)` reads supplied text without HTTP; use DuckDB `read_text` for files.
`crawl(url)` fetches the supplied root and referenced sitemap indexes. All functions
are in `sitemap.main`. Direct executable/stdio and `launch:/absolute/path/to/worker`
are also tested with Haybarn 2.0.1rc3. Resident HTTP or launch processes share origin
pacing; stdio may start isolated processes. A private HTTP deployment needs access
control before being exposed to untrusted clients.

## Rows and failure semantics

| Field | Meaning |
| --- | --- |
| `kind` | `url` or `sitemap` entry; traversal additionally emits `document` and `error` |
| `entry_index` | Original zero-based position; duplicate URLs remain separate rows |
| `loc` | Decoded original location, retained even when invalid |
| `lastmod` | Date or datetime text; no timezone, freshness or validity is invented |
| `changefreq`, `priority` | Original hint and validated 0–1 priority; not ranking scores |
| `alternate_languages`, `alternate_urls` | XHTML hreflang labels and URLs at matching array positions |
| `warnings`, `error` | Optional-value warnings and failure codes; inspect before aggregation |
| `source`, `depth` | Traversal document URL and depth, starting at zero |
| `document_type`, `entry_count`, `http_status` | Successful document observation and response information |

Parsing recognizes the Sitemap 0.9 namespace and unnamespaced documents (with a
warning). Foreign-namespace elements cannot replace core fields. XHTML alternate
links are projected; other extension fields, including image/video/news payloads,
are outside this version's typed interface. This is not full XSD validation.

Malformed XML and duplicate scalar elements produce one error row for the document.
Invalid loc values remain entry rows with `invalid_loc`; invalid optional hints
produce warnings. NULL yields `null_input`. Empty valid documents return zero parser
rows; `LEFT JOIN LATERAL` preserves their source. Traversal emits a document row even
for a successfully parsed empty sitemap. Results are buffered within explicit limits
and returned in one Arrow reply per input, including an empty reply when required.

Traversal preserves successful observations from other branches when a branch fails.
It reports cycles, duplicate document references, bounds and HTTP failures explicitly.
`duplicate_document` describes an intentionally skipped repeat. A limit, timeout or
failed branch means the observed URL inventory may be incomplete. No URL is silently
substituted or resolved against a base: loc must be an absolute HTTP(S) URL. Page locs
and hreflang destinations are data only and are never fetched.

## Bounds and network policy

Named crawl arguments:

| Argument | Default | Range |
| --- | --- | --- |
| `max_documents` | 20 | 1–200 |
| `max_depth` | 3 | 0–10 |
| `max_entries` | 100000 | 1–200000 |
| `timeout_ms` | 30000 | 100–60000, whole traversal including waits and retries |

XML is UTF-8, at most 8 MiB per document, 250,000 nodes, depth 32, 65,536 characters
per text node, and 50,000 entries. Total decoded XML across a traversal is bounded
at 32 MiB. These application limits can be below the protocol's maximum size.
DTDs/custom entities are rejected. Gzip magic bytes are recognized even without
Content-Encoding, and both HTTP content decoding and file-gzip decoding are bounded.

Public requests require HTTPS, no URL credentials, and public DNS addresses. The
socket is pinned to a validated address while TLS retains hostname verification.
Every redirect and index reference must stay on the exact root origin. Cross-origin
indexes and redirects are reported as blocked; no cross-site ownership proof is
implemented. Paths within that origin may be traversed. Private/reserved destinations
are refused. HTTP is permitted only for explicit loopback fixture origins.

Each process permits four HTTP requests across origins, one at a time per origin,
with 1-second start spacing by default. Retries for 429/5xx are bounded to three per
hop, redirects to five, and Retry-After cooldowns outlive individual query deadlines.
No response cache or cross-replica coordination is provided. Environment controls:
`SITEMAP_ORIGIN_INTERVAL_MS` (100–60000, default 1000),
`SITEMAP_MAX_RESPONSE_BYTES` (1024–52428800, default 8388608; the XML limits still apply),
and `SITEMAP_LOCAL_ORIGINS` (comma-separated exact loopback origins for tests).

The worker does not discover or evaluate robots.txt, crawl pages, submit sitemaps,
or infer search-engine indexation. Supply an authorized sitemap root and set limits
appropriate to the site. Materialize observations before using them in several reports.

## Verification and provenance

```sh
make check          # static/unit, all three SQL transports, metadata examples
make test-stock     # isolated compiled executable and authored SQL audit
make example-audit  # regenerate the executed article
```

Official TypeScript starter v1.4.1, commit
`0df9d374915bde9ed9608b9cce1952443a203676`; its baseline passed before adaptation.
Locked SDK 0.52.1, RPC 0.30.1 and Arrow 21.1.1 retain protocol 3.4 compatibility.
Tests run locally on macOS arm64 with Bun 1.3.14, Haybarn 2.0.1rc3 and stock DuckDB
2.0.1. CI also checks Linux and Windows transports and compiled artifacts. The HTTP
transport was adapted from the RDAP worker under the same 0BSD license.

Format references: [Sitemap protocol](https://www.sitemaps.org/protocol.html) and
[Google's hreflang guidance](https://developers.google.com/search/docs/specialty/international/localized-versions).
Dependency notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Support

Report reproducible bugs and feature requests through [GitHub issues](https://github.com/Query-farm/vgi-sitemap/issues).
Include the release version, engine version and a small redacted input.
Support is best effort with no SLA; the documented resource and format limits apply.
