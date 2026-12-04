import { checkedUrl, HttpClient, HttpError } from "./http.ts";
import type { Row } from "./rows.ts";
import { children, DataError, decode, MAX_BYTES, parseXml, value } from "./xml.ts";
export const NS = "http://www.sitemaps.org/schemas/sitemap/0.9";
const XHTML = "http://www.w3.org/1999/xhtml";
const HTTP = new HttpClient();
export function absolute(raw: string | null): string | null {
  if (!raw || raw.length >= 2048 || /\s/.test(raw)) return null;
  try {
    const url = new URL(raw);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.hash ? url.href : null;
  } catch {
    return null;
  }
}
export function parseSitemap(xml: string): { type: string; rows: Row[] } {
  const root = parseXml(xml);
  if (![NS, ""].includes(root.uri) || !["urlset", "sitemapindex"].includes(root.name))
    throw new DataError("not_sitemap");
  const kind = root.name === "urlset" ? "url" : "sitemap";
  const entries = children(root, kind);
  if (entries.length > 50000) throw new DataError("document_entry_limit");
  const rows = entries.map((node, i) => {
    const loc = value(node, "loc");
    const priority = value(node, "priority");
    const changefreq = value(node, "changefreq");
    const warnings: string[] = root.uri ? [] : ["missing_namespace"];
    let weight: number | null = null;
    if (priority !== null) {
      weight = /^\d+(?:\.\d+)?$/.test(priority) ? Number(priority) : null;
      if (weight === null || weight < 0 || weight > 1) {
        weight = null;
        warnings.push("invalid_priority");
      }
    }
    if (
      changefreq !== null &&
      !["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"].includes(changefreq)
    )
      warnings.push("invalid_changefreq");
    const links = node.children.filter(
      (n) => n.uri === XHTML && n.name === "link" && (n.attrs.rel ?? "").split(/\s+/).includes("alternate"),
    );
    const languages: string[] = [],
      urls: string[] = [];
    for (const link of links) {
      const language = link.attrs.hreflang;
      const href = link.attrs.href;
      if (!language || !absolute(href ?? null)) warnings.push("invalid_alternate");
      else {
        languages.push(language);
        urls.push(href ?? "");
      }
    }
    return {
      kind,
      entry_index: i,
      loc,
      lastmod: value(node, "lastmod"),
      changefreq,
      priority: weight,
      alternate_languages: languages,
      alternate_urls: urls,
      warnings,
      error: absolute(loc) ? null : "invalid_loc",
    };
  });
  return { type: root.name, rows };
}
export async function crawl(input: string, options: Record<string, number>, http = HTTP): Promise<Row[]> {
  const maxDocuments = options.max_documents ?? 20,
    maxDepth = options.max_depth ?? 3;
  const maxEntries = options.max_entries ?? 100000,
    timeout = options.timeout_ms ?? 30000;
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), timeout);
  const result: Row[] = [];
  const queue: { url: string; depth: number; ancestors: string[] }[] = [];
  const scheduled = new Set<string>();
  let documents = 0,
    entries = 0,
    bytes = 0;
  const failure = (source: string, depth: number, error: string): Row => ({ source, depth, kind: "error", error });
  try {
    const root = checkedUrl(input, http.config);
    queue.push({ url: root.href, depth: 0, ancestors: [] });
    scheduled.add(root.href);
    while (queue.length) {
      const item = queue.shift();
      if (!item) break;
      if (controller.signal.aborted) {
        result.push(failure(item.url, item.depth, "timeout"));
        break;
      }
      if (documents++ >= maxDocuments) {
        result.push(failure(item.url, item.depth, "document_limit"));
        break;
      }
      try {
        const response = await http.get(item.url, controller.signal, {}, root.origin);
        if (response.status !== 200) throw new HttpError(`http_${response.status}`, response.status);
        const xml = await decode(response.body);
        bytes += Buffer.byteLength(xml);
        if (bytes > 4 * MAX_BYTES) throw new DataError("crawl_size_limit");
        const document = parseSitemap(xml);
        result.push({
          source: response.url,
          depth: item.depth,
          kind: "document",
          document_type: document.type,
          http_status: 200,
          entry_count: document.rows.length,
        });
        if (entries + document.rows.length > maxEntries) {
          result.push(failure(item.url, item.depth, "entry_limit"));
          break;
        }
        entries += document.rows.length;
        for (const row of document.rows) {
          result.push({ ...row, source: response.url, depth: item.depth });
          if (row.kind !== "sitemap" || row.error) continue;
          const url = absolute(row.loc as string);
          if (!url) continue;
          const ancestors = [...item.ancestors, item.url, response.url];
          let error: string | null = null;
          if (new URL(url).origin !== root.origin) error = "cross_origin_blocked";
          else if (ancestors.includes(url)) error = "index_cycle";
          else if (scheduled.has(url)) error = "duplicate_document";
          else if (item.depth >= maxDepth) error = "depth_limit";
          else if (scheduled.size >= maxDocuments) error = "document_limit";
          if (error) result.push(failure(url, item.depth + 1, error));
          else {
            scheduled.add(url);
            queue.push({ url, depth: item.depth + 1, ancestors });
          }
        }
      } catch (error) {
        result.push({
          ...failure(
            item.url,
            item.depth,
            controller.signal.aborted
              ? "timeout"
              : error instanceof DataError || error instanceof HttpError
                ? error.message
                : "request_failed",
          ),
          http_status: error instanceof HttpError ? error.status : null,
        });
        if (error instanceof DataError && error.message === "crawl_size_limit") break;
      }
    }
  } catch (error) {
    result.push(failure(input, 0, error instanceof HttpError ? error.message : "invalid_url"));
  } finally {
    clearTimeout(timer);
  }
  return result;
}
