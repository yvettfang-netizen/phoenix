import assert from 'node:assert/strict';
import {createPrivateKey,X509Certificate} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ISSUER_PATH,startBroker} from './core/server.mjs';
import {approveRecipients,openBrokerStore} from './core/store.mjs';
import {normalizeMailAddress} from './mail/mail-address.mjs';
import {createMailOutbox} from './mail/outbox.mjs';
import {createSmtpTransport} from './mail/smtp.mjs';

const dns = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const mode = 'private-staging';

function readConfigFile(path,{privateFile = false} = {}) {
  assert(typeof path==='string' && isAbsolute(path),'absolute config path required');
  const metadata = lstatSync(path);
  assert(metadata.isFile() && !metadata.isSymbolicLink() && metadata.size <= 131_072,'invalid config file');
  if (privateFile && process.platform !== 'win32') {
    assert.equal(metadata.mode & 0o077,0,'private config file permissions required');
  }
  return readFileSync(path);
}

const privateText = path => readConfigFile(path,{privateFile:true}).toString('utf8').trim();
const privateJson = path => JSON.parse(privateText(path));

export function readStagingOptions(file) {
  const config = privateJson(file);
  const {origin,redirectUri,clientId,stateDir,bindAddress,approvedRecipientsFile,sender,smtp} = config;
  const source = new URL(origin);
  const callback = new URL(redirectUri);
  assert(source.protocol==='https:' && dns.test(source.hostname) && source.origin===origin);
  assert(callback.protocol==='https:' && dns.test(callback.hostname) && callback.origin!==origin &&
    !callback.username && !callback.password && !callback.search && !callback.hash &&
    callback.href===redirectUri && callback.pathname==='/__pilot/oidc/callback');
  assert(typeof stateDir==='string' && isAbsolute(stateDir));
  assert(typeof clientId==='string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,79}$/.test(clientId));
  assert(typeof sender==='string' && normalizeMailAddress(sender)===sender);

  const approvedRecipients = privateJson(approvedRecipientsFile);
  const approved = approveRecipients(approvedRecipients,mode);
  const clientSecret = privateText(config.clientSecretFile);
  assert.match(clientSecret,/^[a-zA-Z0-9_-]{32,256}$/);
  const keyText = privateText(config.outboxKeyFile);
  assert.match(keyText,/^[A-Za-z0-9_-]{43}$/);
  const encryptionKey = Buffer.from(keyText,'base64url');
  assert(encryptionKey.length===32 && encryptionKey.toString('base64url')===keyText);
  const tls = {key:readConfigFile(config.tlsKeyFile,{privateFile:true}),cert:readConfigFile(config.tlsCertFile)};
  const certificate = new X509Certificate(tls.cert);
  assert(certificate.checkHost(source.hostname,{subject:'never',partialWildcards:false,multiLabelWildcards:false}) &&
    certificate.checkPrivateKey(createPrivateKey(tls.key)) &&
    Date.parse(certificate.validFrom)<=Date.now() && Date.now()<=Date.parse(certificate.validTo));
  const signingKey = createPrivateKey(readConfigFile(config.signingKeyFile,{privateFile:true}));
  assert(signingKey.asymmetricKeyType==='ec' && signingKey.asymmetricKeyDetails.namedCurve==='prime256v1');
  const transport = createSmtpTransport({host:smtp.host,port:smtp.port,mode:smtp.mode,servername:smtp.servername,
    user:privateText(smtp.userFile),password:privateText(smtp.passwordFile),
    ca:smtp.caFile ? readConfigFile(smtp.caFile) : undefined});
  const mailFactory = ({db,issuer,clock}) => createMailOutbox({db,issuer,clock,from:sender,
    approvedRecipients,encryptionKey,transport});
  const broker = {origin,redirectUri,clientId,clientSecret,stateDir,bindAddress,approvedRecipients,mode,tls,signingKey,mailFactory};
  return {broker,approved};
}

async function run(command, configPath, subject) {
  assert(['check','serve','invite'].includes(command) && (command==='invite')===Boolean(subject),
    'use check CONFIG, serve CONFIG or invite CONFIG SUBJECT');
  const {broker,approved} = readStagingOptions(configPath);
  if (command==='check') {
    console.log('Configuration checked locally. No network connection made.');
  } else if (command==='invite') {
    const email = approved.bySubject.get(subject);
    assert(email,'subject is not on the explicit pilot roster');
    const store = openBrokerStore({directory:broker.stateDir,issuer:broker.origin+ISSUER_PATH,
      approved,mailFactory:broker.mailFactory});
    try {
      store.invite({email,sub:subject});
      console.log('Approved invitation queued. The running Core worker will submit it.');
    } finally {
      await store.close();
    }
  } else {
    const server = await startBroker(broker);
    try {
      console.log('Controlled Core HTTPS and SMTP worker started.');
      await new Promise(resolve => {
        const finish = () => {
          process.removeListener('SIGINT',finish);
          process.removeListener('SIGTERM',finish);
          resolve();
        };
        process.once('SIGINT',finish);
        process.once('SIGTERM',finish);
      });
    } finally {
      await server.close();
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  await run(...process.argv.slice(2)).catch(() => {
    console.error('Controlled Core operation failed. Check the command, configuration files, permissions and service state.');
    process.exitCode = 1;
  });
}
