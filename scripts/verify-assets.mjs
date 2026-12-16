import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { PreviewParser } from "../src/cinematic/protocol.ts";

const base = new URL("../public/media/blackline/2f62de9ec9/", import.meta.url);
const manifest = JSON.parse(
  await readFile(
    new URL(
      "../docs/referencia/blackline/media-manifest.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const index = JSON.parse(
  await readFile(
    new URL("../src/cinematic/sequence-index.json", import.meta.url),
    "utf8",
  ),
);
let bytes = 0,
  highFrames = 0,
  previews = 0;
const errors = [];
const webp = (data, context) => {
  if (
    data.toString("ascii", 0, 4) !== "RIFF" ||
    data.toString("ascii", 8, 12) !== "WEBP" ||
    data.readUInt32LE(4) + 8 !== data.length
  )
    throw Error(`Invalid WebP: ${context}`);
};
for (const item of manifest) {
  try {
    const data = await readFile(new URL(item.name, base));
    if (
      data.length !== item.bytes ||
      createHash("sha256").update(data).digest("hex") !== item.sha256
    )
      throw Error("Size/hash mismatch");
    bytes += data.length;
    if (item.name.endsWith(".webp")) webp(data, item.name);
  } catch (error) {
    errors.push(`${item.name}: ${error.message}`);
  }
}
for (const [name, pack] of Object.entries(index.pk)) {
  for (let part = 0; part < pack.f.length; part++) {
    try {
      const data = await readFile(new URL(pack.f[part], base));
      let offset = 0;
      for (
        let frame = pack.s[part];
        frame < (pack.s[part + 1] ?? pack.l.length);
        frame++
      ) {
        webp(data.subarray(offset, offset + pack.l[frame]), `${name}/${frame}`);
        offset += pack.l[frame];
        highFrames++;
      }
      if (offset !== data.length) throw Error("Trailing pack bytes");
    } catch (error) {
      errors.push(`${name}: ${error.message}`);
    }
  }
}
for (const item of manifest.filter((item) => /\/lp?_/.test(item.name))) {
  try {
    const name = item.name.match(/l(?:p)?_(\w+)\.bin$/)[1];
    const parser = new PreviewParser(index.n[name]);
    const data = await readFile(new URL(item.name, base));
    const frames = parser.push(new Uint8Array(data));
    parser.finish();
    for (const frame of frames)
      webp(
        Buffer.from(await frame.blob.arrayBuffer()),
        `${item.name}/${frame.frame}`,
      );
    previews += frames.length;
  } catch (error) {
    errors.push(`${item.name}: ${error.message}`);
  }
}
console.log(
  JSON.stringify(
    {
      files: manifest.length,
      bytes,
      highFrames,
      previewFrames: previews,
      errors,
    },
    null,
    2,
  ),
);
if (errors.length) process.exitCode = 1;
