// Packs every clip JSON in a folder with the Blood packer (pack.blood).
//
//   npm run clips:pack -- <clips folder> <output folder>
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const [source, target] = process.argv.slice(2);
if (!source || !target) throw new Error("usage: npm run clips:pack -- <clips folder> <output folder>");

const { instance } = await WebAssembly.instantiate(readFileSync(join(import.meta.dirname, "pack.wasm")));
const wasm = instance.exports as unknown as {
  memory: WebAssembly.Memory;
  __wasm_call_ctors(): void;
  blood_alloc(bytes: number, align: number): number;
  blood_free(at: number, bytes: number): void;
  pack_clip(json: number, jsonSize: number, out: number, outSize: number): number;
};
wasm.__wasm_call_ctors();

mkdirSync(target, { recursive: true });
const files = readdirSync(source).filter((name) => name.endsWith(".json"));
for (const file of files) {
  const json = readFileSync(join(source, file));
  const outSize = json.length * 2 + 4096;
  const at = wasm.blood_alloc(json.length, 16) >>> 0;
  const out = wasm.blood_alloc(outSize, 16) >>> 0;
  if (!at || !out) throw new Error(`${file}: out of memory`);
  new Uint8Array(wasm.memory.buffer).set(json, at);
  const size = wasm.pack_clip(at, json.length, out, outSize) >>> 0;
  if (!size) throw new Error(`${file}: not a clip`);
  const packed = new Uint8Array(wasm.memory.buffer, out, size);
  writeFileSync(join(target, file.replace(/\.json$/, ".clip")), gzipSync(packed, { level: 9 }));
  wasm.blood_free(at, json.length);
  wasm.blood_free(out, outSize);
}
console.log(`packed ${files.length} clips`);
