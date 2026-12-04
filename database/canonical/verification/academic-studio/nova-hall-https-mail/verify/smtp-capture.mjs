import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(new URL('../mail/package.json', import.meta.url));
const {SMTPServer} = require('smtp-server');

export async function startSmtpCapture({tls,user,password,from,recipients}) {
  const approved = new Set(recipients);
  const messages = [];
  const sink = new SMTPServer({name:'localhost',secure:true,key:tls.key,cert:tls.cert,
    minVersion:'TLSv1.2',authOptional:false,authMethods:['PLAIN'],size:32_768,
    onAuth(credentials, session, callback) {
      if (credentials.username !== user || credentials.password !== password || !session.secure) {
        callback(new Error('Local test SMTP credentials rejected'));
      } else {
        callback(null,{user:'synthetic-relay'});
      }
    },
    onMailFrom(address, session, callback) {
      callback(address.address === from ? null : new Error('Unexpected sender'));
    },
    onRcptTo(address, session, callback) {
      callback(approved.has(address.address) ? null : new Error('Unexpected recipient'));
    },
    onData(stream, session, callback) {
      const chunks = [];
      stream.on('data',chunk => chunks.push(chunk));
      stream.once('end',() => {
        if (stream.sizeExceeded || !session.secure || session.envelope.rcptTo.length !== 1) {
          return callback(new Error('Unexpected local test message'));
        }
        const raw = Buffer.concat(chunks).toString('utf8');
        const headers = /\r?\n\r?\n/.exec(raw);
        const body = headers ? raw.slice(headers.index + headers[0].length) : '';
        const plain = body.replace(/=\r?\n/g,'').replace(/=([0-9A-F]{2})/g,(_,hex) => String.fromCharCode(parseInt(hex,16)));
        messages.push({to:session.envelope.rcptTo[0].address,secure:session.secure,plain});
        callback(null,'Local verification message accepted');
      });
    },
  });
  await new Promise((resolve,reject) => {
    sink.once('error',reject);
    sink.listen(0,'127.0.0.1',resolve);
  });

  return {port:sink.server.address().port, get count() {return messages.length;},
    linkFor({email,deliveryEmail=email,issuer,kind,studentId}) {
      const links = messages.filter(message => message.to === deliveryEmail && message.secure &&
        (!studentId || message.plain.split(/\r?\n/).some(line=>line.startsWith('Student ID / ') && line.trim().endsWith(': '+studentId))) &&
        (email === deliveryEmail ? !message.plain.includes('Nova Hall sign-in ID') :
          message.plain.includes('Nova Hall sign-in ID') &&
          message.plain.split(/\r?\n/).some(line => line.trim().endsWith(': '+email))))
        .flatMap(message => message.plain.split(/\r?\n/))
        .map(line => line.trim())
        .filter(line => line.startsWith(`${issuer}/${kind}?`));
      assert.equal(links.length,1,'SMTP relay received exactly one matching test link');
      const url = new URL(links[0]);
      assert.equal(url.pathname,`/canonical-identity/${kind}`);
      assert.match(url.searchParams.get('token') ?? '',/^[A-Za-z0-9_-]{43}$/);
      return url.href;
    },
    close:() => new Promise(resolve => sink.close(resolve)),
  };
}
