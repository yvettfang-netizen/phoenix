import assert from 'node:assert/strict';
import {mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import test from 'node:test';
import {createBrowserRoutes} from './browser-routes.mjs';

test('HTTPS workbench presentation follows the OIDC role without handling passwords',async () => {
  const scratch = await realpath(tmpdir());
  const assets = await mkdtemp(join(scratch,'nova-workbench-'));
  const origin = 'https://localhost:42420';
  try {
    await writeFile(join(assets,'workspace.html'), '<html lang="en"><title>Fixture</title><body>Workspace</body></html>');
    for (const name of ['preview.js','preview.css','logo.png','pcm-recorder.js']) {
      await writeFile(join(assets,name),'test asset');
    }
    const core = {async handleAuth(request) {
      assert.equal(request.url,`${origin}/core-pilot/session`);
      assert.equal(request.method,'GET');
      const cookie = request.headers.get('cookie');
      if (cookie === 'unavailable') return new Response(null,{status:503});
      return Response.json({user:cookie === 'teacher' ? {workspace:'teacher'} : null});
    }};
    const handle = createBrowserRoutes({origin,core,assetDirectory:assets});
    const send = (path,cookie,method = 'GET') => handle(new Request(origin + path,{method,
      headers:cookie ? {Cookie:cookie} : {}}));
    assert.equal(await send('/__pilot/login',undefined,'POST'),null);
    assert.equal((await send('/__pilot/teacher')).headers.get('location'),'/__pilot/login');
    assert.equal((await send('/__pilot/preview.js')).status,401);
    assert.equal((await send('/__pilot/student','teacher')).status,403);
    assert.equal((await send('/__pilot/teacher','unavailable')).status,503);
    const teacherWorkspace = await send('/__pilot/teacher','teacher');
    assert.equal(teacherWorkspace.status,200);
    assert.match(await teacherWorkspace.text(),/<title>Teacher Workspace · Nova Hall<\/title>/);
    assert.match(await (await send('/__pilot/zh/teacher','teacher')).text(),/lang="zh-Hans"/);
    assert.equal((await send('/__pilot/preview.js','teacher')).status,200);
  } finally {
    const owned = await realpath(assets);
    assert.equal(dirname(owned),scratch);
    assert.match(basename(owned),/^nova-workbench-[a-zA-Z0-9]+$/);
    await rm(owned,{recursive:true});
  }
});
