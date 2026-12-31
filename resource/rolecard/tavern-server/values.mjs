// Session payloads are JSON records, arrays and primitives. The same comparison
// must protect immutable nodes on the native SQLite and WebAssembly drivers.
const encoder = new TextEncoder();
export const byteLength = text => encoder.encode(text).byteLength;

export function sameSnapshot(a,b) {
  if (Object.is(a,b)) return true;
  if (!a || !b || typeof a!=='object' || typeof b!=='object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length!==b.length) return false;
  } else {
    const prototype=Object.getPrototypeOf(a);
    if ((prototype!==Object.prototype && prototype!==null) || prototype!==Object.getPrototypeOf(b)) return false;
  }
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length &&
    keys.every(key=>Object.hasOwn(b,key) && sameSnapshot(a[key],b[key]));
}
