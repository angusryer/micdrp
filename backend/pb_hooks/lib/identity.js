// Sign in with Apple or Google: believe an identity token only on the
// provider's signature, then find, link or create the account. See
// .harnex/project/specs/domains/account/invariants-apple.yml and
// invariants-google.yml; one verification serves both (INV-ACCOUNT-028).

const KEYS_TTL_MS = 24 * 60 * 60 * 1000;

const PROVIDERS = {
  apple: {
    label: "Apple",
    issuers: ["https://appleid.apple.com"],
    keysUrl: () => $os.getenv("APPLE_KEYS_URL") || "https://appleid.apple.com/auth/keys",
    audience: () => $os.getenv("APPLE_AUDIENCE"),
    field: "apple_sub",
  },
  google: {
    label: "Google",
    issuers: ["https://accounts.google.com", "accounts.google.com"],
    keysUrl: () => $os.getenv("GOOGLE_KEYS_URL") || "https://www.googleapis.com/oauth2/v3/certs",
    audience: () => $os.getenv("GOOGLE_AUDIENCE"),
    field: "google_sub",
  },
};

/** The provider's signing keys, cached across requests and refetched on a miss. */
function signingKey(provider, kid) {
  const store = $app.store();
  const slot = provider.field + "_keys";
  const cached = store.get(slot);
  const fresh = cached && Date.now() - cached.at < KEYS_TTL_MS;
  const find = (entry) => entry && entry.keys.find((key) => key.kid === kid);
  if (fresh && find(cached)) return find(cached);
  const res = $http.send({ url: provider.keysUrl(), method: "GET", timeout: 10 });
  if (res.statusCode !== 200) return null;
  const entry = { at: Date.now(), keys: res.json.keys || [] };
  store.set(slot, entry);
  return find(entry);
}

/** The verified claims of `token`, or null (INV-ACCOUNT-024, 028). */
function verifiedClaims(provider, token, nonce) {
  const rs256 = require(`${__hooks}/lib/rs256.js`);
  const audience = provider.audience();
  const jwt = rs256.decode(token);
  if (!audience || !jwt || jwt.header.alg !== "RS256" || !nonce) return null;
  const key = signingKey(provider, jwt.header.kid);
  if (!key || !rs256.verify(jwt.input, jwt.signature, key)) return null;
  const { iss, aud, exp, sub } = jwt.claims;
  const audienceOk = Array.isArray(aud) ? aud.includes(audience) : aud === audience;
  if (!provider.issuers.includes(iss) || !audienceOk || !sub) return null;
  if (typeof exp !== "number" || exp * 1000 < Date.now()) return null;
  if (jwt.claims.nonce !== $security.sha256(String(nonce))) return null;
  return jwt.claims;
}

function findFirst(app, filter, params) {
  const rows = app.findRecordsByFilter("users", filter, "", 1, 0, params);
  return rows.length ? rows[0] : null;
}

/** Find, link or create the account for verified `claims` (INV-ACCOUNT-025, 029). */
function accountFor(provider, claims, name) {
  const field = provider.field;
  let user = null;
  $app.runInTransaction((app) => {
    user = findFirst(app, field + " = {:sub}", { sub: claims.sub });
    if (user) return;
    const email = String(claims.email || "").toLowerCase();
    const vouched = claims.email_verified === true || claims.email_verified === "true";
    if (!email || !vouched) return;
    user = findFirst(app, "email = {:email}", { email });
    // An account already linked to another identity here is not taken over.
    if (user && user.getString(field)) {
      user = null;
      return;
    }
    if (!user) {
      user = new Record(app.findCollectionByNameOrId("users"));
      user.set("email", email);
      user.setPassword($security.randomString(48));
      user.set("name", name || "");
    }
    user.set("verified", true);
    user.set(field, claims.sub);
    app.save(user);
  });
  return user;
}

/** Answer a sign-in request for `providerName` (INV-ACCOUNT-024..031). */
function signIn(e, providerName) {
  const provider = PROVIDERS[providerName];
  const body = e.requestInfo().body;
  const claims = verifiedClaims(provider, String(body.identityToken || ""), body.nonce);
  if (!claims) {
    throw new UnauthorizedError(provider.label + " did not vouch for this sign-in.");
  }
  const name = String(body.name || claims.name || "").trim();
  const user = accountFor(provider, claims, name);
  if (!user) {
    throw new BadRequestError(provider.label + " did not share a verified email for a new account.");
  }
  return $apis.recordAuthResponse(e, user, "oauth2", {});
}

module.exports = { signIn };
