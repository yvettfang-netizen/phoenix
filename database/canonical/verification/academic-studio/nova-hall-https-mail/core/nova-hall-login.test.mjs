import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {novaHallSignIn} from './nova-hall-login.mjs';
import {validateLoginAoyuArt} from './server.mjs';

const defaults = {authorizePath:'/canonical-identity/authorize',requestToken:'synthetic-request'};

test('the branded form uses the existing authorization action and provides native email sign-in', () => {
  const {body,csp} = novaHallSignIn({...defaults,locale:'en',registrationHref:'/canonical-identity/register',
    recoveryHref:'/canonical-identity/forgot',brandImage:'/canonical-identity/assets/phoenix-nova.png',
    formRedirectOrigin:'https://localhost:8449'});
  assert.equal((body.match(/<form\b/g) ?? []).length,1);
  assert.match(body,/<form method="post" action="\/canonical-identity\/authorize"/);
  assert.match(body,/<input type="hidden" name="request" value="synthetic-request">/);
  assert.match(body,/<input type="hidden" name="role" id="login-role" value="guardian">/);
  assert.match(body,/<input type="hidden" name="ui_locale" id="login-locale" value="en">/);
  assert.match(body,/<input id="identifier" name="identifier" type="email" inputmode="email"\s+autocomplete="username"/);
  assert.match(body,/<input id="password" name="password" type="password" autocomplete="current-password"/);
  assert.match(body,/href="\/canonical-identity\/forgot\?role=guardian&amp;locale=en"/);
  assert.match(body,/href="\/canonical-identity\/register"/);
  assert.match(body,/src="\/canonical-identity\/assets\/phoenix-nova.png" alt="Phoenix Nova"/);
  assert.match(body,/data-aoyu-placeholder/);
  assert.match(csp,/form-action 'self' https:\/\/localhost:8449;/);
  assert.doesNotMatch(csp,/unsafe-inline/);
  for (const [tag,resource] of [['style','style-src'], ['script','script-src']]) {
    const text = body.split('<'+tag+'>')[1].split('</'+tag+'>')[0];
    const hash = createHash('sha256').update(text).digest('base64');
    assert(csp.includes(resource+" 'sha256-"+hash+"'"));
  }
});

test('a localized Student ID view preserves role and renders only available actions', () => {
  const {body} = novaHallSignIn({...defaults,role:'student',recoveryHref:'/canonical-identity/forgot',
    message:'<img src=x onerror=alert(1)>',retryAfter:19});
  assert.match(body,/<html lang="zh-CN">/);
  assert.match(body,/启明堂 Nova Hall/);
  assert.match(body,/欢迎来到启明堂/);
  assert.match(body,/在问思洲，开启你的学习与思考之旅。/);
  assert.match(body,/每天一点探索，让思考慢慢成长。/);
  assert.match(body,/aria-labelledby="login-tab-student"/);
  assert.match(body,/id="identifier" name="identifier" type="text"/);
  assert.match(body,/href="\/canonical-identity\/forgot\?role=student&amp;locale=zh"/);
  assert.match(body,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(body,/约 19 秒后重试/);
  assert.doesNotMatch(body,/<img src=x|\/canonical-identity\/register|微信登录/);
});

test('the approved Aoyu derivative is optional and uses the Core same-origin asset route', () => {
  const {body} = novaHallSignIn({...defaults,aoyuImage:'/canonical-identity/assets/askwise-world.webp'});
  assert.match(body,/<img class="companion-image" data-official-art src="\/canonical-identity\/assets\/askwise-world\.webp" alt="">/);
  assert.doesNotMatch(body,/data-aoyu-placeholder/);
});

test('Core rejects an unverified Aoyu image instead of serving an approximate replacement', () => {
  assert.throws(() => validateLoginAoyuArt(Buffer.from('unverified art')),/approved Four Realms derivative/);
});

test('configuration rejects foreign and ambiguous resource destinations', () => {
  for (const value of ['https://example.invalid/logo.png','//example.invalid/logo.png','/\\example.invalid/logo.png',
    '/brand/logo.png#section','/\n/evil.example']) {
    assert.throws(() => novaHallSignIn({...defaults,brandImage:value}),/same-origin path/);
  }
  for (const value of ['http://localhost:8444','https://localhost:8444/callback','https://name@localhost:8444']) {
    assert.throws(() => novaHallSignIn({...defaults,formRedirectOrigin:value}),/HTTPS callback origin/);
  }
});
