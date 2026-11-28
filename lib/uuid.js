// Secure-context-safe UUID v4 helper.
// crypto.randomUUID() only exists in secure contexts — it throws on
// iPhone over plain HTTP via LAN IP. crypto.getRandomValues() exists
// in insecure contexts, so the fallback builds a v4 UUID from it.
export function uuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    // v4 version + variant bits
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  // Last-resort fallback (no Web Crypto at all) — non-cryptographic v4 shape
  const rand = Math.random().toString(16);
  const s = (rand + Math.random() + Math.random() + Math.random()).replace('0.', '') + '0000000000000000';
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
}
