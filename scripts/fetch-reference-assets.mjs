import { readFile, mkdir, rename, unlink } from "node:fs/promises";
import { createWriteStream, createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const project = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(
  await readFile(
    new URL(
      "../docs/referencia/blackline/media-manifest.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const root = path.join(project, "public/media/blackline/2f62de9ec9");
const hash = async (file) => {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest("hex");
};
let reused = 0,
  downloaded = 0,
  cursor = 0;
const errors = [];
async function acquire(item) {
  if (
    item.name.startsWith("/") ||
    item.name.split("/").includes("..") ||
    !item.url.startsWith("https://ascentastudio.com/blackline/media/")
  )
    throw Error("Unexpected asset location");
  const destination = path.join(root, item.name);
  try {
    if ((await hash(destination)) === item.sha256) {
      reused++;
      return;
    }
  } catch {}
  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.partial`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(item.url, {
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      await pipeline(response.body, createWriteStream(temporary));
      if ((await hash(temporary)) !== item.sha256)
        throw Error("The remote resource differs from the frozen reference");
      await rename(temporary, destination);
      downloaded++;
      return;
    } catch (error) {
      await unlink(temporary).catch(() => {});
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (cursor < manifest.length) {
      const item = manifest[cursor++];
      try {
        await acquire(item);
      } catch (error) {
        errors.push(`${item.name}: ${error.message}`);
      }
    }
  }),
);
console.log(
  JSON.stringify(
    { total: manifest.length, reused, downloaded, errors },
    null,
    2,
  ),
);
if (errors.length) process.exitCode = 1;
