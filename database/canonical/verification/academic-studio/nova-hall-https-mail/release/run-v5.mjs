import assert from 'node:assert/strict';
import {lstat,readFile,realpath} from 'node:fs/promises';
import {isAbsolute,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {startV5Ingress} from '../v5/serve-v5-ingress.mjs';
import {loadReleaseWorkbench,sha256} from './workbench.mjs';

async function readAbsolute(file,{secret = false} = {}) {
  assert(typeof file === 'string' && isAbsolute(file),'absolute deployment file path required');
  const stat = await lstat(file);
  assert(stat.isFile() && stat.size > 0 && stat.size <= 4*1024*1024,'invalid deployment file');
  if (secret && process.platform!=='win32') assert.equal(stat.mode & 0o077,0,'deployment secret must be private');
  return readFile(file);
}

async function run(configPath,{checkOnly}) {
  const config = JSON.parse((await readAbsolute(configPath,{secret:true})).toString('utf8'));
  assert(isAbsolute(config.artifactDirectory) && isAbsolute(config.compositionModule));
  if (config.compositionConfigFile !== undefined) assert(isAbsolute(config.compositionConfigFile));
  assert.match(config.sourceCommit,/^[a-f0-9]{40}$/);
  assert.match(config.compositionSha256,/^[a-f0-9]{64}$/);
  assert(Number.isInteger(config.port) && config.port>=1024 && config.port<=65535);
  assert.equal(config.singleProcessSessions,true,'only one V5 process is supported by this session profile');
  assert(config.forwardLoginLocale === undefined || typeof config.forwardLoginLocale === 'boolean');
  const artifact = await realpath(config.artifactDirectory);
  const manifest = JSON.parse((await readAbsolute(join(artifact,'release.json'))).toString('utf8'));
  assert(manifest.format===1 && manifest.sourceCommit===config.sourceCommit && manifest.workbench.directory==='workbench',
    'release manifest does not match the approved deployment');
  const workbench = await loadReleaseWorkbench({directory:join(artifact,'workbench'),hashes:manifest.workbench.hashes});
  const composition = await readAbsolute(config.compositionModule);
  assert.equal(sha256(composition),config.compositionSha256,'deployment composition checksum mismatch');
  const [secret,key,cert,proxyClientCa,coreCa] = await Promise.all([
    readAbsolute(config.clientSecretFile,{secret:true}),readAbsolute(config.tlsKeyFile,{secret:true}),
    readAbsolute(config.tlsCertFile),readAbsolute(config.proxyClientCaFile),readAbsolute(config.coreCaFile),
  ]);
  const clientSecret = secret.toString('utf8').trim();
  assert.match(clientSecret,/^[A-Za-z0-9_-]{32,256}$/);
  const {connectNovaHall} = await import(pathToFileURL(config.compositionModule));
  assert.equal(typeof connectNovaHall,'function','deployment composition must export connectNovaHall');
  const host = await connectNovaHall({configFile:config.compositionConfigFile});
  try {
    const {resolveActor,appPool,binderPool,mediaStore,resolveLesson09TeacherGuide} = host;
    const checkout = fileURLToPath(new URL('../../../../../../',import.meta.url));
    const server = await startV5Ingress({checkout,origin:config.origin,issuer:config.issuer,
      callbackUri:config.callbackUri,clientId:config.clientId,clientSecret,coreBackchannel:{port:config.corePort,ca:coreCa},
      tls:{key,cert},proxyClientCa,port:checkOnly ? 0 : config.port,resolveActor,appPool,binderPool,mediaStore,resolveLesson09TeacherGuide,
      workbench,singleProcessSessions:config.singleProcessSessions,forwardLoginLocale:config.forwardLoginLocale});
    try {
      console.log(JSON.stringify({ready:true,service:'novahall-v5',sourceCommit:config.sourceCommit}));
      if (checkOnly) return;
      await new Promise(resolveStop => {
        process.once('SIGINT',resolveStop);
        process.once('SIGTERM',resolveStop);
      });
    } finally {
      await server.close();
    }
  } finally {
    await host.close?.();
  }
}

try {
  const [configuration,check] = process.argv.slice(2);
  assert(configuration && (process.argv.length===3 || (process.argv.length===4 && check==='--check')),
    'use run-v5 CONFIG [--check]');
  await run(resolve(configuration),{checkOnly:check==='--check'});
} catch (error) {
  const code = typeof error?.message === 'string' && /^ACADEMY_[A-Z_]+$/.test(error.message) ? ` ${error.message}` : '';
  console.error(`Nova Hall V5 did not start.${code} Check the approved configuration, release and composition.`);
  process.exitCode = 1;
}
