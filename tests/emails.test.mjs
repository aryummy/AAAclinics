// The two emails pasted into Supabase (supabase/emails) and the app's links to the website. Run: node tests/emails.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRIVACY_URL, REFUNDS_URL } from '../src/data/app.js';
for (const f of ['confirm-sign-up', 'reset-password']) {
  const s = readFileSync(new URL(`../supabase/emails/${f}.html`, import.meta.url), 'utf8');
  assert.equal(s.split('{{ .Token }}').length, 2, `${f}: shows the code once`);
  assert.deepEqual(s.match(/{{[^}]*}}/g), ['{{ .Token }}'], `${f}: nothing about the person but the code`);
  assert.ok(!/<a |<img|https?:/.test(s), `${f}: no links or pictures (a link would confirm the account without the code)`);
}
for (const u of [PRIVACY_URL, REFUNDS_URL]) assert.ok(u.startsWith('https://www.aaaclinics.com/') && u.endsWith('/'), u);
console.log('emails and links ok');
