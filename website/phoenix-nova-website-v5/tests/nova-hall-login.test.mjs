import assert from "node:assert/strict";
import test from "node:test";
import { AOYU_WORLD_ART, approvedAoyuArtEnabled } from "../lib/nova-hall-art.ts";
import { novaHallLoginHref } from "../lib/nova-hall-login.ts";

const official = "https://phoenixnova.com.cn";
const uat = "https://uat.phoenixnova.com.cn";

test("the existing login path is localized and scoped to an explicitly configured Phoenix origin", () => {
  for (const locale of ["zh", "en"]) {
    assert.equal(novaHallLoginHref(locale, official, official), `${official}/__pilot/${locale}/login`);
    assert.equal(novaHallLoginHref(locale, uat, uat), `${uat}/__pilot/${locale}/login`);
    assert.equal(novaHallLoginHref(locale, uat, official), undefined);
    assert.equal(novaHallLoginHref(locale, uat, null), undefined);
    for (const origin of [undefined, "", "http://phoenixnova.com.cn", official + "/", official + "/?next=x",
      official + "@example.test", "https://phoenixnova.com.cn.example.test", "//phoenixnova.com.cn"]) {
      assert.equal(novaHallLoginHref(locale, origin, null), undefined);
    }
  }
});

test("an unconfigured, missing or mismatched Aoyu derivative keeps the text placeholder", async () => {
  const flags = { FOUR_REALMS_V21_ENABLED: "1", FOUR_REALMS_V21_APPROVED_ART: "1" };
  assert.equal(await approvedAoyuArtEnabled({}), false);
  assert.equal(await approvedAoyuArtEnabled(flags), false);
  for (const status of [200, 404]) {
    const assets = { ASSETS: { async fetch(request) {
      assert.equal(new URL(request.url).pathname, AOYU_WORLD_ART);
      return new Response("unverified fixture artwork", { status });
    } } };
    assert.equal(await approvedAoyuArtEnabled(assets), false);
    assert.equal(await approvedAoyuArtEnabled({ ...flags, ...assets }), false);
  }
});
