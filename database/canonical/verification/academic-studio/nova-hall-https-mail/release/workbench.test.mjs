import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {loadReleaseWorkbench,sha256,workbenchAssetFiles} from './workbench.mjs';

async function fixture(t, withAoyu = false) {
  const directory = await mkdtemp(join(tmpdir(),'nova-workbench-aoyu-'));
  t.after(() => rm(directory,{recursive:true,force:true}));
  const hashes = {};
  for (const name of [...workbenchAssetFiles,...(withAoyu ? ['aoyu-art.webp'] : [])]) {
    const body = Buffer.from(`fixture:${name}`);
    await writeFile(join(directory,name),body);
    hashes[name] = sha256(body);
  }
  return {directory,hashes};
}

test('Aoyu student companion stays off without an approved private asset', async t => {
  const workbench = await loadReleaseWorkbench(await fixture(t));
  const response = workbench.render({workspace:'student',locale:'zh',cat4Enabled:true});
  const html = await response.text();
  assert.doesNotMatch(html,/data-aoyu-art-enabled/);
  assert.equal(workbench.asset('/__pilot/assets/askwise-world.webp'),null);
});

test('Aoyu student companion is enabled only when the verified private asset is in the release manifest', async t => {
  const workbench = await loadReleaseWorkbench(await fixture(t,true));
  const response = workbench.render({workspace:'student',locale:'zh',cat4Enabled:true});
  assert.match(await response.text(),/data-aoyu-art-enabled="true"/);
  assert.doesNotMatch(await workbench.render({workspace:'student',locale:'zh',cat4Enabled:false}).text(),/data-aoyu-art-enabled/);
  assert.doesNotMatch(await workbench.render({workspace:'teacher',locale:'zh'}).text(),/data-aoyu-art-enabled/);
  const art = workbench.asset('/__pilot/assets/askwise-world.webp');
  assert.equal(art.headers.get('content-type'),'image/webp');
  assert.equal(art.headers.get('cache-control'),'private, no-store');
  assert.equal(await art.text(),'fixture:aoyu-art.webp');
  assert.equal(workbench.asset('/__pilot/assets/askwise-world.webp?x=1'),null);
});
