import assert from 'node:assert/strict';
import {createPrivateKey,X509Certificate} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {coreCallbackPath,resolveCoreNetwork} from './core/network.mjs';
import {ISSUER_PATH,startBroker,validateLoginAoyuArt,validateLoginLogo} from './core/server.mjs';
import {approveRecipients,openBrokerStore} from './core/store.mjs';
import {normalizeMailAddress} from './mail/mail-address.mjs';
import {createMailOutbox} from './mail/outbox.mjs';
import {createGmailSmtpTransport,createSmtpTransport} from './mail/smtp.mjs';

const mode = 'private-staging';

function readConfigFile(path,{privateFile = false,maxBytes = 131_072} = {}) {
  assert(typeof path==='string' && isAbsolute(path),'absolute config path required');
  const metadata = lstatSync(path);
  assert(metadata.isFile() && !metadata.isSymbolicLink() && metadata.size <= maxBytes,'invalid config file');
  if (privateFile && process.platform !== 'win32') {
    assert.equal(metadata.mode & 0o077,0,'private config file permissions required');
  }
  return readFileSync(path);
}

const privateText = path => readConfigFile(path,{privateFile:true}).toString('utf8').trim();
const privateJson = path => JSON.parse(privateText(path));

function readSmtp(smtp,sender) {
  const {provider = 'smtp',host,port,mode,servername,userFile,passwordFile,caFile,loopbackForwardPort} = smtp;
  if (provider === 'gmail') {
    const expectedMode = port === 587 ? 'starttls' : 'tls';
    assert((servername === undefined || servername === 'smtp.gmail.com') &&
      (mode === undefined || mode === expectedMode) && caFile === undefined);
    if (userFile !== undefined) assert.equal(privateText(userFile),sender,'Gmail SMTP user must equal the sender');
    return createGmailSmtpTransport({sender,password:privateText(passwordFile),host,port,loopbackForwardPort});
  }
  assert(provider === 'smtp' && loopbackForwardPort === undefined,'unsupported SMTP transport configuration');
  return createSmtpTransport({host,port,mode,servername,user:privateText(userFile),password:privateText(passwordFile),
    ca:caFile ? readConfigFile(caFile) : undefined});
}

export function readStagingOptions(file) {
  const config = privateJson(file);
  const {origin,redirectUri,clientId,stateDir,bindAddress,publicDeployment,approvedRecipientsFile,sender,smtp,
    trustLoopbackClientAddress = false,registrationEnabled = false,novaHallLoginLogoFile,novaHallAoyuArtFile} = config;
  const {originUrl,redirectUrl,bind,deployment} = resolveCoreNetwork({origin,redirectUri,bindAddress,mode,publicDeployment});
  assert.equal(redirectUrl.pathname,coreCallbackPath);
  assert(typeof trustLoopbackClientAddress==='boolean' &&
    (!trustLoopbackClientAddress || ['127.0.0.1','::1'].includes(bind)),
  'trusted loopback client addresses require a private staging loopback listener');
  assert(typeof registrationEnabled==='boolean' && (!registrationEnabled ||
    (origin==='https://uat.phoenixnova.com.cn' && deployment?.sharedOrigin && trustLoopbackClientAddress)),
  'registration requires the authorized same-origin UAT ingress');
  assert(typeof stateDir==='string' && isAbsolute(stateDir));
  assert(typeof clientId==='string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,79}$/.test(clientId));
  assert(typeof sender==='string' && normalizeMailAddress(sender)===sender);

  const approvedRecipients = privateJson(approvedRecipientsFile);
  const approved = approveRecipients(approvedRecipients,mode);
  const novaHallLoginLogo = novaHallLoginLogoFile === undefined ? undefined :
    validateLoginLogo(readConfigFile(novaHallLoginLogoFile,{maxBytes:256*1024}));
  const novaHallAoyuArt = novaHallAoyuArtFile === undefined ? undefined :
    validateLoginAoyuArt(readConfigFile(novaHallAoyuArtFile,{maxBytes:4*1024*1024}));
  assert(!approved.students.size || novaHallLoginLogo,'Student ID invitations require the Nova Hall sign-in form');
  const clientSecret = privateText(config.clientSecretFile);
  assert.match(clientSecret,/^[a-zA-Z0-9_-]{32,256}$/);
  const keyText = privateText(config.outboxKeyFile);
  assert.match(keyText,/^[A-Za-z0-9_-]{43}$/);
  const encryptionKey = Buffer.from(keyText,'base64url');
  assert(encryptionKey.length===32 && encryptionKey.toString('base64url')===keyText);
  const tls = {key:readConfigFile(config.tlsKeyFile,{privateFile:true}),cert:readConfigFile(config.tlsCertFile)};
  const certificate = new X509Certificate(tls.cert);
  assert(certificate.checkHost(originUrl.hostname,{subject:'never',partialWildcards:false,multiLabelWildcards:false}) &&
    certificate.checkPrivateKey(createPrivateKey(tls.key)) &&
    Date.parse(certificate.validFrom)<=Date.now() && Date.now()<=Date.parse(certificate.validTo));
  const signingKey = createPrivateKey(readConfigFile(config.signingKeyFile,{privateFile:true}));
  assert(signingKey.asymmetricKeyType==='ec' && signingKey.asymmetricKeyDetails.namedCurve==='prime256v1');
  const transport = readSmtp(smtp,sender);
  const mailFactory = ({db,issuer,clock,allowRegisteredRecipient,assignedStudentId}) => createMailOutbox({db,issuer,clock,from:sender,
    approvedRecipients,allowRegisteredRecipient,assignedStudentId,encryptionKey,transport,
    loginUrl:new URL('/__pilot/zh/login',redirectUrl.origin).href});
  const broker = {origin,redirectUri,clientId,clientSecret,stateDir,bindAddress,publicDeployment,approvedRecipients,
    mode,tls,signingKey,mailFactory,trustLoopbackClientAddress,registrationEnabled,novaHallLoginLogo,novaHallAoyuArt};
  return {broker,approved,transport};
}

async function run(command, configPath, subject) {
  assert(['check','smtp-preflight','serve','invite','student-id'].includes(command) &&
    ['invite','student-id'].includes(command)===Boolean(subject),
    'use check CONFIG, smtp-preflight CONFIG, serve CONFIG, invite CONFIG SUBJECT or student-id CONFIG SUBJECT');
  const {broker,approved,transport} = readStagingOptions(configPath);
  if (command==='check') {
    console.log('Configuration checked locally. No network connection made.');
  } else if (command==='smtp-preflight') {
    const result = await transport.preflight();
    console.log(JSON.stringify(result));
    if (result.status !== 'AUTHENTICATED') process.exitCode = 1;
  } else if (command==='invite' || command==='student-id') {
    const email = approved.bySubject.get(subject);
    assert(email,'subject is not on the explicit pilot roster');
    if (command==='student-id') assert(approved.students.has(subject),'subject is not an approved student');
    const store = openBrokerStore({directory:broker.stateDir,issuer:broker.origin+ISSUER_PATH,
      approved,mailFactory:broker.mailFactory});
    try {
      if (command==='student-id') console.log(store.assignedStudentId(subject));
      else {
        store.invite({email,sub:subject});
        console.log('Approved invitation queued. The running Core worker will submit it.');
      }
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
