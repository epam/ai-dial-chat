/*
 * Deterministic OpenID Connect identity-provider stub for the chat-api benchmark.
 *
 * It serves discovery metadata and one JWKS and signs RS256 bearer tokens for fixture users, so the
 * process under test authenticates through its real header-token strategy (discovery at startup,
 * JWKS fetch once, signature verification on every request). Calls are counted so the providers
 * diagnostic can assert zero identity-provider traffic after startup.
 */
import { createServer } from 'node:http';
import { createSign, generateKeyPairSync } from 'node:crypto';

const KEY_ID = 'bench-key-1';

export function createStubIdp() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: KEY_ID, alg: 'RS256', use: 'sig' };
  const calls = { discovery: 0, jwks: 0, other: 0 };
  let issuer;

  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://idp');
    const send = (body) => {
      const text = JSON.stringify(body);
      response.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
      response.end(text);
    };
    if (pathname.endsWith('/.well-known/openid-configuration')) {
      calls.discovery += 1;
      return send({
        issuer,
        jwks_uri: `${issuer}/jwks`,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        userinfo_endpoint: `${issuer}/userinfo`,
        end_session_endpoint: `${issuer}/logout`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
      });
    }
    if (pathname === '/realms/bench/jwks') {
      calls.jwks += 1;
      return send({ keys: [jwk] });
    }
    calls.other += 1;
    response.writeHead(404);
    response.end();
  });

  const base64url = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

  return {
    get issuer() {
      return issuer;
    },
    calls,
    async listen(port = 0, host = '127.0.0.1') {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, resolve);
      });
      issuer = `http://${host}:${server.address().port}/realms/bench`;
      return issuer;
    },
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
    /** Total identity-provider requests seen so far. */
    totalCalls: () => calls.discovery + calls.jwks + calls.other,
    /** A signed bearer token for `sub`, valid for a day. */
    signToken(sub, now = Math.floor(Date.now() / 1000)) {
      const header = base64url({ alg: 'RS256', typ: 'JWT', kid: KEY_ID });
      const payload = base64url({ iss: issuer, sub, iat: now, exp: now + 86_400, preferred_username: sub });
      const signer = createSign('RSA-SHA256');
      signer.update(`${header}.${payload}`);
      return `${header}.${payload}.${signer.sign(privateKey).toString('base64url')}`;
    },
  };
}
