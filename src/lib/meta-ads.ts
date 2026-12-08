import { getCredentials } from "@/lib/credentials";
import { getShop, updateShop } from "@/lib/store";
import type { MetaAdsCampaign } from "@/lib/types";
import { explainMetaConnectError, isMetaAppDevelopmentError } from "@/lib/meta-connect-error";
import {
  clampMetaDailyBudget,
  dailyBudgetToMinor,
  META_ADS_AD_NAME,
  META_ADS_ADSET_NAME,
  META_ADS_BILLING_EVENT,
  META_ADS_BLOCKED_ACCOUNT_ID,
  META_ADS_CAMPAIGN_NAME,
  META_ADS_CREATIVE_ID,
  META_ADS_DAILY_BUDGET_DEFAULT,
  META_ADS_LANDING_URL,
  META_ADS_OBJECTIVE,
  META_ADS_OPTIMIZATION_GOAL,
  META_ADS_VIDEO_ID,
  metaAdSetRegulation,
  metaAdStorySpec,
  metaAdTargeting,
  metaPurchasePayload,
  metaPurchasePromotedObject,
  normalizeAdAccountId,
  normalizePixelId,
  type MetaGraphAssets,
} from "@/lib/meta-budget";

export {
  clampMetaDailyBudget,
  dailyBudgetToMinor,
  META_ADS_AD_NAME,
  META_ADS_ADSET_NAME,
  META_ADS_BILLING_EVENT,
  META_ADS_BLOCKED_ACCOUNT_ID,
  META_ADS_CAMPAIGN_NAME,
  META_ADS_CREATIVE_ID,
  META_ADS_DAILY_BUDGET_DEFAULT,
  META_ADS_DAILY_BUDGET_MAX,
  META_ADS_DAILY_BUDGET_MIN,
  META_ADS_LANDING_URL,
  META_ADS_OBJECTIVE,
  META_ADS_OPTIMIZATION_GOAL,
  META_ADS_VIDEO_ID,
  metaPixelSnippet,
  metaPurchasePayload,
  metaPurchasePromotedObject,
  normalizeAdAccountId,
  normalizePixelId,
  pickMetaIds,
  withMetaPixelInTheme,
} from "@/lib/meta-budget";
export {
  explainMetaConnectError,
  isMetaAccountDisabledError,
  isMetaTokenExpiredError,
  META_ACCOUNT_DISABLED_HELP,
  META_APP_DEVELOPMENT_HELP,
  META_TOKEN_EXPIRED_HELP,
} from "@/lib/meta-connect-error";

const GRAPH = "https://graph.facebook.com/v21.0";

type GraphError = {
  error?: {
    message?: string;
    error_user_msg?: string;
    error_user_title?: string;
    code?: number;
    error_subcode?: number;
  };
};

async function graph<T>(
  path: string,
  init?: { method?: string; search?: Record<string, string>; body?: Record<string, unknown>; token?: string },
) {
  const creds = await getCredentials();
  const token = init?.token || creds.meta?.accessToken;
  if (!token) throw new Error("Save a Meta access token on Ads first");
  const url = new URL(`${GRAPH}${path.startsWith("/") ? path : `/${path}`}`);
  url.searchParams.set("access_token", token);
  for (const [key, value] of Object.entries(init?.search || {})) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method: init?.method || "GET",
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const json = (await response.json().catch(() => ({}))) as T & GraphError;
  if (!response.ok || json.error) {
    throw new Error(
      explainMetaConnectError(
        json.error?.error_user_msg || json.error?.error_user_title || json.error?.message,
        json.error?.code,
        json.error?.error_subcode,
      ) || `Meta API ${response.status}`,
    );
  }
  return json as T;
}

export type { MetaGraphAssets, MetaGraphPage } from "@/lib/meta-budget";

export async function discoverMetaAssets(token?: string): Promise<MetaGraphAssets> {
  const me = await graph<{ id: string; name?: string }>("/me", { token, search: { fields: "id,name" } });
  const accounts = await graph<{
    data?: Array<{ id: string; name?: string; currency?: string; account_status?: number }>;
  }>("/me/adaccounts", {
    token,
    search: { fields: "id,name,account_id,currency,account_status", limit: "25" },
  });
  const pages = await graph<{
    data?: Array<{ id: string; name?: string; instagram_business_account?: { id: string } }>;
  }>("/me/accounts", {
    token,
    search: { fields: "id,name,instagram_business_account", limit: "25" },
  });
  const creds = await getCredentials();
  const prefer = normalizeAdAccountId(creds.meta?.adAccountId) || accounts.data?.[0]?.id || "";
  let pixels: Array<{ id: string; name?: string }> = [];
  if (prefer) {
    const listed = await graph<{ data?: Array<{ id: string; name?: string }> }>(`/${prefer}/adspixels`, {
      token,
      search: { fields: "id,name" },
    });
    pixels = listed.data || [];
  }
  return {
    user: me.name || me.id,
    adAccounts: accounts.data || [],
    pages: (pages.data || []).map((page) => ({
      id: page.id,
      name: page.name,
      instagramUserId: page.instagram_business_account?.id,
    })),
    pixels,
  };
}

export async function pingMetaAds() {
  const creds = await getCredentials();
  const accountId = normalizeAdAccountId(creds.meta?.adAccountId);
  if (!creds.meta?.accessToken) throw new Error("Paste a Meta access token");
  if (!accountId) throw new Error("Paste a Meta ad account ID (act_…)");
  const me = await graph<{ id: string; name?: string }>("/me", { search: { fields: "id,name" } });
  const account = await graph<{
    id: string;
    name?: string;
    account_id?: string;
    currency?: string;
    account_status?: number;
  }>(`/${accountId}`, { search: { fields: "id,name,account_id,currency,account_status" } });
  const pageId = creds.meta.pageId?.trim() || "";
  let instagramUserId = creds.meta.instagramUserId?.trim() || "";
  if (pageId) {
    try {
      const page = await graph<{ instagram_business_account?: { id: string } }>(`/${pageId}`, {
        search: { fields: "instagram_business_account" },
      });
      instagramUserId = page.instagram_business_account?.id || instagramUserId;
    } catch {
      // Page read can fail without pages_read_engagement; keep the saved Instagram id.
    }
  }
  return {
    user: me.name || me.id,
    accountId,
    accountName: account.name,
    currency: account.currency || "USD",
    pixelId: normalizePixelId(creds.meta.pixelId) || undefined,
    pageId: pageId || undefined,
    instagramUserId: instagramUserId || undefined,
    instagramConnected: Boolean(instagramUserId),
  };
}

export function defaultMetaCampaign(): MetaAdsCampaign {
  return {
    dailyBudget: META_ADS_DAILY_BUDGET_DEFAULT,
    landingUrl: META_ADS_LANDING_URL,
    status: "draft",
  };
}

export async function readMetaCampaign() {
  const shop = await getShop();
  return shop.metaAds || defaultMetaCampaign();
}

async function saveMetaCampaign(patch: Partial<MetaAdsCampaign>) {
  let saved: MetaAdsCampaign = defaultMetaCampaign();
  await updateShop((shop) => {
    saved = {
      ...defaultMetaCampaign(),
      ...shop.metaAds,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    shop.metaAds = saved;
  });
  return saved;
}

export async function upsertMetaCampaign(input: { dailyBudget?: number; live?: boolean }) {
  const accountId = normalizeAdAccountId((await getCredentials()).meta?.adAccountId);
  if (!accountId) throw new Error("Save the Meta ad account ID first");
  if (accountId === META_ADS_BLOCKED_ACCOUNT_ID) throw new Error("Pressroom does not use this ad account");
  const ping = await pingMetaAds();
  const pixelId = ping.pixelId || "";
  if (!pixelId) throw new Error("Save a Meta pixel ID before purchase optimization");
  const dailyBudget = clampMetaDailyBudget(input.dailyBudget ?? (await readMetaCampaign()).dailyBudget);
  const current = await readMetaCampaign();
  const status = input.live ? "ACTIVE" : "PAUSED";
  const notes: string[] = [];
  const promotedObject = metaPurchasePromotedObject(pixelId);
  const targeting = metaAdTargeting();

  const existingCampaigns = await graph<{ data?: Array<{ id: string; name?: string; objective?: string }> }>(
    `/${accountId}/campaigns`,
    { search: { fields: "id,name,objective", limit: "25" } },
  );
  let storedObjective = existingCampaigns.data?.find((row) => row.id === current.campaignId)?.objective || "";
  if (current.campaignId && !storedObjective) {
    try {
      const row = await graph<{ objective?: string }>(`/${current.campaignId}`, { search: { fields: "objective" } });
      storedObjective = row.objective || "";
    } catch {
      storedObjective = "";
    }
  }
  const salesNamed = existingCampaigns.data?.find(
    (row) => row.name === META_ADS_CAMPAIGN_NAME && row.objective === META_ADS_OBJECTIVE,
  );
  let campaignId = (storedObjective === META_ADS_OBJECTIVE ? current.campaignId : salesNamed?.id) || "";
  if (!campaignId) {
    campaignId = (
      await graph<{ id: string }>(`/${accountId}/campaigns`, {
        method: "POST",
        body: {
          name: META_ADS_CAMPAIGN_NAME,
          objective: META_ADS_OBJECTIVE,
          status: "PAUSED",
          special_ad_categories: [],
          // Ad-set daily cap (not CBO). False keeps the 5/day limit on this one ad set.
          is_adset_budget_sharing_enabled: false,
        },
      })
    ).id;
    notes.push("Created the Fernora · Pressroom purchase campaign.");
  } else {
    notes.push("Campaign already on this ad account.");
  }

  const existingAdSets = await graph<{
    data?: Array<{ id: string; name?: string; campaign_id?: string; optimization_goal?: string }>;
  }>(`/${accountId}/adsets`, {
    search: { fields: "id,name,campaign_id,optimization_goal", limit: "25" },
  });
  let storedAdSet = existingAdSets.data?.find((row) => row.id === current.adSetId);
  if (current.adSetId && !storedAdSet) {
    try {
      storedAdSet = await graph<{ id: string; name?: string; campaign_id?: string; optimization_goal?: string }>(
        `/${current.adSetId}`,
        { search: { fields: "id,name,campaign_id,optimization_goal" } },
      );
    } catch {
      storedAdSet = undefined;
    }
  }
  const purchaseNamed = existingAdSets.data?.find(
    (row) =>
      row.name === META_ADS_ADSET_NAME &&
      row.campaign_id === campaignId &&
      row.optimization_goal === META_ADS_OPTIMIZATION_GOAL,
  );
  const storedAdSetIsPurchase =
    storedAdSet?.campaign_id === campaignId && storedAdSet.optimization_goal === META_ADS_OPTIMIZATION_GOAL;
  let adSetId = (storedAdSetIsPurchase ? current.adSetId : purchaseNamed?.id) || "";
  const adSetBody = {
    daily_budget: dailyBudgetToMinor(dailyBudget),
    billing_event: META_ADS_BILLING_EVENT,
    optimization_goal: META_ADS_OPTIMIZATION_GOAL,
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    destination_type: "WEBSITE",
    promoted_object: promotedObject,
    ...metaAdSetRegulation(),
    targeting,
    status,
  };
  const createdAdSet = !adSetId;
  if (!adSetId) {
    adSetId = (
      await graph<{ id: string }>(`/${accountId}/adsets`, {
        method: "POST",
        body: {
          name: META_ADS_ADSET_NAME,
          campaign_id: campaignId,
          ...adSetBody,
          status: "PAUSED",
        },
      })
    ).id;
  }
  await graph(`/${adSetId}`, { method: "POST", body: adSetBody });
  notes.push(
    createdAdSet
      ? `Ad set created at ${dailyBudget} ${ping.currency}/day for AU, CA, US, and NZ.`
      : `Ad set budget set to ${dailyBudget} ${ping.currency}/day.`,
  );

  const videoLocked = current.creativeImageUrl === META_ADS_VIDEO_ID && Boolean(current.creativeId);
  let creativeId = videoLocked ? current.creativeId : META_ADS_CREATIVE_ID;
  let adId = current.adId;
  let creativeImageUrl = videoLocked ? META_ADS_VIDEO_ID : current.creativeImageUrl;
  if (ping.pageId) {
    try {
      const storyChanged = current.landingUrl !== META_ADS_LANDING_URL;
      if (!creativeId || storyChanged) {
        const created = await graph<{ id: string }>(`/${accountId}/adcreatives`, {
          method: "POST",
          body: {
            name: META_ADS_AD_NAME,
            object_story_spec: metaAdStorySpec({
              pageId: ping.pageId,
              instagramUserId: ping.instagramUserId,
            }),
          },
        });
        creativeId = created.id;
        notes.push(
          ping.instagramUserId
            ? "Ad creative uses the Merry Christmas Santa Graphic T-Shirt video on Facebook and Instagram."
            : "Ad creative uses the Merry Christmas Santa Graphic T-Shirt video.",
        );
      }
      if (adId) {
        const existingAd = await graph<{ adset_id?: string }>(`/${adId}`, { search: { fields: "adset_id" } });
        if (existingAd.adset_id !== adSetId) adId = undefined;
      }
      if (!adId) {
        const ads = await graph<{ data?: Array<{ id: string; name?: string }> }>(`/${adSetId}/ads`, {
          search: { fields: "id,name", limit: "25" },
        });
        adId = ads.data?.find((row) => row.name === META_ADS_AD_NAME)?.id;
      }
      if (!adId && creativeId) {
        const created = await graph<{ id: string }>(`/${accountId}/ads`, {
          method: "POST",
          body: {
            name: META_ADS_AD_NAME,
            adset_id: adSetId,
            creative: { creative_id: creativeId },
            status,
          },
        });
        adId = created.id;
        notes.push("Meta ad created and linked to Pressroom.");
      } else if (adId && creativeId && (storyChanged || !videoLocked)) {
        await graph(`/${adId}`, {
          method: "POST",
          body: { creative: { creative_id: creativeId }, status },
        });
        notes.push("Live ad uses the Merry Christmas Santa Graphic T-Shirt video.");
      } else if (adId) {
        await graph(`/${adId}`, { method: "POST", body: { status } });
      }
      creativeImageUrl = META_ADS_VIDEO_ID;
    } catch (error) {
      notes.push((error as Error).message);
    }
  } else {
    notes.push("Add a Facebook Page ID to publish the ad creative. The campaign budget is ready without it.");
  }
  if (ping.pageId && !ping.instagramUserId) {
    notes.push(
      "Instagram is not linked to the Fernora Page yet. Facebook placements still work. In Business Suite, connect the Instagram professional account to the Page, then Save again.",
    );
  }

  await graph(`/${campaignId}`, {
    method: "POST",
    body: {
      status: input.live ? "ACTIVE" : "PAUSED",
      is_adset_budget_sharing_enabled: false,
    },
  });
  if (input.live && current.campaignId && current.campaignId !== campaignId) {
    await graph(`/${current.campaignId}`, { method: "POST", body: { status: "PAUSED" } });
    notes.push("Paused the previous link-click campaign so only the purchase ad spends.");
  }

  const saved = await saveMetaCampaign({
    campaignId,
    adSetId,
    adId,
    creativeId,
    creativeImageUrl,
    dailyBudget,
    currency: ping.currency,
    landingUrl: META_ADS_LANDING_URL,
    status: input.live ? "active" : "paused",
    lastError: notes.find((note) => isMetaAppDevelopmentError(note)),
    pixelInstalled: Boolean(ping.pixelId),
  });
  return { campaign: saved, notes, live: Boolean(input.live), currency: ping.currency };
}

export async function pauseMetaCampaign() {
  const current = await readMetaCampaign();
  const accountId = normalizeAdAccountId((await getCredentials()).meta?.adAccountId);
  if (accountId === META_ADS_BLOCKED_ACCOUNT_ID) throw new Error("Pressroom does not use this ad account");
  if (current.adId) await graph(`/${current.adId}`, { method: "POST", body: { status: "PAUSED" } });
  if (current.adSetId) await graph(`/${current.adSetId}`, { method: "POST", body: { status: "PAUSED" } });
  if (current.campaignId) await graph(`/${current.campaignId}`, { method: "POST", body: { status: "PAUSED" } });
  if (accountId) {
    const campaigns = await graph<{ data?: Array<{ id: string; name?: string }> }>(`/${accountId}/campaigns`, {
      search: { fields: "id,name", limit: "25" },
    });
    for (const row of campaigns.data || []) {
      if (row.name === META_ADS_CAMPAIGN_NAME && row.id !== current.campaignId) {
        await graph(`/${row.id}`, { method: "POST", body: { status: "PAUSED" } });
      }
    }
  }
  return saveMetaCampaign({ status: "paused" });
}

export async function sendMetaPurchase(input: {
  eventId: string;
  email?: string;
  value: number;
  currency: string;
}) {
  const creds = await getCredentials();
  const pixelId = normalizePixelId(creds.meta?.pixelId);
  if (!pixelId || !creds.meta?.accessToken) return { skipped: true as const };
  const payload = metaPurchasePayload(input);
  await graph(`/${pixelId}/events`, { method: "POST", body: payload });
  return { skipped: false as const, eventId: input.eventId };
}
