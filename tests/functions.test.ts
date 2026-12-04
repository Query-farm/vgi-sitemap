import { afterAll, expect, test } from "bun:test";
import { gzipSync } from "node:zlib";
import { addressesFor, HTTP_CONFIG, HttpClient, publicAddress } from "../src/http.ts";
import { crawl, NS, parseSitemap } from "../src/sitemap.ts";
import { decode, MAX_BYTES } from "../src/xml.ts";

const xml = `<urlset xmlns="${NS}" xmlns:x="http://www.w3.org/1999/xhtml"><url><loc>https://example.test/a?x=1&amp;y=2</loc><priority>0.8</priority><lastmod>2026-12-01</lastmod><x:link rel="alternate" hreflang="de" href="https://example.test/de/a"/></url><url><loc>https://example.test/a?x=1&amp;y=2</loc><priority>2</priority></url></urlset>`;
test("namespaces, escaped URLs, date precision, duplicates and hreflang survive parsing", () => {
  const r = parseSitemap(xml);
  expect(r.type).toBe("urlset");
  expect(r.rows).toHaveLength(2);
  expect(r.rows[0]?.loc).toBe("https://example.test/a?x=1&y=2");
  expect(r.rows[0]?.lastmod).toBe("2026-12-01");
  expect(r.rows[0]?.priority).toBe(0.8);
  expect(r.rows[0]?.alternate_languages).toEqual(["de"]);
  expect(r.rows[0]?.alternate_urls).toEqual(["https://example.test/de/a"]);
  expect(r.rows[1]?.warnings).toEqual(["invalid_priority"]);
});
test("invalid entries stay visible and foreign extensions cannot masquerade as core locs", () => {
  const r = parseSitemap(
    '<urlset xmlns:x="urn:fake"><url><x:loc>https://evil.test</x:loc></url><url><loc>/relative</loc></url></urlset>',
  );
  expect(r.rows.map((row) => row.error)).toEqual(["invalid_loc", "invalid_loc"]);
  expect(parseSitemap("<urlset/>").rows).toEqual([]);
  expect(() => parseSitemap("<urlset><url><loc>a</loc><loc>b</loc></url></urlset>")).toThrow("duplicate_element");
  expect(() => parseSitemap('<urlset xmlns="urn:fake"/>')).toThrow("not_sitemap");
});
test("DTD, malformed XML, large text, nesting and compressed expansion fail", async () => {
  expect(() => parseSitemap('<!DOCTYPE urlset [<!ENTITY x "bad">]><urlset/>')).toThrow("doctype_forbidden");
  expect(() => parseSitemap("<urlset><url></urlset>")).toThrow("invalid_xml");
  expect(() => parseSitemap("<a>".repeat(33))).toThrow("xml_complexity_limit");
  expect(() => parseSitemap(`<urlset>${"x".repeat(65537)}</urlset>`)).toThrow("xml_text_limit");
  await expect(decode(gzipSync(Buffer.alloc(MAX_BYTES + 1, 120)))).rejects.toThrow("expanded_size_limit");
  expect(await decode(gzipSync(Buffer.from(xml)))).toBe(xml);
});
const hits: string[] = [];
let base = "";
const site = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    hits.push(path);
    if (path === "/slow.xml") {
      await Bun.sleep(300);
      return new Response(xml);
    }
    if (path === "/redirect.xml")
      return new Response(null, { status: 302, headers: { location: "https://example.com/sitemap.xml" } });
    if (path === "/bad.xml") return new Response("<broken>");
    if (path === "/pages.xml.gz") return new Response(gzipSync(Buffer.from(xml)));
    if (path === "/nested.xml")
      return new Response(`<sitemapindex><sitemap><loc>${base}/root.xml</loc></sitemap></sitemapindex>`);
    if (path === "/root.xml")
      return new Response(
        `<sitemapindex>${["/pages.xml.gz", "/pages.xml.gz", "/nested.xml", "/bad.xml", "/missing.xml"].map((p) => `<sitemap><loc>${base + p}</loc></sitemap>`).join("")}<sitemap><loc>https://other.test/index.xml</loc></sitemap></sitemapindex>`,
      );
    return new Response("", { status: 404 });
  },
});
base = `http://127.0.0.1:${site.port}`;
afterAll(() => site.stop(true));
const config = { ...HTTP_CONFIG, localOrigins: new Set([base]), intervalMs: 1 };
const client = new HttpClient(config);
const opts = { max_documents: 20, max_depth: 3, max_entries: 100000, timeout_ms: 2000 };
test("nested traversal reports cycles, duplicates, remote references and partial failures", async () => {
  const rows = await crawl(`${base}/root.xml`, opts, client);
  expect(rows.filter((r) => r.kind === "url")).toHaveLength(2);
  expect(rows.filter((r) => r.kind === "document")).toHaveLength(3);
  for (const error of ["index_cycle", "duplicate_document", "cross_origin_blocked", "invalid_xml", "http_404"])
    expect(rows.some((r) => r.error === error)).toBe(true);
  expect(hits.filter((p) => p === "/pages.xml.gz")).toHaveLength(1);
  expect(hits.includes("/robots.txt")).toBe(false);
  expect(hits.some((p) => p === "/a")).toBe(false);
});
test("depth, document and entry bounds report incompleteness", async () => {
  for (const [overrides, error] of [
    [{ max_depth: 0 }, "depth_limit"],
    [{ max_documents: 1 }, "document_limit"],
    [{ max_entries: 1 }, "entry_limit"],
  ] as const) {
    const rows = await crawl(`${base}/root.xml`, { ...opts, ...overrides }, client);
    expect(rows.some((r) => r.error === error)).toBe(true);
  }
});
test("deadline aborts sockets and redirects cannot leave the root origin", async () => {
  expect(
    (await crawl(`${base}/slow.xml`, { ...opts, timeout_ms: 100 }, client)).some((r) => r.error === "timeout"),
  ).toBe(true);
  expect((await crawl(`${base}/redirect.xml`, opts, client)).some((r) => r.error === "cross_origin_blocked")).toBe(
    true,
  );
  expect((await crawl(`${base}/pages.xml.gz`, opts, client)).filter((r) => r.kind === "url")).toHaveLength(2);
});
test("public destination checks refuse private and mixed DNS answers", async () => {
  for (const ip of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "::ffff:127.0.0.1"])
    expect(publicAddress(ip)).toBe(false);
  await expect(
    addressesFor(new URL("https://example.test"), HTTP_CONFIG, AbortSignal.timeout(1000), async () => [
      { address: "8.8.8.8", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ]),
  ).rejects.toThrow("destination_not_public");
});
