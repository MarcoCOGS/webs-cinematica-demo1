import assert from "node:assert/strict";
import { readFile, readdir, writeFile, access } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import path from "node:path";

const folder = path.resolve(process.argv[2] || "dist");
const base = process.argv[3] || "/";
const test = process.argv.includes("--test");
assert(base.startsWith("/") && base.endsWith("/"));
const html = await readFile(path.join(folder, "index.html"), "utf8");
const assets = await readdir(path.join(folder, "assets"));
const app = path.basename(
  html.match(/<script\b[^>]*type="module"[^>]*src="([^"]+)"/)?.[1] || "",
);
const css = path.basename(
  html.match(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/)?.[1] || "",
);
assert(app && css, "Missing application or stylesheet");

async function checkURL(url) {
  if (url.startsWith("#") || /^https?:/.test(url)) return;
  assert(url.startsWith(base), `Unexpected base: ${url}`);
  const relative = url.slice(base.length);
  const local = relative.startsWith("assets/") || !test ? folder : "public";
  await access(path.join(local, relative));
}
for (const [, url] of html.matchAll(/(?:href|src|data-src)="([^"]+)"/g))
  await checkURL(url);
const stylesheet = await readFile(path.join(folder, "assets", css), "utf8");
for (const [, url] of stylesheet.matchAll(/url\(["']?([^\)"']+)/g))
  await checkURL(url);

const script = await readFile(path.join(folder, "assets", app), "utf8");
const worker = assets.find(
  (name) => /^decode\.worker-.*\.js$/.test(name) && script.includes(name),
);
assert(worker, "Worker is absent from the compiled application");
assert.equal(script.includes("__BLACKLINE__"), test, "Unexpected diagnostics");
assert(!script.includes("https://ascentastudio.com/blackline/media/"));
assert(script.includes("media/blackline/"));
assert(
  script.includes(worker),
  "Worker is absent from the compiled application",
);
assert(!html.includes("%BASE_URL%"));

const sizes = {};
for (const [label, file] of [
  ["application", app],
  ["stylesheet", css],
  ["worker", worker],
]) {
  const data = await readFile(path.join(folder, "assets", file));
  sizes[label] = {
    bytes: data.length,
    gzipBytes: gzipSync(data, { level: 6 }).length,
  };
}
assert(
  sizes.application.gzipBytes + sizes.worker.gzipBytes <= 100 * 1024,
  "Application and Worker exceed the proposed 100 KiB compressed JS budget",
);

let mediaFiles = 0;
if (!test) {
  const manifest = JSON.parse(
    await readFile("docs/referencia/blackline/media-manifest.json", "utf8"),
  );
  for (const item of manifest) {
    const data = await readFile(
      path.join(folder, "media/blackline/2f62de9ec9", item.name),
    );
    assert.equal(createHash("sha256").update(data).digest("hex"), item.sha256);
    mediaFiles++;
  }
}
const report = {
  base,
  mode: test ? "test" : "production",
  gzipLevel: 6,
  sizes,
  resourcePaths: "pass",
  diagnostics: test,
  mediaFiles,
  httpServing: "not tested",
};
const reportName = test
  ? "subpath-build-check-report.json"
  : "build-check-report.json";
await writeFile(
  `docs/referencia/blackline/${reportName}`,
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
