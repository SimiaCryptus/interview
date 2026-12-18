/**
 * URL-hash payload codec using native CompressionStream('deflate-raw') + Base64URL.
 * Works identically in modern browsers and Node.js >= 22.
 */

export const MAX_RECOMMENDED_URL_CHARS = 8000;
export const MAX_DECOMPRESSED_BYTES = 2 * 1024 * 1024; // 2 MB safety cap

/**
 * Encode a Uint8Array to Base64URL without padding.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function bytesToBase64Url(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Decode a Base64URL string to Uint8Array.
 * @param {string} base64Url
 * @returns {Uint8Array}
 */
export function base64UrlToBytes(base64Url) {
  let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Compress a UTF-8 string or JSON-serializable object into a Base64URL payload.
 * @param {unknown} payload
 * @returns {Promise<string>}
 */
export async function encodePayload(payload) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const inputBytes = new TextEncoder().encode(text);
  if (inputBytes.byteLength > MAX_DECOMPRESSED_BYTES) {
    throw new Error(`Payload exceeds maximum size (${MAX_DECOMPRESSED_BYTES} bytes).`);
  }
  const stream = new Blob([inputBytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  return bytesToBase64Url(compressed);
}

/**
 * Decompress a Base64URL payload back into a UTF-8 string.
 * @param {string} encoded
 * @returns {Promise<string>}
 */
export async function decodePayloadString(encoded) {
  if (!encoded || typeof encoded !== 'string') {
    throw new Error('Encoded payload must be a non-empty string.');
  }
  const compressed = base64UrlToBytes(encoded.trim());
  const stream = new Blob([/** @type {BlobPart} */ (compressed)])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_DECOMPRESSED_BYTES) {
      await reader.cancel();
      throw new Error('Decompressed payload exceeds safety limit (2 MB).');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(out);
}

/**
 * Decode a Base64URL payload and parse as JSON.
 * @param {string} encoded
 * @returns {Promise<unknown>}
 */
export async function decodePayloadJson(encoded) {
  const text = await decodePayloadString(encoded);
  return JSON.parse(text);
}

/**
 * Parse a URL hash (`#q=...` or `#r=...`) into `{ kind, payload }`.
 * @param {string} hash
 * @returns {{ kind: 'q'|'r', payload: string } | null}
 */
export function parseHashFragment(hash) {
  const clean = (hash || '').replace(/^#/, '');
  if (!clean) return null;
  const params = new URLSearchParams(clean);
  if (params.has('q')) return { kind: 'q', payload: params.get('q') || '' };
  if (params.has('r')) return { kind: 'r', payload: params.get('r') || '' };
  return null;
}

/**
 * Build a shareable URL for a questionnaire or response payload.
 * @param {string} baseUrl
 * @param {'q'|'r'} kind
 * @param {unknown} payload
 * @returns {Promise<{ url: string, length: number, exceedsRecommended: boolean }>}
 */
export async function buildShareUrl(baseUrl, kind, payload) {
  const encoded = await encodePayload(payload);
  const cleanBase = baseUrl.split('#')[0];
  const url = `${cleanBase}#${kind}=${encoded}`;
  return {
    url,
    length: url.length,
    exceedsRecommended: url.length > MAX_RECOMMENDED_URL_CHARS,
  };
}
