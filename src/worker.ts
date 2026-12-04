/**
 * The worker entry point.
 *
 *   bin/vgi-sitemap-worker                      # stdio: what DuckDB launches by default
 *   bin/vgi-sitemap-worker --http --port 8000   # HTTP: for Docker / hosted deploys
 *   bin/vgi-sitemap-worker --help
 *
 * Attach it from DuckDB:
 *
 *   ATTACH 'sitemap' (TYPE vgi, LOCATION '/abs/path/to/bin/vgi-sitemap-worker');
 */

import { CATALOG } from "./catalog.ts";
import { serve } from "./cli.ts";
import { CATALOG_DOC_LLM, SOURCE_URL, VERSION } from "./meta.ts";

if (import.meta.main) {
  serve(CATALOG, { version: VERSION, doc: CATALOG_DOC_LLM, repositoryUrl: SOURCE_URL });
}
