import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {sha256,workbenchAssetFiles} from './workbench.mjs';

const directory = dirname(fileURLToPath(import.meta.url));
const component = 'database/canonical/verification/academic-studio/nova-hall-https-mail';
const checkout = resolve(directory,'../../../../../..');
const websitePath = 'website/phoenix-nova-website-v5';
const ingressFiles = new Set(['serve-v5-ingress.mjs','oidc-session.mjs','transport-https.mjs','core-backchannel.mjs',
  'ingress-origins.mjs','website-handlers.mjs','nova-hall-actor.mjs']);
const releaseRuntimeFiles = new Set(['run-v5.mjs','workbench.mjs','canonical-composition.mjs','package.json','package-lock.json']);
const teachingMigration = 'database/canonical/migrations/0046_nova_hall_teaching.sql';
const migrationManifest = 'database/canonical/migration-manifests/0046-nova-hall-teaching.json';
const migrationRunner = 'database/canonical/migration-manifests/apply-0046-nova-hall-teaching.mjs';
const aoyuArtDigest = '86c06e599fe33d934ad777fee92f52f9b92a5d3723661fb71a33f995ba5ae9ad';

export async function buildWorkbench(output, {aoyuArtFile = process.env.NOVA_HALL_AOYU_ART_FILE} = {}) {
  const website = join(checkout,websitePath);
  const require = createRequire(join(website,'package.json'));
  const lock = JSON.parse(await readFile(join(website,'package-lock.json'),'utf8'));
  const approvedBuilder = lock.packages['node_modules/esbuild'].version;
  const {build,version} = require('esbuild');
  assert.equal(version,approvedBuilder,'install the website lockfile before building the workbench');
  await mkdir(output,{mode:0o755});
  await build({
    stdin:{contents:await readFile(join(directory,'workbench-entry.tsx'),'utf8'),resolveDir:website,
      sourcefile:'nova-hall-workbench.tsx',loader:'tsx'},
    absWorkingDir:website,nodePaths:[join(website,'node_modules')],
    alias:{
      'next/link':join(directory,'workbench-link.tsx'),
      'next/image':join(directory,'workbench-image.tsx'),
    },
    plugins:[{name:'workbench-public-image',setup(plugin) {
      plugin.onResolve({filter:/^\/images\/fengqi-digital-immortals\.png$/},()=>
        ({path:join(website,'public','images','fengqi-digital-immortals.png')}));
    }}],
    loader:{'.png':'dataurl'},
    define:{'process.env.NODE_ENV':'"production"'},
    entryNames:'workbench',outdir:output,bundle:true,minify:true,format:'iife',jsx:'automatic',legalComments:'inline',
  });
  await Promise.all([
    copyText(join(website,'public','academy','pcm-recorder.js'),join(output,'pcm-recorder.js')),
    copyFile(join(website,'public','brand','official','v3','phoenix-nova-bilingual-b@2x.png'),join(output,'logo.png')),
  ]);
  if (aoyuArtFile) {
    const art = await readFile(aoyuArtFile);
    assert.equal(createHash('sha256').update(art).digest('hex'),aoyuArtDigest,'Aoyu artwork must match the approved Four Realms derivative');
    await writeFile(join(output,'aoyu-art.webp'),art,{flag:'wx'});
  }
  const assetFiles = [...workbenchAssetFiles, ...(aoyuArtFile ? ['aoyu-art.webp'] : [])];
  const hashes = Object.fromEntries(await Promise.all(assetFiles.map(async name =>
    [name,sha256(await readFile(join(output,name)))])));
  return {builder:version,hashes};
}

async function copyText(source, destination) {
  const text = (await readFile(source,'utf8')).replaceAll('\r\n','\n');
  await writeFile(destination,text,{flag:'wx'});
}

function git(...args) {
  return execFileSync('git',['-C',checkout,...args],{encoding:'utf8',maxBuffer:16*1024*1024}).trim();
}

function runtimeSource(path) {
  return (path.startsWith(component+'/core/') && !path.endsWith('.test.mjs') && path.endsWith('.mjs')) ||
    (path.startsWith(component+'/mail/') && /\/(?:smtp\.mjs|mail-address\.mjs|outbox\.mjs|package(?:-lock)?\.json)$/.test(path)) ||
    (path.startsWith(component+'/v5/') && ingressFiles.has(path.slice((component+'/v5/').length))) ||
    (path.startsWith(component+'/release/') && releaseRuntimeFiles.has(path.slice((component+'/release/').length))) ||
    path === component+'/serve-private-core.mjs' ||
    [teachingMigration,migrationManifest,migrationRunner].includes(path) ||
    path.startsWith('database/canonical/forward-candidates/academic-studio/runtime/') ||
    path.startsWith(`${websitePath}/lib/`) ||
    path.startsWith('askwise/askwise-learning-engine/src/lib/engine/');
}

async function buildRelease(expectedCommit,output) {
  assert.match(expectedCommit ?? '',/^[a-f0-9]{40}$/,'a full Git commit is required');
  assert.equal(git('rev-parse','HEAD'),expectedCommit,'checkout must match the requested Git commit');
  assert.equal(git('status','--porcelain','--untracked-files=no'),'','commit the modifications before building');
  await mkdir(output,{mode:0o755});
  const {builder,hashes} = await buildWorkbench(join(output,'workbench'));
  const sources = git('ls-tree','-r','--name-only',expectedCommit).split('\n').filter(runtimeSource);
  assert(sources.includes(component+'/serve-private-core.mjs') && sources.some(path=>path.endsWith('/run-v5.mjs')),
    'deployment entry points missing in the source commit');
  assert([teachingMigration,migrationManifest,migrationRunner].every(path=>sources.includes(path)),
    'formal teaching migration missing in the source commit');

  const archive = 'runtime-source.tar.gz';
  git('archive','--format=tar.gz',`--output=${join(output,archive)}`,expectedCommit,'--',...sources);
  const archiveSha = sha256(await readFile(join(output,archive)));
  const includedReleaseFiles = ['README.md','switch-release.sh','v5.example.json','core.gmail.example.json','canonical.example.json',
    'novahall-core.service','novahall-v5.service','novahall-core.nginx.conf','novahall-v5.nginx.conf',
    'novahall-gmail-forward.service','gmail-forward-ssh.example.conf'];
  for (const name of includedReleaseFiles) await copyText(join(directory,name),join(output,name));
  const teaching = JSON.parse(git('show',`${expectedCommit}:${migrationManifest}`));
  const manifest = {format:1,sourceCommit:expectedCommit,assetBuilder:`esbuild@${builder}`,archive,archiveSha,
    teachingMigration:{file:teachingMigration,sha256:teaching.migration.sha256},
    workbench:{directory:'workbench',hashes}};
  await writeFile(join(output,'release.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  const checks = [archive,'release.json',...includedReleaseFiles,...Object.keys(hashes).map(name=>`workbench/${name}`)];
  await writeFile(join(output,'SHA256SUMS'),(await Promise.all(checks.map(async name =>
    `${sha256(await readFile(join(output,name)))}  ${name}\n`))).join(''),{flag:'wx'});
  console.log(JSON.stringify({sourceCommit:expectedCommit,archiveSha,files:checks.length}));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [revision, output] = process.argv.slice(2);
  assert(output,'an empty output directory path is required');
  await buildRelease(revision,resolve(output));
}
