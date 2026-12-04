import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, rmSync} from 'node:fs';
import {request as cleartextRequest} from 'node:http';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createVerificationCertificates} from '../verify/certificates.mjs';
import {openV5HttpsTransport} from './transport-https.mjs';

const gitOpenSsl = 'C:/Program Files/Git/usr/bin/openssl.exe';
const openssl = process.env.NOVA_V5_OPENSSL ?? (existsSync(gitOpenSsl) ? gitOpenSsl : 'openssl');

test('V5 accepts verified HTTPS on localhost and rejects other trust, authority, and transport', async () => {
  const directory = mkdtempSync(join(fileURLToPath(new URL('../verify/', import.meta.url)), 'v5-https-test-'));
  let transport;
  try {
    const {v5:tls} = createVerificationCertificates(openssl, directory);
    const calls = [];
    transport = await openV5HttpsTransport(async request => {
      calls.push(new URL(request.url).origin);
      const headers = new Headers({'Cache-Control':'private, no-store'});
      headers.append('Set-Cookie', '__Host-one=demo; Path=/; Secure; HttpOnly; SameSite=Lax');
      headers.append('Set-Cookie', '__Host-two=demo; Path=/; Secure; HttpOnly; SameSite=Lax');
      return Response.json({url:request.url, origin:request.headers.get('origin')}, {headers});
    }, {tls});
    const {origin, request} = transport;
    assert.match(origin, /^https:\/\/localhost:\d+$/);

    const reply = await request('/private?scope=lesson', {method:'POST', headers:{origin}, body:'test'});
    assert.equal(reply.status, 200);
    assert.deepEqual(await reply.json(), {url:origin + '/private?scope=lesson', origin});
    assert.equal(reply.headers.getSetCookie().length, 2);
    assert.equal(transport.tls?.authorized, true);
    assert.match(transport.tls?.protocol, /^TLSv1\.[23]$/);
    assert.equal((await request('/private', {headers:{host:'different.example.invalid'}})).status, 400);
    assert.equal((await request('/private', {method:'PUT'})).status, 405);
    assert.equal((await request('/private', {method:'POST', headers:{'content-length':String(9 * 1024 * 1024)}})).status, 413);
    await assert.rejects(fetch(origin + '/private'), error => error.cause?.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE');
    await assert.rejects(new Promise((resolve, reject) => {
      const client = cleartextRequest({hostname:'127.0.0.1', port:new URL(origin).port, path:'/private'}, resolve);
      client.once('error', reject);
      client.setTimeout(5_000, () => client.destroy(new Error('Expected TLS-only listener')));
      client.end();
    }), {code:'ECONNRESET'});
    assert.deepEqual(calls, [origin]);
  } finally {
    try { await transport?.close(); }
    finally { rmSync(directory, {recursive:true, force:true}); }
  }
});
