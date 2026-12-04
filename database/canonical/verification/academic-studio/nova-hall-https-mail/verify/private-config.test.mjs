import assert from 'node:assert/strict';
import {generateKeyPairSync,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {createVerificationCertificates} from './certificates.mjs';

test('staging CLI checks hostname, private files and exact roster without sending', () => {
  const directory = realpathSync(fileURLToPath(new URL('.',import.meta.url)));
  const scratch = mkdtempSync(join(directory,'private-config-'));
  try {
    const openssl = process.env.NOVA_V5_OPENSSL || (process.platform==='win32' ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl');
    createVerificationCertificates(openssl,scratch,{coreDns:'core.campus.example'});
    const write = (name,body) => {
      const target = join(scratch,name);
      writeFileSync(target,body,{mode:0o600});
      return target;
    };
    const {privateKey} = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
    const roster = write('approved.json',JSON.stringify([{email:'teacher@campus.example',sub:'teacher-stage'}]));
    const config = {origin:'https://core.campus.example:8443',redirectUri:'https://academy.campus.example/__pilot/oidc/callback',
      stateDir:join(scratch,'state'),clientId:'nova-stage',approvedRecipientsFile:roster,sender:'academy@campus.example',
      clientSecretFile:write('client-secret',randomBytes(32).toString('base64url')),
      outboxKeyFile:write('outbox-key',randomBytes(32).toString('base64url')),
      signingKeyFile:write('signer.pem',privateKey.export({format:'pem',type:'pkcs8'})),
      tlsKeyFile:join(scratch,'core.key'),tlsCertFile:join(scratch,'core.pem'),
      smtp:{host:'mail.campus.example',port:465,mode:'tls',userFile:write('user','synthetic-account'),
        passwordFile:write('password',randomBytes(20).toString('base64url'))}};
    const configFile = write('config.json',JSON.stringify(config));
    const command = fileURLToPath(new URL('../serve-private-core.mjs',import.meta.url));
    const run = (verb,...args) => spawnSync(process.execPath,[command,verb,configFile,...args],{encoding:'utf8'});
    const validated = run('check');
    assert.equal(validated.status,0);
    assert.match(validated.stdout,/No network connection made/);
    assert.equal(run('invite','unapproved-subject').status,1);
    const invited = run('invite','teacher-stage');
    assert.equal(invited.status,0);
    assert.match(invited.stdout,/invitation queued/);
    write('config.json',JSON.stringify({...config,origin:'https://wrong.campus.example:8443'}));
    assert.equal(run('check').status,1);

    const gmail = {provider:'gmail',host:'smtp.googlemail.com',port:465,
      passwordFile:write('app-password',randomBytes(8).toString('hex'))};
    const writeGmailConfig = smtp => write('config.json',JSON.stringify({...config,sender:'smtp.fixture@gmail.com',smtp}));
    writeGmailConfig(gmail);
    const alternate = run('check');
    assert.equal(alternate.status,0);
    assert.match(alternate.stdout,/No network connection made/);
    for (const override of [
      {host:'mail.example.invalid'},
      {loopbackForwardPort:2465},
      {servername:'smtp.googlemail.com'},
      {caFile:join(scratch,'core.pem')},
    ]) {
      writeGmailConfig({...gmail,...override});
      assert.equal(run('check').status,1);
    }
  } finally {
    const owned = realpathSync(scratch);
    assert.equal(dirname(owned),directory);
    assert.match(basename(owned),/^private-config-[a-zA-Z0-9]+$/);
    rmSync(owned,{recursive:true});
  }
});
