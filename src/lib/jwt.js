/* Dependency-free JWT + HMAC-SHA256, byte-for-byte identical in Node and the
   browser, so the JWT labs use REAL signatures instead of a toy stand-in.
   The whole point of the module is that these primitives are the real thing:
   a weak secret really is crackable, and a forged "alg":"none" token really
   does decode. Teaching code — clarity over speed. */

/* ---------- base64 / base64url over byte arrays (numbers 0..255) ---------- */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

export function bytesToB64(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63]
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '='
    out += i + 2 < bytes.length ? B64[n & 63] : '='
  }
  return out
}

export function bytesToB64url(bytes) {
  return bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/* Decode base64 OR base64url, with or without padding, ignoring stray bytes.
   This tolerance is deliberate: it lets a learner hand-roll a token with the
   plain `base64` shell builtin and still have the server accept it. */
export function b64urlToBytes(s) {
  const str = String(s).replace(/-/g, '+').replace(/_/g, '/')
  const bytes = []
  let buffer = 0
  let bits = 0
  for (const ch of str) {
    const v = B64.indexOf(ch)
    if (v < 0) continue // skip '=', whitespace, anything not base64
    buffer = (buffer << 6) | v
    bits += 6
    if (bits >= 8) { bits -= 8; bytes.push((buffer >> bits) & 0xff) }
  }
  return bytes
}

const te = new TextEncoder()
const td = new TextDecoder()
export const strToBytes = (s) => [...te.encode(s)]
export const bytesToStr = (bytes) => td.decode(new Uint8Array(bytes))

/* ---------- SHA-256 (FIPS 180-4), operating on a byte array ---------- */

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0

export function sha256(bytes) {
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const msg = bytes.slice()
  const bitLen = msg.length * 8
  msg.push(0x80)
  while (msg.length % 64 !== 56) msg.push(0)
  // 64-bit big-endian length; our inputs are tiny so the high word is 0
  msg.push(0, 0, 0, 0, (bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff)

  const w = new Array(64)
  for (let off = 0; off < msg.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = ((msg[off + i * 4] << 24) | (msg[off + i * 4 + 1] << 16) | (msg[off + i * 4 + 2] << 8) | msg[off + i * 4 + 3]) >>> 0
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (S0 + maj) >>> 0
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0
  }
  const out = []
  for (const x of h) out.push((x >>> 24) & 0xff, (x >>> 16) & 0xff, (x >>> 8) & 0xff, x & 0xff)
  return out
}

/* ---------- HMAC-SHA256 ---------- */

export function hmacSha256(keyBytes, msgBytes) {
  const BLOCK = 64
  let key = keyBytes.slice()
  if (key.length > BLOCK) key = sha256(key)
  while (key.length < BLOCK) key.push(0)
  const ipad = key.map((b) => b ^ 0x36)
  const opad = key.map((b) => b ^ 0x5c)
  return sha256(opad.concat(sha256(ipad.concat(msgBytes))))
}

/* ---------- JWT ---------- */

export function jwtSign(payload, secret, alg = 'HS256') {
  const header = { alg, typ: 'JWT' }
  const signingInput = bytesToB64url(strToBytes(JSON.stringify(header))) + '.' + bytesToB64url(strToBytes(JSON.stringify(payload)))
  if (alg === 'none') return signingInput + '.'
  return signingInput + '.' + bytesToB64url(hmacSha256(strToBytes(secret), strToBytes(signingInput)))
}

/* Decode without verifying — like jwt.io, this just reads the parts. */
export function jwtDecode(token) {
  const parts = String(token).split('.')
  const header = JSON.parse(bytesToStr(b64urlToBytes(parts[0] || '')))
  const payload = JSON.parse(bytesToStr(b64urlToBytes(parts[1] || '')))
  return { header, payload, signingInput: `${parts[0] || ''}.${parts[1] || ''}`, signature: parts[2] || '' }
}

/* A correct HS256 verifier: recompute the signature and compare.
   (The JWT labs' bugs are a missing alg check and a weak secret — never this.) */
export function jwtVerifyHS256(token, secret) {
  const { signingInput, signature } = jwtDecode(token)
  const expect = bytesToB64url(hmacSha256(strToBytes(secret), strToBytes(signingInput)))
  if (expect.length !== signature.length) return false
  let diff = 0
  for (let i = 0; i < expect.length; i++) diff |= expect.charCodeAt(i) ^ signature.charCodeAt(i)
  return diff === 0
}
