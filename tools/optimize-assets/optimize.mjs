// Regenerates public/art-opt and src/utils/artManifest.json from public/art.
// Originals are never modified. Run: cd tools/optimize-assets && npm install && npm start
//
//  - Artwork images → WebP at up to 1920 px (desktop) and 1024 px (mobile) on the long edge
//  - GLBs           → embedded textures re-encoded to WebP at the same dimensions.
//                     Geometry (including Draco data) is copied byte-for-byte.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SRC  = path.join(ROOT, "public/art");
const OUT  = path.join(ROOT, "public/art-opt");
const MANIFEST = path.join(ROOT, "src/utils/artManifest.json");
const SIZES = [1024, 1920];
const SKIP  = /^(textures|hdri|test3d)\//;

// Only process files the app refers to, so unused originals don't bloat the output.
const code = ["src/world/World.js"].map(f => fs.readFileSync(path.join(ROOT, f), "utf8"))
  .join("\n").replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
const isUsed = (rel) => code.normalize("NFC").includes(path.basename(rel).normalize("NFC"))
  && code.normalize("NFC").includes(path.dirname(rel).normalize("NFC"));

const write = (file, buf) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf); };
const mb = (n) => (n / 1e6).toFixed(2);

async function optimiseGLB(buf) {
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 20 + jsonLen + 8;
  const bin = buf.subarray(binStart, binStart + buf.readUInt32LE(20 + jsonLen));

  const sourceOf = (t) => json.textures[t.index].source;
  const normals = new Set((json.materials ?? []).flatMap(m =>
    [m.normalTexture, m.extensions?.KHR_materials_clearcoat?.clearcoatNormalTexture]
      .filter(Boolean).map(sourceOf)));

  const replaced = new Map(); // bufferView index → new bytes
  for (const [i, img] of (json.images ?? []).entries()) {
    if (img.bufferView == null || img.mimeType === "image/webp") continue;
    const bv = json.bufferViews[img.bufferView];
    const src = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    const webp = await sharp(src).webp(normals.has(i)
      ? { nearLossless: true, quality: 60, effort: 6 }
      : { quality: 88, smartSubsample: true, effort: 6 }).toBuffer();
    if (webp.length >= src.length) continue;
    replaced.set(img.bufferView, webp);
    img.mimeType = "image/webp";
    for (const t of json.textures) {
      if (t.source !== i) continue;
      delete t.source;
      t.extensions = { ...t.extensions, EXT_texture_webp: { source: i } };
    }
  }
  if (!replaced.size) return null;
  for (const k of ["extensionsUsed", "extensionsRequired"])
    json[k] = [...new Set([...(json[k] ?? []), "EXT_texture_webp"])];

  const parts = []; let offset = 0;
  json.bufferViews.forEach((bv, i) => {
    const data = replaced.get(i) ?? bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    const pad = (4 - (data.length % 4)) % 4;
    bv.byteOffset = offset; bv.byteLength = data.length;
    parts.push(data, Buffer.alloc(pad)); offset += data.length + pad;
  });
  json.buffers[0].byteLength = offset;
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20), binHead = Buffer.alloc(8);
  head.write("glTF", 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + js.length + offset, 8);
  head.writeUInt32LE(js.length, 12); head.write("JSON", 16);
  binHead.writeUInt32LE(offset, 0); binHead.write("BIN\0", 4);
  return Buffer.concat([head, js, binHead, ...parts]);
}

fs.rmSync(OUT, { recursive: true, force: true });
const manifest = { images: {}, models: [] };
const totals = { src: 0, 1024: 0, 1920: 0, glbSrc: 0, glb: 0 };
const files = fs.readdirSync(SRC, { recursive: true }).map(f => f.split(path.sep).join("/")).sort();

for (const rel of files) {
  if (SKIP.test(rel) || !isUsed(rel)) continue;
  const file = path.join(SRC, rel);
  if (/\.(jpe?g|png|webp|avif)$/i.test(rel)) {
    const src = fs.readFileSync(file);
    const { width, height } = await sharp(src).metadata();
    const long = Math.max(width, height);
    const kept = [];
    totals.src += src.length;
    for (const size of SIZES) {
      const buf = await sharp(src).rotate()
        .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 84, smartSubsample: true, effort: 6 }).toBuffer();
      // Without a dimension saving, only worth it when the file is smaller too
      const useful = long > size || buf.length < src.length;
      totals[size] += useful ? buf.length : src.length;
      if (!useful) continue;
      write(path.join(OUT, String(size), rel + ".webp"), buf);
      kept.push(size);
    }
    if (kept.length) manifest.images[rel.normalize("NFC")] = kept;
  } else if (/\.glb$/i.test(rel)) {
    const src = fs.readFileSync(file);
    const buf = await optimiseGLB(src);
    totals.glbSrc += src.length; totals.glb += buf?.length ?? src.length;
    if (!buf) continue;
    write(path.join(OUT, "models", rel), buf);
    manifest.models.push(rel.normalize("NFC"));
    console.log(`${mb(src.length)} → ${mb(buf.length)} MB  ${rel}`);
  }
}
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + "\n");
console.log(`images ${mb(totals.src)} MB → desktop ${mb(totals[1920])} / mobile ${mb(totals[1024])}`);
console.log(`models ${mb(totals.glbSrc)} MB → ${mb(totals.glb)}`);
