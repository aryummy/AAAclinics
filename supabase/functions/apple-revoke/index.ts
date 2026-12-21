// APPLE-REVOKE. When someone who signed in with Apple deletes their account, the app asks Apple's sheet for a fresh one-time code and sends it here.
// This swaps the code for Apple's token and revokes it, so AAA Clinics no longer appears under Sign in with Apple in their Apple ID. Apple asks this of
// every app that offers Sign in with Apple and lets people delete their account (App Review Guideline 5.1.1(v)). Nothing is stored.
//
// Needs two secrets, set in Supabase (Edge Functions > Secrets), never in the app or this repo:
//   APPLE_KEY_ID       the 10-character id of a key made in Apple Developer > Keys with Sign in with Apple ticked
//   APPLE_PRIVATE_KEY  the whole text of that key's .p8 file
// Until both are set it answers { revoked: false, reason: 'not-set-up' } and the account is still deleted; the app then tells the person where to
// remove AAA Clinics from their Apple ID themselves.
import { appleIds, appleSub, clientSecret } from './apple.js';

const TEAM = Deno.env.get('APPLE_TEAM_ID') || '8QJ23WPDAU';
const CLIENT = Deno.env.get('APPLE_CLIENT_ID') || 'com.aaaclinics.lvl';
const APPLE = 'https://appleid.apple.com/auth';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const form = (fields: Record<string, string>) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ revoked: false, reason: 'method' }, 405);

  // Who is asking: only a signed-in person, and only for an Apple ID linked to their own account.
  const who = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
    headers: { Authorization: req.headers.get('Authorization') || '', apikey: req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '' },
  }).catch(() => null);
  if (!who?.ok) return reply({ revoked: false, reason: 'signed-out' }, 401);
  const mine = appleIds(await who.json());
  if (!mine.length) return reply({ revoked: false, reason: 'not-apple' });

  let code: unknown = null;
  try { code = (await req.json())?.code; } catch { /* no body */ }
  if (typeof code !== 'string' || !code || code.length > 2000) return reply({ revoked: false, reason: 'no-code' }, 400);

  const keyId = Deno.env.get('APPLE_KEY_ID'), pem = Deno.env.get('APPLE_PRIVATE_KEY');
  if (!keyId || !pem) return reply({ revoked: false, reason: 'not-set-up' });
  let secret: string;
  try { secret = await clientSecret({ team: TEAM, client: CLIENT, keyId, pem }); } catch { return reply({ revoked: false, reason: 'bad-key' }); }

  // The one-time code (single use, five minutes) becomes a token. Apple's error word (such as invalid_grant) is passed on; it holds nothing secret.
  const got = await fetch(`${APPLE}/token`, form({ client_id: CLIENT, client_secret: secret, code, grant_type: 'authorization_code' })).catch(() => null);
  if (!got) return reply({ revoked: false, reason: 'apple-offline' });
  const tok = await got.json().catch(() => ({}));
  if (!got.ok) return reply({ revoked: false, reason: 'apple-code', error: typeof tok?.error === 'string' ? tok.error : null });
  if (!mine.includes(appleSub(tok.id_token))) return reply({ revoked: false, reason: 'other-apple-id' });

  const token = tok.refresh_token || tok.access_token;
  if (!token) return reply({ revoked: false, reason: 'apple-code', error: 'no_token' });
  const done = await fetch(`${APPLE}/revoke`, form({ client_id: CLIENT, client_secret: secret, token, token_type_hint: tok.refresh_token ? 'refresh_token' : 'access_token' })).catch(() => null);
  return reply(done?.ok ? { revoked: true } : { revoked: false, reason: 'apple-revoke' });
});
