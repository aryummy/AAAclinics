// The two emails pasted into Supabase (supabase/emails) and the app's links to the website. Run: node tests/emails.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRIVACY_URL, REFUNDS_URL } from '../src/data/app.js';
for (const f of ['confirm-sign-up', 'reset-password']) {
  const s = readFileSync(new URL(`../supabase/emails/${f}.html`, import.meta.url), 'utf8');
  assert.equal(s.split('{{ .Token }}').length, 2, `${f}: shows the code once`);
  assert.deepEqual(s.match(/{{[^}]*}}/g), ['{{ .Token }}'], `${f}: nothing about the person but the code`);
  // The only addresses are the clinic's own home page and logo. A link Supabase fills in would confirm the account without the code.
  const urls = s.match(/https?:[^"'\s<)]+/g) || [];
  assert.ok(urls.every((u) => ['https://www.aaaclinics.com', 'https://www.aaaclinics.com/img/email-logo.png'].includes(u)), `${f}: only the clinic's home page and logo, got ${urls.join(' ')}`);
  assert.ok((s.match(/<img/g) || []).length <= 1 && (s.match(/<a /g) || []).length <= 1, `${f}: at most one picture and one link`);
}
for (const u of [PRIVACY_URL, REFUNDS_URL]) assert.ok(u.startsWith('https://www.aaaclinics.com/') && u.endsWith('/'), u);
console.log('emails and links ok');
