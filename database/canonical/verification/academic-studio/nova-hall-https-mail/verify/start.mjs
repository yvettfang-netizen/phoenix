import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createVerificationCertificates} from './certificates.mjs';

const directory = realpathSync(fileURLToPath(new URL('.',import.meta.url)));
const supplied = process.argv.slice(2);
assert.equal(supplied.length, 4, 'Pass UI assets, PostgreSQL bin, OpenSSL executable and evidence directory');
const [assetDirectory, postgresBin, openssl] = supplied.slice(0,3).map(path => realpathSync(path));
const evidence = resolve(supplied[3]);
mkdirSync(evidence, {recursive:true});
const scratch = mkdtempSync(join(directory,'https-run-'));
try {
  const certs = createVerificationCertificates(openssl, scratch);
  const trust = {core:certs.core.pin,v5:certs.v5.pin};
  writeFileSync(join(scratch,'browser-pins.json'), JSON.stringify(trust), {mode:0o600});
  const fixture = fileURLToPath(new URL('../../verify-online-teaching.mjs',import.meta.url));
  const pg = join(scratch,'pg');
  mkdirSync(pg, {mode:0o700});
  const child = spawn(process.execPath,[fixture,'16'],{stdio:'inherit',windowsHide:true,
    env:{...process.env, NODE_EXTRA_CA_CERTS:certs.caPath,
      NOVA_HTTPS_VERIFY:'1', NOVA_HTTPS_SCRATCH:scratch, NOVA_HTTPS_EVIDENCE:evidence,
      NOVA_HTTPS_ASSETS:assetDirectory, ACADEMY_NATIVE_PG_BIN:postgresBin, ACADEMY_NATIVE_PG_SCRATCH:pg}});
  const stop = () => child.kill('SIGTERM');
  process.once('SIGTERM',stop);
  process.once('SIGINT',stop);
  try {
    process.exitCode = await new Promise((resolve,reject) => {
      child.once('error',reject);
      child.once('exit',code => resolve(code ?? 1));
    });
  } finally {
    process.removeListener('SIGTERM',stop);
    process.removeListener('SIGINT',stop);
  }
} finally {
  const owned = realpathSync(scratch);
  assert.equal(dirname(owned),directory);
  assert.match(basename(owned),/^https-run-[A-Za-z0-9]+$/);
  rmSync(owned,{recursive:true});
}
