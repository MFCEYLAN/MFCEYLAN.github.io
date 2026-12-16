import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { cleanDoi } from "./publication-utils.mjs";

const types = new Map([
  ["Journal article", "journal"], ["Conference paper", "conference"],
  ["Book chapter", "book-chapter"], ["Book", "book"], ["Preprint", "preprint"],
  ["Other", "other"], ["Presentation", "presentation"], ["Thesis", "thesis"],
  ["Report", "report"], ["Dataset", "dataset"],
]);

export function prepare(data, minWeb = 1) {
  if (data?.schema !== 1 || !Array.isArray(data.publications)) throw Error("Invalid Sheets schema");
  if (!Number.isSafeInteger(minWeb) || minWeb < 1) throw Error("Invalid PUBLICATIONS_MIN_WEB");
  const seen = new Set(), web = [], cv = [];
  for (const [i, row] of data.publications.entries()) {
    const fail = field => { throw Error("Check exported record " + (i + 1) + ": " + field); };
    if (!row || !["Website + CV", "Featured + CV", "CV only"].includes(row.visibility)) fail("Visibility");
    const field = name => {
      const value = row[name] ?? "";
      if (typeof value !== "string" || /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(value)) fail(name);
      return value.trim();
    };
    const title = field("title"), titleTr = field("titleTr"), venue = field("venue");
    const year = row.year, type = types.get(row.type);
    if (!type || !title || !Number.isInteger(year) || year < 1000 || year > 9999) fail("type/title/year");
    if (!Array.isArray(row.authors) || !row.authors.length ||
        row.authors.some(a => typeof a !== "string" || !a.trim())) fail("authors");
    const authors = row.authors.map(a => a.trim());
    const doi = cleanDoi(field("doi"));
    if (doi && !/^10\.\d{4,9}\/\S+$/.test(doi)) fail("DOI");
    const url = field("url");
    if (url) {
      if (!URL.canParse(url)) fail("URL");
      const parsed = new URL(url);
      if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password) fail("URL");
    }
    const keys = [title, titleTr].filter(Boolean).map(s =>
      year + ":" + s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
    if (doi) keys.push("doi:" + doi);
    if (keys.some(key => seen.has(key))) fail("duplicate DOI or title/year");
    keys.forEach(key => seen.add(key));
    const item = {title, titleTr, venue, authors, year, doi, url, type, selected:row.visibility === "Featured + CV"};
    cv.push(item);
    if (row.visibility !== "CV only") web.push(item);
  }
  if (web.length < minWeb) throw Error("Too few website publications; deployment stopped");
  return { web, cv };
}

async function main() {
  const url = process.env.PUBLICATIONS_EXPORT_URL || "";
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
    throw Error("Set PUBLICATIONS_EXPORT_URL to the Apps Script /exec URL");
  }
  let data;
  try {
    const response = await fetch(url, {signal: AbortSignal.timeout(30000)});
    if (!response.ok) throw Error();
    data = await response.json();
  } catch {
    throw Error("Cannot read Apps Script JSON. Check export and deployment access.");
  }
  const {web, cv} = prepare(data, Number(process.env.PUBLICATIONS_MIN_WEB || 1));
  // Only run in a disposable checkout. Never commit the build inputs.
  const file = join(process.env.RUNNER_TEMP, "approved-publications.json");
  await writeFile(file, JSON.stringify(cv), {mode:0o600});
  await writeFile(process.env.GITHUB_ENV, "CV_PUBLICATIONS=" + file + "\n", {flag:"a"});
  await writeFile("content/publications.json", JSON.stringify(web));
  await writeFile("content/publications.auto.json", "[]");
  console.log("Web: %d | Featured: %d | CV: %d", web.length, web.filter(p => p.selected).length, cv.length);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
