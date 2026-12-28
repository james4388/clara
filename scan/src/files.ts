/**
 * The sheet reader's files, as homr's author published them. They are fetched once, from there, after the player
 * agrees, and checked against these fingerprints. Weights: CC BY-SA 4.0, see scan/README.md.
 */
const FROM = 'https://github.com/liebharc/homr/releases/download/onnx_checkpoints/';
export const FILES = [
  { name: 'seg', url: FROM + 'segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f_fp16.zip', bytes: 26470369, sha256: '8d05a37fe76829673bc9def0a7caf168e5860aa4d1a8f7ac1b6123aa69fe3d82' },
  { name: 'enc', url: FROM + 'encoder_pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497_fp16.zip', bytes: 24019192, sha256: '3a88c5f7a0d1b5105a164d26b16b0a0bc88c13ddbd6903b4a0f7f4dc8aa8b9db' },
  { name: 'dec', url: FROM + 'decoder_pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497.zip', bytes: 38458614, sha256: '92de68e9e5c83164e23c65b8e07f6ace3cc8df86eac26635bceeed7e6a33c978' },
] as const;
export const TOTAL = FILES.reduce((s, f) => s + f.bytes, 0);
export const MEGABYTES = Math.round(TOTAL / 1e6);

/** Takes the one file out of its .zip. */
export async function unpack(zip: Uint8Array): Promise<Uint8Array> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength); let e = zip.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('A reader file is damaged.');
  const dir = v.getUint32(e + 16, true), size = v.getUint32(dir + 20, true), at = v.getUint32(dir + 42, true), from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), d = zip.subarray(from, from + size);
  if (v.getUint16(dir + 10, true) === 0) return d;
  return new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
