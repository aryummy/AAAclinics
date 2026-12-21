// The no-network parts of the apple-revoke function (supabase/functions/apple-revoke/apple.js). node tests/apple.test.mjs
// A throwaway key made here stands in for the clinic's real Sign in with Apple key, which never leaves Supabase's secrets.
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { clientSecret, appleSub, appleIds } from '../supabase/functions/apple-revoke/apple.js';
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log(`ok ${n} ${name}`); };
const { subtle } = webcrypto;
const unb64 = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const der = Buffer.from(await subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
const pem = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;

await t('the client secret is an ES256 token Apple can check, with the team, app and a short life', async () => {
  const jwt = await clientSecret({ team: '8QJ23WPDAU', client: 'com.aaaclinics.lvl', keyId: 'ABC123DEFG', pem, now: 1_800_000_000 });
  const [h, b, sig] = jwt.split('.');
  assert.deepEqual(JSON.parse(unb64(h)), { alg: 'ES256', kid: 'ABC123DEFG' });
  assert.deepEqual(JSON.parse(unb64(b)), { iss: '8QJ23WPDAU', iat: 1_800_000_000, exp: 1_800_000_300, aud: 'https://appleid.apple.com', sub: 'com.aaaclinics.lvl' });
  assert.equal(unb64(sig).length, 64, 'a raw r and s, as JWT wants, not DER');
  assert.ok(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, unb64(sig), new TextEncoder().encode(`${h}.${b}`)), 'the signature checks out');
  assert.ok(!/[+/=]/.test(jwt), 'URL-safe, no padding');
});

await t('the key works pasted bare, or with its line breaks written as \\n (as some secret boxes keep them)', async () => {
  for (const p of [der, pem.replace(/\n/g, '\\n')]) assert.equal((await clientSecret({ team: 'T', client: 'c', keyId: 'K', pem: p })).split('.').length, 3);
  await assert.rejects(clientSecret({ team: 'T', client: 'c', keyId: 'K', pem: 'not a key' }));
});

await t('the Apple user id is read from the id_token, and junk gives null', () => {
  const tok = (o) => `x.${Buffer.from(JSON.stringify(o)).toString('base64url')}.y`;
  assert.equal(appleSub(tok({ sub: '001234.abcd.5678', aud: 'com.aaaclinics.lvl' })), '001234.abcd.5678');
  for (const bad of [undefined, null, '', 'a.b', 'x.%%%.y', tok({})]) assert.equal(appleSub(bad), null);
});

await t('only Apple identities count as the account\'s Apple ids', () => {
  assert.deepEqual(appleIds({ identities: [{ provider: 'email', id: 'u1' }, { provider: 'apple', identity_data: { sub: '001.a.2' }, id: 'x' }] }), ['001.a.2']);
  assert.deepEqual(appleIds({ identities: [{ provider: 'apple', provider_id: '009.b.1' }] }), ['009.b.1']);
  assert.deepEqual(appleIds({ identities: [{ provider: 'email', id: 'u1' }] }), []);
  assert.deepEqual(appleIds(null), []);
});
console.log(`${n} passed`);
