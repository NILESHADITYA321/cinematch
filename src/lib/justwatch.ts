import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { movies, type StreamingPlatform } from '../db/schema.ts';

const JUSTWATCH_GRAPHQL_URL = 'https://apis.justwatch.com/graphql';
const JUSTWATCH_SYNC_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SINGLE_LOOKUP_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

const REGIONAL_ONLY_PLATFORMS = new Set([
  'JioHotstar',
  'Disney+ Hotstar',
  'Hotstar',
  'Zee5',
  'ZEE5',
  'SonyLIV',
  'Sony Liv',
  'Aha',
  'Hoichoi',
  'Sun NXT',
  'ManoramaMAX',
  'Chaupal',
  'Eros Now',
  'Hungama Play',
  'VI movies and tv',
  'Watcha',
  'Wavve',
  'TVING',
  'Coupang Play',
  'Showmax',
  'IrokoTV',
  'Neon',
  'TVNZ+',
  'ThreeNow',
  'Tamasha',
  'Tapmad',
]);

const SUPPORTED_JW_COUNTRIES = new Set([
  'IN',
  'US',
  'GB',
  'KR',
  'NZ',
  'JP',
  'FR',
  'NG',
  'PK',
  'GH',
  'IR',
  'DE',
  'CA',
  'AU',
]);

interface JwOfferNode {
  monetizationType?: string;
  standardWebURL?: string;
  package?: {
    clearName?: string;
    shortName?: string;
  };
}

interface JwSearchEdge {
  node?: {
    id?: string;
    content?: {
      title?: string;
      originalReleaseYear?: number;
      fullPath?: string;
      externalIds?: {
        imdbId?: string;
      };
    };
    offersUS?: JwOfferNode[];
    offersGB?: JwOfferNode[];
    offersIN?: JwOfferNode[];
    offersREG?: JwOfferNode[];
  };
}

let lastJwSyncAt = 0;
let lastJwSyncCount = 0;
let inFlightJwSync: Promise<{ syncedCount: number; totalCatalog: number; syncedAt: string }> | null =
  null;

const singleJwCache = new Map<
  string,
  {
    expiresAt: number;
    platforms: StreamingPlatform[];
    justwatchUrl: string | null;
  }
>();

export function getJustWatchSyncStatus() {
  return {
    source: 'JustWatch GraphQL OTT Availability',
    lastSyncedAt: lastJwSyncAt > 0 ? new Date(lastJwSyncAt).toISOString() : null,
    lastSyncedCount: lastJwSyncCount,
  };
}

export function getRegionalJustWatchCountry(country: string, industry: string): string {
  const c = country.toLowerCase();
  const ind = industry.toLowerCase();
  if (
    c.includes('india') ||
    ['bollywood', 'tollywood', 'kollywood', 'mollywood', 'sandalwood', 'pollywood', 'bhojiwood', 'bengali cinema'].some(
      (i) => ind.includes(i),
    )
  ) {
    return 'IN';
  }
  if (c.includes('korea') || ind.includes('hallyuwood')) return 'KR';
  if (c.includes('nigeria') || ind.includes('nollywood')) return 'NG';
  if (c.includes('pakistan') || ind.includes('lollywood')) return 'PK';
  if (c.includes('ghana') || ind.includes('ghollywood')) return 'GH';
  if (c.includes('new zealand') || ind.includes('wellywood')) return 'NZ';
  if (c.includes('japan')) return 'JP';
  if (c.includes('france')) return 'FR';
  if (c.includes('united kingdom') || c === 'uk') return 'GB';
  if (c.includes('bangladesh') || ind.includes('dhallywood')) return 'IN';
  return 'US';
}

function normalizePlatformName(rawName: string): string {
  const trimmed = rawName.trim();
  if (trimmed === 'Amazon Prime Video with Ads') return 'Amazon Prime Video';
  if (trimmed === 'Paramount Plus Premium' || trimmed === 'Paramount Plus Essential') {
    return 'Paramount Plus';
  }
  if (trimmed === 'Netflix Standard with Ads') return 'Netflix';
  return trimmed;
}

function monetizationPriority(type?: string): number {
  switch (type) {
    case 'FLATRATE':
      return 0;
    case 'FREE':
      return 1;
    case 'ADS':
      return 2;
    case 'RENT':
      return 3;
    case 'BUY':
      return 4;
    default:
      return 5;
  }
}

function isUsefulPlatform(rawName: string, monetizationType?: string): boolean {
  const lower = rawName.toLowerCase();
  if (!monetizationType || !['FLATRATE', 'FREE', 'ADS', 'RENT', 'BUY'].includes(monetizationType)) {
    return false;
  }
  if (lower.includes('dvd') || lower.includes('blu-ray')) return false;
  if (lower.includes('amazon channel') || lower.includes('roku premium channel') || lower.includes('apple tv channel')) {
    return false;
  }
  return true;
}

function normalizeTitleText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export async function fetchLiveJustWatchAvailability(params: {
  imdbId: string;
  title: string;
  releaseYear: number;
  country: string;
  industry: string;
  movieId?: number;
  fallbackPlatforms?: StreamingPlatform[];
}): Promise<{
  platforms: StreamingPlatform[];
  justwatchUrl: string | null;
  syncedAt: string;
}> {
  const regionalCode = getRegionalJustWatchCountry(params.country, params.industry);
  const includeRegionalAlias =
    !['US', 'GB', 'IN'].includes(regionalCode) && SUPPORTED_JW_COUNTRIES.has(regionalCode);

  const cacheKey = `${params.imdbId || params.title}:${regionalCode}`;
  const cached = singleJwCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      platforms: cached.platforms,
      justwatchUrl: cached.justwatchUrl,
      syncedAt: new Date().toISOString(),
    };
  }

  const regionalSelection = includeRegionalAlias
    ? `
      offersREG: offers(country: ${regionalCode}, platform: WEB) {
        monetizationType
        standardWebURL
        package { clearName shortName }
      }`
    : '';

  const searchCountry = SUPPORTED_JW_COUNTRIES.has(regionalCode) ? regionalCode : 'US';
  const query = `
    query GetTitleAvailability($searchQuery: String!, $first: Int!) {
      popularTitles(country: ${searchCountry}, first: $first, filter: { searchQuery: $searchQuery, objectTypes: [MOVIE] }) {
        edges {
          node {
            id
            content(country: ${searchCountry}, language: "en") {
              title
              originalReleaseYear
              fullPath
              externalIds { imdbId }
            }
            offersUS: offers(country: US, platform: WEB) {
              monetizationType
              standardWebURL
              package { clearName shortName }
            }
            offersGB: offers(country: GB, platform: WEB) {
              monetizationType
              standardWebURL
              package { clearName shortName }
            }
            offersIN: offers(country: IN, platform: WEB) {
              monetizationType
              standardWebURL
              package { clearName shortName }
            }${regionalSelection}
          }
        }
      }
    }
  `;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  let matchedEdge: JwSearchEdge | undefined;

  try {
    const res = await fetch(JUSTWATCH_GRAPHQL_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; CineMatch/1.0)',
      },
      body: JSON.stringify({
        query,
        variables: { searchQuery: params.title, first: 6 },
      }),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        data?: { popularTitles?: { edges?: JwSearchEdge[] } };
      };
      const edges = json.data?.popularTitles?.edges ?? [];
      matchedEdge =
        edges.find(
          (e) =>
            params.imdbId &&
            e.node?.content?.externalIds?.imdbId?.toLowerCase() === params.imdbId.toLowerCase(),
        ) ??
        edges.find((e) => {
          const t = e.node?.content?.title ?? '';
          const y = e.node?.content?.originalReleaseYear ?? 0;
          return (
            normalizeTitleText(t) === normalizeTitleText(params.title) &&
            Math.abs(y - params.releaseYear) <= 1
          );
        });
    }
  } catch {
    // Graceful fallback if upstream JustWatch request times out
  } finally {
    clearTimeout(timer);
  }

  const node = matchedEdge?.node;
  const justwatchUrl = node?.content?.fullPath
    ? `https://www.justwatch.com${node.content.fullPath}`
    : null;

  const bucketOffers = (
    offers: JwOfferNode[] | undefined,
    regionCode: string,
    defaultScope: 'Regional' | 'Global',
  ): StreamingPlatform[] => {
    if (!Array.isArray(offers)) return [];
    const sorted = [...offers]
      .filter((o) => isUsefulPlatform(o.package?.clearName ?? '', o.monetizationType))
      .sort((a, b) => monetizationPriority(a.monetizationType) - monetizationPriority(b.monetizationType));

    const out: StreamingPlatform[] = [];
    const seenNames = new Set<string>();
    for (const offer of sorted) {
      const cleanName = normalizePlatformName(offer.package?.clearName ?? '');
      if (!cleanName || !offer.standardWebURL || seenNames.has(cleanName)) continue;
      seenNames.add(cleanName);
      const isRegionalBrand = REGIONAL_ONLY_PLATFORMS.has(cleanName);
      out.push({
        name: cleanName,
        region: regionCode,
        url: offer.standardWebURL,
        monetizationType: offer.monetizationType ?? 'FLATRATE',
        scope: isRegionalBrand ? 'Regional' : defaultScope,
        source: 'JustWatch',
      });
    }
    return out;
  };

  const regionalBucket = includeRegionalAlias
    ? bucketOffers(node?.offersREG, regionalCode, 'Regional')
    : regionalCode === 'IN'
      ? bucketOffers(node?.offersIN, 'IN', 'Regional')
      : regionalCode === 'GB'
        ? bucketOffers(node?.offersGB, 'GB', 'Regional')
        : [];

  const inBucket = regionalCode === 'IN' ? [] : bucketOffers(node?.offersIN, 'IN', 'Global');
  const usBucket = bucketOffers(node?.offersUS, 'US', 'Global');
  const gbBucket = regionalCode === 'GB' ? [] : bucketOffers(node?.offersGB, 'GB', 'Global');

  // Combine Regional + Global OTT platforms without duplicate provider+region pairs,
  // prioritizing subscription/free offers over rent/buy and balancing Regional vs Global reach.
  const combined: StreamingPlatform[] = [];
  const seenProviderKey = new Set<string>();

  const pushUnique = (item: StreamingPlatform, limit: number) => {
    if (combined.length >= limit) return;
    const key = `${item.name.toLowerCase()}:${item.region}`;
    if (seenProviderKey.has(key)) return;
    // Also skip redundant global entry for the exact same provider if already added from another global hub
    const sameProviderGlobal = combined.some(
      (c) => c.name.toLowerCase() === item.name.toLowerCase() && c.scope === item.scope,
    );
    if (sameProviderGlobal) return;
    seenProviderKey.add(key);
    combined.push(item);
  };

  for (const item of regionalBucket.slice(0, 3)) pushUnique(item, 6);
  for (const item of usBucket.slice(0, 2)) pushUnique(item, 6);
  for (const item of inBucket.slice(0, 2)) pushUnique(item, 6);
  for (const item of gbBucket.slice(0, 2)) pushUnique(item, 6);
  for (const item of [...regionalBucket, ...usBucket, ...inBucket, ...gbBucket]) {
    pushUnique(item, 6);
  }

  const finalPlatforms =
    combined.length > 0
      ? combined
      : (params.fallbackPlatforms ?? []).map((p) => ({
          ...p,
          scope: REGIONAL_ONLY_PLATFORMS.has(p.name) ? ('Regional' as const) : ('Global' as const),
          source: 'Catalog' as const,
        }));

  const syncedAt = new Date();
  singleJwCache.set(cacheKey, {
    expiresAt: Date.now() + SINGLE_LOOKUP_CACHE_TTL_MS,
    platforms: finalPlatforms,
    justwatchUrl,
  });

  if (params.movieId) {
    await db
      .update(movies)
      .set({
        streamingPlatforms: finalPlatforms,
        justwatchUrl,
        justwatchSyncedAt: syncedAt,
      })
      .where(eq(movies.id, params.movieId));
  }

  return {
    platforms: finalPlatforms,
    justwatchUrl,
    syncedAt: syncedAt.toISOString(),
  };
}

/**
 * Syncs catalog movies against live JustWatch GraphQL offers across regional & global hubs.
 */
export async function syncCatalogWithJustWatch(
  force = false,
): Promise<{ syncedCount: number; totalCatalog: number; syncedAt: string }> {
  const now = Date.now();
  if (!force && lastJwSyncAt > 0 && now - lastJwSyncAt < JUSTWATCH_SYNC_TTL_MS) {
    return {
      syncedCount: lastJwSyncCount,
      totalCatalog: lastJwSyncCount,
      syncedAt: new Date(lastJwSyncAt).toISOString(),
    };
  }

  if (inFlightJwSync) {
    return inFlightJwSync;
  }

  inFlightJwSync = (async () => {
    try {
      const rows = await db
        .select({
          id: movies.id,
          imdbId: movies.imdbId,
          title: movies.title,
          releaseYear: movies.releaseYear,
          country: movies.country,
          industry: movies.industry,
          streamingPlatforms: movies.streamingPlatforms,
          justwatchSyncedAt: movies.justwatchSyncedAt,
        })
        .from(movies);

      const targets = force
        ? rows
        : rows.filter(
            (r) =>
              !r.justwatchSyncedAt ||
              now - r.justwatchSyncedAt.getTime() > JUSTWATCH_SYNC_TTL_MS,
          );

      let syncedCount = 0;
      for (let i = 0; i < targets.length; i += 6) {
        const batch = targets.slice(i, i + 6);
        await Promise.all(
          batch.map(async (m) => {
            await fetchLiveJustWatchAvailability({
              imdbId: m.imdbId,
              title: m.title,
              releaseYear: m.releaseYear,
              country: m.country,
              industry: m.industry,
              movieId: m.id,
              fallbackPlatforms: m.streamingPlatforms,
            });
            syncedCount++;
          }),
        );
      }

      const syncDate = new Date();
      lastJwSyncAt = syncDate.getTime();
      lastJwSyncCount = syncedCount > 0 ? syncedCount : rows.length;

      return {
        syncedCount: lastJwSyncCount,
        totalCatalog: rows.length,
        syncedAt: syncDate.toISOString(),
      };
    } finally {
      inFlightJwSync = null;
    }
  })();

  return inFlightJwSync;
}
