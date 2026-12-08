import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  explainMetaConnectError,
  isMetaAccountDisabledError,
  isMetaTokenExpiredError,
  META_ACCOUNT_DISABLED_HELP,
  META_APP_DEVELOPMENT_HELP,
  META_TOKEN_EXPIRED_HELP,
} from "./meta-connect-error.ts";
import {
  FERNORA_META_APP_ICON_UPLOAD_URL,
  FERNORA_META_APP_ID,
  FERNORA_META_APP_NAME,
  FERNORA_META_WAIT_ENDED_ON,
} from "./meta-app.ts";
import {
  clampMetaDailyBudget,
  dailyBudgetToMinor,
  META_ADS_CREATIVE_ID,
  META_ADS_DAILY_BUDGET_DEFAULT,
  META_ADS_DAILY_BUDGET_MAX,
  META_ADS_DAILY_BUDGET_MIN,
  META_ADS_COUNTRIES,
  META_ADS_IMAGE_URL,
  META_ADS_LANDING_URL,
  META_ADS_OBJECTIVE,
  META_ADS_OPTIMIZATION_GOAL,
  META_ADS_SHOP_URL,
  META_ADS_VIDEO_ID,
  metaAdSetRegulation,
  metaAdStorySpec,
  metaAdTargeting,
  metaPixelSnippet,
  metaPurchasePayload,
  metaPurchasePromotedObject,
  normalizeAdAccountId,
  normalizePixelId,
  pickMetaIds,
  withMetaPixelInTheme,
} from "./meta-budget.ts";
import {
  ETSY_CPC_ADS_ENABLED,
  ETSY_CPC_WAIT_DAYS_LEFT,
  ETSY_CPC_WAIT_NOTED_ON,
  ETSY_OFFSITE_ADS_ENABLED,
  ETSY_OFFSITE_OPTED_OUT_ON,
  listingAdsRate,
} from "./money.ts";

test("Meta daily budget stays on a low cap", () => {
  assert.equal(clampMetaDailyBudget(5), META_ADS_DAILY_BUDGET_DEFAULT);
  assert.equal(clampMetaDailyBudget(1), META_ADS_DAILY_BUDGET_MIN);
  assert.equal(clampMetaDailyBudget(99), META_ADS_DAILY_BUDGET_MAX);
  assert.equal(dailyBudgetToMinor(5), 500);
  assert.equal(META_ADS_SHOP_URL, "https://fernora.nz");
  assert.equal(
    META_ADS_LANDING_URL,
    "https://fernora.nz/products/merry-christmas-santa-graphic-t-shirt",
  );
});

test("Etsy Offsite Ads stay opted out and CPC Ads are not activated", () => {
  assert.equal(ETSY_OFFSITE_ADS_ENABLED, false);
  assert.equal(ETSY_CPC_ADS_ENABLED, false);
  assert.equal(ETSY_OFFSITE_OPTED_OUT_ON, "19 September 2026");
  assert.equal(ETSY_CPC_WAIT_DAYS_LEFT, 6);
  assert.equal(ETSY_CPC_WAIT_NOTED_ON, "20 September 2026");
  assert.equal(listingAdsRate(), 0);
});

test("ad account and pixel IDs normalize", () => {
  assert.equal(normalizeAdAccountId("act_123"), "act_123");
  assert.equal(normalizeAdAccountId("123"), "act_123");
  assert.equal(normalizePixelId(" 998877 "), "998877");
  assert.equal(normalizePixelId("abc"), "");
});

test("theme pixel snippet inits the Pixel and can be replaced", () => {
  const first = metaPixelSnippet("111");
  assert.match(first, /fernora-meta-pixel/);
  assert.match(first, /fbq\('init', "111"\)/);
  assert.doesNotMatch(first, /Gelato/);
  const injected = withMetaPixelInTheme("<html><head></head></html>", "111");
  assert.match(injected, /fbq\('init', "111"\)/);
  const replaced = withMetaPixelInTheme(injected, "222");
  assert.match(replaced, /fbq\('init', "222"\)/);
  assert.doesNotMatch(replaced, /"111"/);
});

test("disabled Facebook logins get a Pressroom-safe Meta error", () => {
  assert.equal(explainMetaConnectError("We've disabled your account", 190, 459), META_ACCOUNT_DISABLED_HELP);
  assert.equal(isMetaAccountDisabledError("Community Standards on account integrity"), true);
  assert.match(META_ACCOUNT_DISABLED_HELP, /same email cannot open Business Suite/i);
  assert.equal(explainMetaConnectError("Invalid OAuth access token"), "Invalid OAuth access token");
  assert.equal(isMetaAccountDisabledError("Invalid OAuth access token"), false);
});

test("expired Graph Explorer tokens ask for a Fernora Pressroom refresh", () => {
  const expired =
    "Error validating access token: Session has expired on Saturday, 19-Sep-26 03:00:00 PDT.";
  assert.equal(isMetaTokenExpiredError(expired, 190, 463), true);
  assert.equal(explainMetaConnectError(expired, 190, 463), META_TOKEN_EXPIRED_HELP);
  assert.match(META_TOKEN_EXPIRED_HELP, new RegExp(FERNORA_META_APP_ID));
  assert.match(META_TOKEN_EXPIRED_HELP, /Generate a new User Token/i);
  assert.equal(isMetaAccountDisabledError(expired, 190, 463), false);
});

test("development-mode Page ads get a Pressroom-safe Meta error", () => {
  const raw = "Ads creative post was created by an app that is in development mode. It must be in public to create this ad.";
  assert.equal(explainMetaConnectError(raw), META_APP_DEVELOPMENT_HELP);
  assert.match(META_APP_DEVELOPMENT_HELP, /switch the app to Live/);
  assert.match(META_APP_DEVELOPMENT_HELP, /fernora.nz\/policies\/privacy-policy/);
  assert.match(META_APP_DEVELOPMENT_HELP, /fernora.nz\/pages\/data-deletion/);
  assert.match(META_APP_DEVELOPMENT_HELP, /Do not Go live/);
});

test("campaign create keeps a hard ad-set cap and does not share budget", () => {
  const source = readFileSync(new URL("./meta-ads.ts", import.meta.url), "utf8");
  assert.match(source, /is_adset_budget_sharing_enabled: false/);
  assert.doesNotMatch(source, /is_adset_budget_sharing_enabled: true/);
});

test("Ads page uses the existing Fernora Pressroom app after the 48-hour wait", () => {
  const page = readFileSync(new URL("../app/ads/page.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("./meta-app.ts", import.meta.url), "utf8");
  assert.match(app, new RegExp(FERNORA_META_APP_ID));
  assert.match(app, new RegExp(FERNORA_META_APP_NAME));
  assert.match(app, new RegExp(FERNORA_META_WAIT_ENDED_ON));
  assert.match(page, /FERNORA_META_APP_ID/);
  assert.match(page, /FERNORA_META_WAIT_ENDED_ON/);
  assert.match(page, /instagram_basic/);
  assert.match(page, /Instagram professional ID/);
  assert.match(page, /Do not click/);
  assert.match(page, /switch the app to/i);
  assert.match(page, /FERNORA_META_DATA_DELETION_URL/);
  assert.match(page, /FERNORA_META_APP_ICON_PATH/);
  assert.match(page, /FERNORA_META_APP_ICON_UPLOAD_URL/);
  assert.match(page, /Fernora-Pressroom-app-icon-1024\.png/);
  assert.match(FERNORA_META_APP_ICON_UPLOAD_URL, /raw\.githubusercontent\.com/);
  assert.doesNotMatch(FERNORA_META_APP_ICON_UPLOAD_URL, /trycloudflare/);
  assert.doesNotMatch(page, /Create app/);
  assert.doesNotMatch(page, /\bGelato\b/);
});

test("pickMetaIds keeps saved Fernora IDs and fills Instagram from the Page", () => {
  const picked = pickMetaIds(
    {
      adAccounts: [{ id: "act_999" }],
      pages: [{ id: "page_other", name: "Other" }, { id: "page_fernora", name: "Fernora", instagramUserId: "ig_1" }],
      pixels: [{ id: "px_2" }],
    },
    { adAccountId: "act_1081027171182996", pageId: "page_fernora", pixelId: "1435089141828956" },
  );
  assert.equal(picked.adAccountId, "act_1081027171182996");
  assert.equal(picked.pageId, "page_fernora");
  assert.equal(picked.pixelId, "1435089141828956");
  assert.equal(picked.instagramUserId, "ig_1");
});

test("ad creative uses the Santa shirt video and the four delivery countries", () => {
  const story = metaAdStorySpec({ pageId: "123", instagramUserId: "ig_9" });
  const video = story.video_data as {
    video_id?: string;
    image_url?: string;
    title?: string;
    message?: string;
    call_to_action?: { type?: string; value?: { link?: string } };
  };
  assert.equal(video.video_id, META_ADS_VIDEO_ID);
  assert.equal(META_ADS_VIDEO_ID, "1477329673758990");
  assert.equal(META_ADS_CREATIVE_ID, "1702936401536766");
  assert.equal(video.image_url, META_ADS_IMAGE_URL);
  assert.equal(video.call_to_action?.type, "SHOP_NOW");
  assert.equal(video.call_to_action?.value?.link, META_ADS_LANDING_URL);
  assert.equal(video.title, "Merry Christmas Santa Graphic T-Shirt");
  assert.equal(video.message, "Merry Christmas Santa Graphic T-Shirt.");
  assert.equal(story.link_data, undefined);
  assert.equal(
    META_ADS_IMAGE_URL,
    "https://fernora.nz/cdn/shop/files/20261206080509-1f1f14bc-12d7-6494-b83f-0ae2190d5586.png",
  );
  assert.equal(story.instagram_user_id, "ig_9");
  assert.equal(metaAdStorySpec({ pageId: "123" }).instagram_user_id, undefined);
  const targeting = metaAdTargeting();
  assert.deepEqual(targeting.publisher_platforms, ["facebook", "instagram"]);
  assert.deepEqual(targeting.facebook_positions, ["feed", "facebook_reels"]);
  assert.deepEqual(targeting.instagram_positions, ["stream", "reels"]);
  assert.equal(targeting.targeting_automation.advantage_audience, 0);
  assert.equal(targeting.age_min, 25);
  assert.equal(targeting.age_max, 65);
  assert.deepEqual(targeting.geo_locations.countries, ["AU", "CA", "US", "NZ"]);
  assert.deepEqual(META_ADS_COUNTRIES, ["AU", "CA", "US", "NZ"]);
  assert.equal(META_ADS_OBJECTIVE, "OUTCOME_SALES");
  assert.equal(META_ADS_OPTIMIZATION_GOAL, "OFFSITE_CONVERSIONS");
  assert.deepEqual(metaPurchasePromotedObject("1435089141828956"), {
    pixel_id: "1435089141828956",
    custom_event_type: "PURCHASE",
  });
  const source = readFileSync(new URL("./meta-ads.ts", import.meta.url), "utf8");
  const budget = readFileSync(new URL("./meta-budget.ts", import.meta.url), "utf8");
  assert.match(source, /Merry Christmas Santa Graphic T-Shirt/);
  assert.doesNotMatch(source, /Fern Star|travel bag/i);
  assert.doesNotMatch(budget, /Fern Star|travel bag/i);
  assert.match(source, /metaAdStorySpec/);
  assert.match(source, /metaAdTargeting/);
  assert.match(source, /creativeImageUrl === META_ADS_VIDEO_ID/);
  assert.match(source, /META_ADS_CREATIVE_ID/);
  assert.match(source, /metaPurchasePromotedObject/);
  assert.match(source, /META_ADS_OBJECTIVE/);
  assert.match(source, /META_ADS_OPTIMIZATION_GOAL/);
  assert.match(source, /creative: \{ creative_id: creativeId \}/);
  assert.match(source, /metaAdSetRegulation\(\)/);
  assert.doesNotMatch(source, /OUTCOME_TRAFFIC/);
  assert.doesNotMatch(source, /LINK_CLICKS/);
  assert.doesNotMatch(budget, /OUTCOME_TRAFFIC/);
  assert.doesNotMatch(budget, /LINK_CLICKS/);
  assert.doesNotMatch(budget, /GELATO_COUNTRY_CODES/);
  assert.match(budget, /act_1406796214350184/);
  assert.equal(metaAdSetRegulation().dsa_beneficiary, "Fernora");
  assert.equal(metaAdSetRegulation().dsa_payor, "Fernora");
  assert.deepEqual(metaAdSetRegulation().regional_regulated_categories, ["SINGAPORE_UNIVERSAL"]);
  assert.doesNotMatch(source, /advantage_audience: 1/);
  const privacy = readFileSync(new URL("./shop-policies.ts", import.meta.url), "utf8");
  assert.match(privacy, /Meta Pixel on fernora\.nz/);
  assert.doesNotMatch(privacy, /add analytics later/);
});

test("CAPI purchase hashes email and keeps the shop URL", () => {
  const payload = metaPurchasePayload({
    eventId: "ord_1",
    email: "Buyer@FERNORA.NZ",
    value: 61,
    currency: "NZD",
    eventTime: 1700000000,
  });
  assert.equal(payload.data[0].event_name, "Purchase");
  assert.equal(payload.data[0].event_source_url, "https://fernora.nz");
  assert.equal(payload.data[0].custom_data.value, 61);
  assert.equal(payload.data[0].user_data.em?.[0]?.length, 64);
  assert.notEqual(payload.data[0].user_data.em?.[0], "Buyer@FERNORA.NZ");
});
