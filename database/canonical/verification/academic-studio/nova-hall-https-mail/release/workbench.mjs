import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import {join} from 'node:path';

const routes = new Map([
  ['/__pilot/assets/workbench.js', ['workbench.js', 'text/javascript; charset=utf-8']],
  ['/__pilot/assets/workbench.css', ['workbench.css', 'text/css; charset=utf-8']],
  ['/brand/official/v3/phoenix-nova-bilingual-b@2x.png', ['logo.png', 'image/png']],
  ['/academy/pcm-recorder.js', ['pcm-recorder.js', 'text/javascript; charset=utf-8']],
]);
const aoyuRoute = ['/__pilot/assets/askwise-world.webp', ['aoyu-art.webp', 'image/webp']];
const labels = {
  zh:{teacher:'教师工作台',student:'学生学习空间',guardian:'家长成长中心',signOut:'退出登录'},
  en:{teacher:'Teacher Workspace',student:'Student Learning Space',guardian:'Guardian Growth Centre',signOut:'Sign out'},
};

export const workbenchAssetFiles = [...routes.values()].map(([name]) => name);
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export async function loadReleaseWorkbench({directory, hashes}) {
  const hasAoyuArt = Object.hasOwn(hashes ?? {}, 'aoyu-art.webp');
  const expectedFiles = [...workbenchAssetFiles, ...(hasAoyuArt ? ['aoyu-art.webp'] : [])];
  assert.deepEqual(Object.keys(hashes ?? {}).sort(), expectedFiles.sort(), 'workbench manifest has unexpected assets');
  const configuredRoutes = new Map(routes);
  if (hasAoyuArt) configuredRoutes.set(...aoyuRoute);
  const assets = new Map();
  for (const [path,[name,type]] of configuredRoutes) {
    const file = join(directory,name);
    const stat = await lstat(file);
    assert(stat.isFile() && stat.size > 0 && stat.size <= 12*1024*1024, 'invalid workbench asset');
    const body = await readFile(file);
    assert.equal(sha256(body),hashes[name],`workbench checksum mismatch for ${name}`);
    assets.set(path,{body,type});
  }
  return {
    render({workspace,locale,cat4Enabled=false}) {
      assert(['zh','en'].includes(locale) && ['teacher','student','guardian'].includes(workspace), 'unknown workbench role or locale');
      const lang = locale === 'zh' ? 'zh-Hans' : 'en';
      const copy = labels[locale];
      return new Response(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${copy[workspace]} · Nova Hall</title>
        <link rel="stylesheet" href="/__pilot/assets/workbench.css"></head><body>
        <header style="display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:1rem">
        <strong>${copy[workspace]}</strong><nav><a href="/__pilot/${locale==='zh'?'en':'zh'}/${workspace}">${locale==='zh'?'English':'简体中文'}</a>
        <form method="post" action="/__pilot/logout"><button type="submit">${copy.signOut}</button></form></nav></header>
        <main id="nova-hall-workspace" data-locale="${locale}" data-workspace="${workspace}"${workspace==='student' && cat4Enabled ? ' data-cat4-enabled="true"' : ''}${workspace==='student' && cat4Enabled && hasAoyuArt ? ' data-aoyu-art-enabled="true"' : ''}></main>
        <script defer src="/__pilot/assets/workbench.js"></script></body></html>`,
      {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
    },
    asset(path) {
      const asset = assets.get(path);
      if (!asset) return null;
      return new Response(asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':'private, no-store'}});
    },
  };
}
