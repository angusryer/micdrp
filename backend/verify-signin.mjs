/**
 * Demonstrates, against a running backend, that Sign in with Apple or Google
 * believes only the provider's signature (INV-ACCOUNT-024..026, 028..030). A
 * local key server stands in for the provider, so the backend must be started
 * pointing at it:
 *
 *   APPLE_KEYS_URL=http://127.0.0.1:8199/keys GOOGLE_KEYS_URL=http://127.0.0.1:8199/keys backend/dev.sh &
 *   node backend/verify-signin.mjs apple
 *   node backend/verify-signin.mjs google
 */
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { createServer } from 'node:http';

const BASE = process.env.BACKEND_URL ?? 'http://127.0.0.1:8090';
const PROVIDERS = {
  apple: { iss: 'https://appleid.apple.com', aud: 'io.greenlyre.micdrp', verified: 'true' },
  google: { iss: 'https://accounts.google.com', aud: '620686708219-gcfgai0tg571g70l4cev2jtqe2o4ob9o.apps.googleusercontent.com', verified: true }
};
const name = process.argv[2] ?? 'apple';
const provider = PROVIDERS[name];
if (!provider) throw new Error(`unknown provider ${name}`);
const AUDIENCE = provider.aud;
const issuer = generateKeyPairSync('rsa', { modulusLength: 2048 });
const impostor = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...issuer.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const keys = createServer((_req, res) => res.end(JSON.stringify({ keys: [jwk] })));
await new Promise((resolve) => keys.listen(8199, '127.0.0.1', resolve));

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const sha = (text) => createHash('sha256').update(text).digest('hex');

function token(claims = {}, key = issuer.privateKey) {
  const body = {
    iss: provider.iss, aud: AUDIENCE, sub: `${name}-sub-1`, nonce: sha('n1'),
    exp: Math.floor(Date.now() / 1000) + 600, email: `${name}@micdrp.test`, email_verified: provider.verified, ...claims
  };
  const input = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64(body)}`;
  return `${input}.${sign('sha256', Buffer.from(input), key).toString('base64url')}`;
}

async function call(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

const signIn = (identityToken, nonce = 'n1') => call(`/api/micdrp/session/${name}`, { identityToken, nonce, name: 'Ada' });
const failures = [];
const check = (label, pass) => {
  if (!pass) failures.push(label);
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}`);
};

const run = Date.now();
const sub = `${name}-${run}`;
const email = `${name}-${run}@micdrp.test`;

const first = await signIn(token({ sub, email }));
check('a signed token signs in', first.status === 200 && first.data.record.email === email);
check('it returns a refresh token', typeof first.data?.meta?.refreshToken === 'string');
const refreshed = await call('/api/micdrp/session/refresh', { refreshToken: first.data?.meta?.refreshToken });
check('that refresh token renews', refreshed.status === 200);
const again = await signIn(token({ sub, email: undefined, email_verified: undefined }));
check('one identity is one account', again.data?.record?.id === first.data?.record?.id);

const kept = `kept-${name}-${run}@micdrp.test`;
await call('/api/collections/users/records', { email: kept, password: 'password12345', passwordConfirm: 'password12345' });
const password = await call('/api/collections/users/auth-with-password', { identity: kept, password: 'password12345' });
const linked = await signIn(token({ sub: `linked-${name}-${run}`, email: kept }));
check('an existing account with that email is kept', linked.data?.record?.id === password.data?.record?.id);
const takeover = await signIn(token({ sub: `other-${name}-${run}`, email: kept }));
check('an account linked to another identity is not taken over', takeover.status === 400);

const refused = {
  'a token signed by another key': token({ sub }, impostor.privateKey),
  'another audience': token({ sub, aud: 'com.example.other' }),
  'another issuer': token({ sub, iss: 'https://example.com' }),
  'an expired token': token({ sub, exp: Math.floor(Date.now() / 1000) - 5 }),
  'a tampered token': (() => {
    const [h, , s] = token({ sub }).split('.');
    return `${h}.${b64({ iss: provider.iss, aud: AUDIENCE, sub: 'someone-else', nonce: sha('n1'), exp: 9999999999 })}.${s}`;
  })()
};
for (const [label, forged] of Object.entries(refused)) {
  check(`${label} is refused`, (await signIn(forged)).status === 401);
}
check('a wrong nonce is refused', (await signIn(token({ sub }), 'n2')).status === 401);
const unvouched = await signIn(token({ sub: `new-${name}-${run}`, email: `x-${name}-${run}@micdrp.test`, email_verified: false }));
check('an unverified email cannot create an account', unvouched.status === 400);

keys.close();
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log(`\n${name} sign-in believes only ${name}.`);
