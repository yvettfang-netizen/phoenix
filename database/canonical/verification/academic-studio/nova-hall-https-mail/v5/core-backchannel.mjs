import {request as httpsRequest} from 'node:https';
import {checkedHttpsOrigin,coreIssuerPath,coreJwksPath} from './ingress-origins.mjs';

const maximumBody = 8_192;
const maximumReply = 65_536;
const minimumPort = 1_024;

export function createV5CoreBackchannel({issuer, port, ca}) {
  const endpoint = new URL(issuer);
  const core = checkedHttpsOrigin(endpoint.origin);
  if (issuer !== core.origin + coreIssuerPath || !Number.isInteger(port) || port < minimumPort ||
      port > 65_535 || !ca) {
    throw new Error('V5 requires a pinned private Core port and TLS CA');
  }
  const methods = new Map([
    [issuer+'/.well-known/openid-configuration','GET'],
    [core.origin+coreJwksPath,'GET'],
    [issuer+'/token','POST'],[issuer+'/session','POST'],[issuer+'/revoke','POST'],
  ]);

  return async function fetchCore(address, options = {}) {
    const target = new URL(address);
    const method = options.method ?? 'GET';
    if (methods.get(target.href) !== method) throw new Error('Not an approved Core backchannel operation');
    const headers = {Host:core.host,Accept:'application/json'};
    const credentials = new Headers(options.headers).get('authorization');
    let payload;
    if (method === 'POST') {
      if (!/^Basic [A-Za-z0-9+/]+={0,2}$/.test(credentials ?? '') || credentials.length > 2_048 ||
          !(options.body instanceof URLSearchParams)) {
        throw new Error('Core machine requests require confidential client authentication');
      }
      payload = Buffer.from(options.body.toString());
      if (payload.length > maximumBody) throw new Error('Core machine request is too large');
      Object.assign(headers,{Authorization:credentials,'Content-Type':'application/x-www-form-urlencoded',
        'Content-Length':payload.length});
    } else if (credentials || options.body != null) {
      throw new Error('Core metadata requests cannot carry client credentials or data');
    }

    const deadline = AbortSignal.timeout(5_000);
    const signal = options.signal ? AbortSignal.any([deadline,options.signal]) : deadline;
    return new Promise((resolve,reject) => {
      const operation = httpsRequest({hostname:'127.0.0.1',port,servername:core.hostname,ca,minVersion:'TLSv1.2',
        rejectUnauthorized:true,agent:false,method,headers,path:target.pathname,signal}, async incoming => {
        try {
          const status = incoming.statusCode;
          if (!incoming.socket.authorized || status < 200 || (status >= 300 && status < 400) ||
              Number(incoming.headers['content-length']) > maximumReply) {
            incoming.destroy();
            throw new Error('Core machine response was rejected');
          }
          const pieces = [];
          let length = 0;
          for await (const part of incoming) {
            length += part.length;
            if (length > maximumReply) throw new Error('Core machine response is too large');
            pieces.push(part);
          }
          const responseHeaders = new Headers();
          const type = incoming.headers['content-type'];
          if (typeof type === 'string') responseHeaders.set('Content-Type',type);
          resolve(new Response([204,205].includes(status) ? null : Buffer.concat(pieces,length),{status,headers:responseHeaders}));
        } catch (error) {
          reject(error);
        }
      });
      operation.on('error',reject);
      operation.end(payload);
    });
  };
}
