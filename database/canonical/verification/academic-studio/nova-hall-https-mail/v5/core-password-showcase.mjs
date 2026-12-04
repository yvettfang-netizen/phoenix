import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extname, join} from 'node:path';

export const chineseShowcase = '/zh/education/academy';
export const englishShowcase = '/en/education/academy';
export const chineseLogin = '/__pilot/login';
export const englishLogin = '/__pilot/en/login';

const headerLogin = /<a\b[^>]*\bdata-nova-hall-login="true"[^>]*>[\s\S]*?<\/a>/;
const roleLinks = /(<li data-nova-hall-role="(?:teacher|student|guardian)">)<strong>([^<]+)<\/strong><span>[^<]+<\/span>(<\/li>)/g;
const staticAsset = /^\/(?:_next\/static\/(?:css|media)\/[A-Za-z0-9_-]+\.(?:css|woff2)|images\/education-v3\/nova-hall-showcase\.webp|brand\/official\/v3\/phoenix-nova-bilingual-b@2x\.png)$/;
const assetTypes = {'.css':'text/css; charset=utf-8', '.woff2':'font/woff2', '.png':'image/png', '.webp':'image/webp'};

function localize(html, login, label) {
  assert(!/<script\b|<form\b/i.test(html), 'preview snapshot must contain only display markup');
  assert(headerLogin.test(html), 'Nova Hall snapshot missing its login link');
  assert.equal([...html.matchAll(roleLinks)].length, 3, 'Nova Hall snapshot missing a role link');
  return html.replace(headerLogin, link => link.replace(/href="[^"]+"/, 'href="' + login + '"')
    .replace(/<small>[^<]+<\/small>/, '<small>' + label + '</small>'))
    .replace(roleLinks, (_, start, role, end) =>
      start + '<strong><a href="' + login + '">' + role + '</a></strong><span>' + label + '</span>' + end);
}

export function showSignedInWorkspace(html, language, workspace) {
  assert(/^\/__pilot\/(?:teacher|student|guardian)$/.test(workspace));
  const label = language === 'en'
    ? {workbench:'Open workspace', signOut:'Sign out'}
    : {workbench:'进入工作台', signOut:'退出登录'};
  return html.replace(headerLogin, link => link.replace(/href="[^"]+"/, 'href="' + workspace + '"')
    .replace('data-nova-hall-login="true"', 'data-nova-hall-workbench="true"')
    .replace(/<span>[^<]+<\/span><small>[^<]+<\/small>/, '<span>' + label.workbench + '</span>') +
    '<form method="post" action="/__pilot/logout" data-nova-hall-signout="true">' +
    '<button type="submit">' + label.signOut + '</button></form>');
}

/** Read the captured public showcase and connect only the isolated fixture's login. */
export function loadCorePasswordShowcase(directory) {
  const pages = new Map([
    [chineseShowcase, localize(readFileSync(join(directory, 'zh.html'), 'utf8'), chineseLogin, '合成测试')],
    [englishShowcase, localize(readFileSync(join(directory, 'en.html'), 'utf8'), englishLogin, 'Synthetic test')],
  ]);
  return function lookup(path) {
    if (pages.has(path)) return {body:pages.get(path), type:'text/html; charset=utf-8',
      language:path === englishShowcase ? 'en' : 'zh'};
    if (!staticAsset.test(path)) return null;
    try {
      return {body:readFileSync(join(directory, path.slice(1))), type:assetTypes[extname(path)]};
    } catch (error) {
      if (error?.code === 'ENOENT') return null;
      throw error;
    }
  };
}
