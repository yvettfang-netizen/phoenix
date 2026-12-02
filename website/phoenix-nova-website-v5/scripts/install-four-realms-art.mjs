import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, readFile, readdir, mkdir, copyFile, realpath } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Only reviewed world art; never stage images, Founder reviews, or private records.
export const assets = Object.freeze({
  'nexus-world.webp': '52587195267794dd5ef0d87a237df9ade207d5445b5fb8103335525980115f69',
  'askwise-world.webp': '86c06e599fe33d934ad777fee92f52f9b92a5d3723661fb71a33f995ba5ae9ad',
  'qilin.webp': '063f8c6b99c1d64d0e11d9fb7a48f572aad40910983bb64535c3c231a79a5618',
});
const hash = data => createHash('sha256').update(data).digest('hex');
const subdir = 'public/images/four-realms-v21';
async function statOrNull(path) {
  try { return await lstat(path); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
async function directoryChain(root, segments, allowMissing) {
  let current = root;
  for (const segment of segments) {
    current = join(current, segment);
    const info = await statOrNull(current);
    if (!info && allowMissing) continue;
    if (!info || !info.isDirectory() || info.isSymbolicLink()) throw Error('Invalid asset directory: '+segment);
  }
  return current;
}
async function verifiedFile(path, expected) {
  const info = await statOrNull(path);
  if (!info || !info.isFile() || info.isSymbolicLink()) throw Error('Missing or unsafe asset: '+path.split('/').pop());
  const bytes = await readFile(path);
  if (bytes.subarray(0,4).toString() !== 'RIFF' || bytes.subarray(8,12).toString() !== 'WEBP' || hash(bytes) !== expected) throw Error('Asset mismatch: '+path.split('/').pop());
  return bytes.length;
}
export async function installWorldArt({sourceRoot, siteRoot, apply = false, approvedPrivatePreview = false}) {
  if (!sourceRoot || !siteRoot) throw Error('Both sourceRoot and siteRoot are required');
  if (apply && !approvedPrivatePreview) throw Error('Explicit approval for private preview installation required');
  const source = await realpath(resolve(sourceRoot));
  const site = await realpath(resolve(siteRoot));
  const pkg = JSON.parse(await readFile(join(site,'package.json'),'utf8'));
  if (pkg.name !== 'phoenix-nova-website-v5') throw Error('Not the V5 website root');
  const segments = subdir.split('/');
  const from = await directoryChain(source,segments,false);
  const to = await directoryChain(site,segments,true);
  const existing = await statOrNull(to);
  if (existing) {
    for (const name of await readdir(to)) if (!Object.hasOwn(assets,name)) throw Error('Unexpected file in world-art destination: '+name);
  }
  const checks = [];
  for (const [name, sha256] of Object.entries(assets)) {
    const size = await verifiedFile(join(from,name),sha256);
    const target = join(to,name);
    const present = await statOrNull(target);
    if (present) await verifiedFile(target,sha256);
    checks.push({file:subdir+'/'+name,sha256,bytes:size,existing:!!present});
  }
  if (apply) {
    await mkdir(to,{recursive:true});
    await directoryChain(site,segments,false);
    for (const entry of checks) {
      const name = entry.file.split('/').pop();
      if (!entry.existing) await copyFile(join(from,name),join(to,name),constants.COPYFILE_EXCL);
      await verifiedFile(join(to,name),entry.sha256);
    }
  }
  return {status:apply?'INSTALLED_PRIVATE_PREVIEW':'VERIFIED_DRY_RUN',files:checks,peak:'ORIGINAL_SOURCE_REQUIRED',releaseApproved:false};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const value = name => {const i=args.indexOf(name);return i<0?undefined:args[i+1];};
  try { console.log(JSON.stringify(await installWorldArt({sourceRoot:value('--source'),siteRoot:value('--site-root'),apply:args.includes('--apply'),approvedPrivatePreview:args.includes('--approved-private-preview')}),null,2)); }
  catch (error) { console.error(error.message); process.exitCode=1; }
}
