/**
 * Deterministic SHA-256 fingerprinting for questionnaires (works in browser & Node 22).
 */

/**
 * Canonicalize a JSON-compatible value with sorted object keys for deterministic hashing.
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  const pairs = keys
    .filter((k) => /** @type {Record<string, unknown>} */ (value)[k] !== undefined)
    .map(
      (k) =>
        `${JSON.stringify(k)}:${canonicalJson(/** @type {Record<string, unknown>} */ (value)[k])}`
    );
  return `{${pairs.join(',')}}`;
}

/**
 * Compute a deterministic `sha256:<hex>` fingerprint of an object or string.
 * @param {unknown} input
 * @returns {Promise<string>}
 */
export async function computeFingerprint(input) {
  const text = typeof input === 'string' ? input : canonicalJson(input);
  const bytes = new TextEncoder().encode(text);
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    return `sha256:${hex.slice(0, 16)}`;
  }
  // Synchronous fallback for non-secure contexts where crypto.subtle is unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i] ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fnv:${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}
