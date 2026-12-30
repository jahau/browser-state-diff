/**
 * Packs dist/ as release/browser-state-diff-<version>.zip with manifest.json at the root.
 * The same files give the same bytes: sorted names, a fixed date and no owner information.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { crc32, deflateRawSync } from "node:zlib";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root));
const { version } = JSON.parse(read("package.json").toString()) as { version: string };
if ((JSON.parse(read("dist/manifest.json").toString()) as { version: string }).version !== version) {
  throw new Error("dist/ is from another version. Run npm run build.");
}

const files = readdirSync(new URL("dist/", root), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => {
    const path = `${entry.parentPath}/${entry.name}`.replaceAll("\\", "/");
    const name = path.slice(path.lastIndexOf("/dist/") + "/dist/".length).replace(/^\/+/, "");
    return { name, data: readFileSync(path) };
  });
for (const name of ["LICENSE", "THIRD-PARTY-NOTICES.txt"]) files.push({ name, data: read(name) });
files.sort((a, b) => (a.name < b.name ? -1 : 1));

const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
const parts: Buffer[] = [];
const directory: Buffer[] = [];
let offset = 0;
for (const { name, data } of files) {
  const path = Buffer.from(name);
  const packed = deflateRawSync(data, { level: 9 });
  // The fields that the local header and the central directory share.
  const fields = Buffer.alloc(26);
  fields.writeUInt16LE(20, 0); // needs version 2.0
  fields.writeUInt16LE(0x0800, 2); // names are UTF-8
  fields.writeUInt16LE(8, 4); // deflate
  fields.writeUInt16LE(0, 6);
  fields.writeUInt16LE(DATE, 8);
  fields.writeUInt32LE(crc32(data), 10);
  fields.writeUInt32LE(packed.length, 14);
  fields.writeUInt32LE(data.length, 18);
  fields.writeUInt16LE(path.length, 22);
  parts.push(Buffer.from("PK\x03\x04", "latin1"), fields, path, packed);
  const end = Buffer.alloc(14);
  end.writeUInt32LE(offset, 10);
  directory.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), fields, end, path);
  offset += 4 + fields.length + path.length + packed.length;
}
const central = Buffer.concat(directory);
const end = Buffer.alloc(22);
end.write("PK\x05\x06", "latin1");
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(central.length, 12);
end.writeUInt32LE(offset, 16);
const zip = Buffer.concat([...parts, central, end]);

const name = `browser-state-diff-${version}.zip`;
rmSync(new URL("release/", root), { recursive: true, force: true });
mkdirSync(new URL("release/", root));
writeFileSync(new URL(`release/${name}`, root), zip);
const hash = createHash("sha256").update(zip).digest("hex");
writeFileSync(new URL("release/SHA256SUMS", root), `${hash}  ${name}\n`);
console.log(`release/${name}: ${files.length} files, ${zip.length} bytes, SHA-256 ${hash}`);
