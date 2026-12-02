// Frame format of the `arc-preview` channel: u8 type | u32 id (BE) | payload.
export const T = {
  REQ: 1, REQ_BODY: 2, REQ_END: 3, RES_HEAD: 4, RES_BODY: 5, RES_END: 6, ERR: 7, CANCEL: 8, ACK: 9,
  WS_OPEN: 10, WS_OPENED: 11, WS_TEXT: 12, WS_BIN: 13, WS_CLOSE: 14,
};
export const CHUNK = 32768;
export const WINDOW = 512 * 1024; // unacknowledged response bytes allowed per request
const te = new TextEncoder();
const td = new TextDecoder();
export function enc(type, id, payload) {
  const p = payload === undefined ? new Uint8Array(0) : payload;
  const out = new Uint8Array(5 + p.length);
  out[0] = type;
  new DataView(out.buffer).setUint32(1, id);
  out.set(p, 5);
  return out;
}
export const encJson = (type, id, obj) => enc(type, id, te.encode(JSON.stringify(obj)));
export const encText = (type, id, s) => enc(type, id, te.encode(s));
export function dec(buf) {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return { type: u[0], id: new DataView(u.buffer, u.byteOffset, u.byteLength).getUint32(1), payload: u.subarray(5) };
}
export const parseJson = (p) => JSON.parse(td.decode(p));
export const text = (p) => td.decode(p);
