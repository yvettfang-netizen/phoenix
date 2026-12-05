import {once} from 'node:events';
import {createServer, request as httpsRequest} from 'node:https';
import {X509Certificate} from 'node:crypto';
import {checkedHttpsOrigin} from './ingress-origins.mjs';

const bindAddress = '127.0.0.1';
const hostName = 'localhost';
const timeoutMs = 15_000;
const maxBodyBytes = 8 * 1024 * 1024 + 128 * 1024;
const maxResponseBytes = 12 * 1024 * 1024;

function originPath(path) {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') &&
    !/[\\#\u0000-\u0020\u007f]/.test(path);
}

function reject(response, status) {
  response.writeHead(status, {'Cache-Control':'private, no-store', Connection:'close'}).end();
}

async function readBounded(incoming) {
  const declared = incoming.headers['content-length'];
  if (declared !== undefined && (!/^\d+$/.test(declared) || Number(declared) > maxBodyBytes)) return null;
  const chunks = [];
  let bytes = 0;
  for await (const chunk of incoming.iterator({destroyOnReturn:false})) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes);
}

export async function openV5HttpsTransport(handle, {tls, port = 0, ingress} = {}) {
  if (typeof handle !== 'function' || !tls?.key || !tls.cert || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('V5 private HTTPS requires a key, certificate, and valid loopback port');
  }
  const {key, cert, ca = cert} = tls;
  const ingressUrl = ingress && checkedHttpsOrigin(ingress.origin);
  if (ingress && (!ingress.proxyClientCa ||
      !new X509Certificate(cert).checkHost(ingressUrl.hostname,{subject:'never',partialWildcards:false}))) {
    throw new Error('V5 ingress requires its DNS TLS certificate and dedicated proxy client CA');
  }
  let host, origin, checkedTls;

  async function respond(incoming, outgoing) {
    try {
      if (incoming.headers.host !== host || !originPath(incoming.url) ||
          (ingress && new URL(origin + incoming.url).pathname !== incoming.url.split('?',1)[0])) {
        return reject(outgoing, 400);
      }
      if (!['GET','HEAD','POST'].includes(incoming.method)) return reject(outgoing, 405);
      const body = await readBounded(incoming);
      if (body === null) return reject(outgoing, 413);
      if (body.length && incoming.method !== 'POST') return reject(outgoing, 400);
      const headersIn = new Headers(incoming.headers);
      if (ingress) {
        for (const name of [...headersIn.keys()]) {
          if (name === 'forwarded' || name.startsWith('x-forwarded-')) headersIn.delete(name);
        }
      }
      const result = await handle(new Request(origin + incoming.url, {method:incoming.method,
        headers:headersIn, body:body.length ? body : undefined}));
      if (!result) return reject(outgoing, 404);
      const headers = Object.fromEntries([...result.headers].filter(([name]) => name !== 'set-cookie'));
      const cookies = result.headers.getSetCookie();
      if (cookies.length) headers['Set-Cookie'] = cookies;
      const payload = incoming.method === 'HEAD' ? undefined : Buffer.from(await result.arrayBuffer());
      outgoing.writeHead(result.status, headers).end(payload);
    } catch {
      if (!outgoing.headersSent) reject(outgoing, 500);
      else outgoing.destroy();
    }
  }

  const mutualTls = ingress ? {requestCert:true,rejectUnauthorized:true,ca:ingress.proxyClientCa} : {};
  const server = createServer({key, cert, ...mutualTls, minVersion:'TLSv1.2', headersTimeout:timeoutMs, requestTimeout:timeoutMs,
    keepAliveTimeout:1_000, maxHeaderSize:8_192}, (incoming, outgoing) => { void respond(incoming, outgoing); });
  server.setTimeout(timeoutMs, socket => socket.destroy());
  const ready = once(server, 'listening');
  server.listen({host:bindAddress, port, exclusive:true});
  await ready;
  const actualPort = server.address().port;
  host = ingressUrl?.host ?? `${hostName}:${actualPort}`;
  origin = ingressUrl?.origin ?? `https://${host}`;

  async function request(path, {method = 'GET', headers = {}, body, clientTls} = {}) {
    if (!originPath(path)) throw new Error('V5 HTTPS probe requires a relative path');
    const outgoingHeaders = Object.fromEntries(new Headers(headers));
    outgoingHeaders.host ??= host;
    return new Promise((resolve, rejectRequest) => {
      const client = httpsRequest({hostname:bindAddress, servername:ingressUrl?.hostname ?? hostName,
        ...(ingress && clientTls && {key:clientTls.key,cert:clientTls.cert}),
        port:actualPort, path, method,
        headers:outgoingHeaders, timeout:timeoutMs, agent:false, ca, minVersion:'TLSv1.2', rejectUnauthorized:true},
      async incoming => {
        try {
          checkedTls = {authorized:incoming.socket.authorized, protocol:incoming.socket.getProtocol()};
          const chunks = [];
          let bytes = 0;
          for await (const chunk of incoming) {
            bytes += chunk.length;
            if (bytes > maxResponseBytes) throw new Error('V5 HTTPS probe response exceeded limit');
            chunks.push(chunk);
          }
          const responseHeaders = new Headers();
          for (let index = 0; index < incoming.rawHeaders.length; index += 2) {
            responseHeaders.append(incoming.rawHeaders[index], incoming.rawHeaders[index + 1]);
          }
          const payload = method === 'HEAD' || [204,205,304].includes(incoming.statusCode) ? null : Buffer.concat(chunks);
          resolve(new Response(payload, {status:incoming.statusCode, headers:responseHeaders}));
        } catch (error) {
          rejectRequest(error);
        }
      });
      client.once('error', rejectRequest);
      client.once('timeout', () => client.destroy(new Error('V5 HTTPS probe timed out')));
      client.end(body);
    });
  }

  async function close() {
    if (!server.listening) return;
    await new Promise((resolve, rejectClose) => {
      server.close(error => error ? rejectClose(error) : resolve());
      server.closeAllConnections();
    });
  }

  return {origin, listenPort:actualPort, request, close, get tls() { return checkedTls; }};
}
