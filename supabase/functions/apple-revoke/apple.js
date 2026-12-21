// The parts of apple-revoke that need no network, kept in plain JavaScript so the tests can run them in Node too (tests/apple.test.mjs).

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text64 = (s) => b64url(new TextEncoder().encode(s));

// The short-lived "client secret" Apple asks for: a token signed with the clinic's Sign in with Apple key (ES256). Apple allows up to six months;
// this one lasts five minutes, because it is made fresh for each request. pem is the text of the .p8 file Apple gave, with or without its header lines.
export async function clientSecret({ team, client, keyId, pem, now = Math.floor(Date.now() / 1000) }) {
  const der = Uint8Array.from(atob(String(pem).replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = text64(JSON.stringify({ alg: 'ES256', kid: keyId }));
  const body = text64(JSON.stringify({ iss: team, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: client }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

// The Apple user id inside the id_token Apple returns from the code swap. It comes straight from Apple over HTTPS, so it is read, not re-verified.
export function appleSub(idToken) {
  try {
    const part = String(idToken).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4))).sub || null;
  } catch { return null; }
}

// The Apple user ids linked to a Supabase account (an account made with Apple has one).
export const appleIds = (user) => (user?.identities || []).filter((i) => i?.provider === 'apple').map((i) => i.identity_data?.sub || i.provider_id || i.id).filter(Boolean);
