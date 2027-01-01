// แตกไฟล์ .glb ที่บีบด้วย EXT_meshopt_compression ให้ Python อ่านได้: node unpack.mjs <โฟลเดอร์เข้า> <โฟลเดอร์ออก>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptDecoder } from '../../node_modules/three/examples/jsm/libs/meshopt_decoder.module.js';

const [src, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
await MeshoptDecoder.ready;
for (const f of readdirSync(src).filter((n) => n.endsWith('.glb'))) {
  const d = readFileSync(join(src, f));
  const n = d.readUInt32LE(12);
  const j = JSON.parse(d.subarray(20, 20 + n).toString());
  const bin = d.subarray(20 + n + 8);
  const parts = [];
  let at = 0;
  for (const v of j.bufferViews ?? []) {
    const e = v.extensions?.EXT_meshopt_compression;
    let b;
    if (e) {
      b = new Uint8Array(e.count * e.byteStride);
      MeshoptDecoder.decodeGltfBuffer(b, e.count, e.byteStride, bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength), e.mode, e.filter);
      if (e.mode === 'ATTRIBUTES') v.byteStride = e.byteStride;
      delete v.extensions;
    } else b = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    v.buffer = 0;
    v.byteOffset = at;
    v.byteLength = b.length;
    const pad = (4 - (b.length % 4)) % 4;
    parts.push(Buffer.from(b), Buffer.alloc(pad));
    at += b.length + pad;
  }
  j.buffers = [{ byteLength: at }];
  j.extensionsUsed = (j.extensionsUsed ?? []).filter((x) => x !== 'EXT_meshopt_compression');
  delete j.extensionsRequired;
  let s = Buffer.from(JSON.stringify(j));
  s = Buffer.concat([s, Buffer.alloc((4 - (s.length % 4)) % 4, 32)]);
  const h = Buffer.alloc(20);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + s.length + at, 8); h.writeUInt32LE(s.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
  const h2 = Buffer.alloc(8);
  h2.writeUInt32LE(at, 0); h2.writeUInt32LE(0x004e4942, 4);
  writeFileSync(join(out, f), Buffer.concat([h, s, h2, ...parts]));
}
