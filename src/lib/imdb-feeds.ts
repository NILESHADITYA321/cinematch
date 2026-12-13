import zlib from 'zlib';
import readline from 'readline';
import { Readable } from 'stream';
import type { ReadableStream as NodeWebReadableStream } from 'stream/web';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { movies } from '../db/schema.ts';

const IMDB_RATINGS_FEED_URL = 'https://datasets.imdbws.com/title.ratings.tsv.gz';
const FEED_SYNC_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const PUBLIC_REVIEW_CACHE_TTL_MS = 60 * 60 * 1000; // 60 minutes

export interface ImdbFeedRating {
  averageRating: number;
  numVotes: number;
}

export interface LivePublicReviewFeed {
  imdbId: string;
  liveRank: number | null;
  liveCast: string | null;
  publicReviewCount: number | null;
  publicRatingCount: number | null;
  letterboxdRating: number | null;
  letterboxdUrl: string | null;
  criticReviewCount: number | null;
  tomatometerScore: number | null;
  audienceScore: number | null;
  audienceBandedCount: string | null;
  rtUrl: string | null;
  fetchedAt: string;
}

let lastFeedSyncAt = 0;
let lastFeedSyncCount = 0;
let inFlightFeedSync: Promise<{ syncedCount: number; totalCatalog: number; syncedAt: string }> | null =
  null;

const publicReviewCache = new Map<string, { expiresAt: number; data: LivePublicReviewFeed }>();
const inFlightReviewLookups = new Map<string, Promise<LivePublicReviewFeed>>();

export function getImdbFeedStatus() {
  return {
    source: 'IMDb Official Ratings Dataset (datasets.imdbws.com)',
    lastSyncedAt: lastFeedSyncAt > 0 ? new Date(lastFeedSyncAt).toISOString() : null,
    lastSyncedCount: lastFeedSyncCount,
  };
}

/**
 * Streams IMDb's official gzipped ratings TSV (~1.74M titles) and extracts
 * live averageRating + numVotes for only the requested tt... IDs.
 */
export async function lookupImdbRatingsFromFeed(
  imdbIds: string[],
): Promise<Map<string, ImdbFeedRating>> {
  const wanted = new Set(imdbIds.filter((id) => /^tt\d{5,}$/.test(id)));
  const results = new Map<string, ImdbFeedRating>();
  if (wanted.size === 0) return results;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch(IMDB_RATINGS_FEED_URL, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'CineMatch/1.0 (+https://cinematch.app)',
      },
    });
    if (!res.ok || !res.body) {
      throw new Error(`IMDb ratings feed returned HTTP ${res.status}`);
    }

    const gunzip = zlib.createGunzip();
    const rawStream = Readable.fromWeb(res.body as unknown as NodeWebReadableStream);
    rawStream.on('error', () => {});
    gunzip.on('error', () => {});
    const nodeStream = rawStream.pipe(gunzip);
    const rl = readline.createInterface({ input: nodeStream, crlfDelay: Infinity });

    for await (const line of rl) {
      const tab1 = line.indexOf('\t');
      if (tab1 === -1) continue;
      const tconst = line.slice(0, tab1);
      if (!wanted.has(tconst)) continue;

      const tab2 = line.indexOf('\t', tab1 + 1);
      if (tab2 === -1) continue;

      const avg = Number(line.slice(tab1 + 1, tab2));
      const votes = Number(line.slice(tab2 + 1));
      if (Number.isFinite(avg) && Number.isFinite(votes) && avg > 0) {
        results.set(tconst, {
          averageRating: Number(avg.toFixed(1)),
          numVotes: Math.round(votes),
        });
      }

      if (results.size === wanted.size) {
        rl.close();
        gunzip.destroy();
        rawStream.destroy();
        controller.abort();
        break;
      }
    }
  } catch (err: unknown) {
    // If aborted early because all wanted IDs were matched, return results cleanly
    if (results.size !== wanted.size) {
      throw err;
    }
  } finally {
    clearTimeout(timeout);
  }

  return results;
}

/**
 * Syncs all catalog movie records in Cloud SQL against IMDb's official rating feed.
 */
export async function syncCatalogWithImdbRatingsFeed(
  force = false,
): Promise<{ syncedCount: number; totalCatalog: number; syncedAt: string }> {
  const now = Date.now();
  if (!force && lastFeedSyncAt > 0 && now - lastFeedSyncAt < FEED_SYNC_TTL_MS) {
    return {
      syncedCount: lastFeedSyncCount,
      totalCatalog: lastFeedSyncCount,
      syncedAt: new Date(lastFeedSyncAt).toISOString(),
    };
  }

  if (inFlightFeedSync) {
    return inFlightFeedSync;
  }

  inFlightFeedSync = (async () => {
    try {
      const rows = await db
        .select({ id: movies.id, imdbId: movies.imdbId })
        .from(movies);

      const validRows = rows.filter((r) => /^tt\d{5,}$/.test(r.imdbId));
      const feedRatings = await lookupImdbRatingsFromFeed(validRows.map((r) => r.imdbId));
      const syncTime = new Date();
      let syncedCount = 0;

      for (const row of validRows) {
        const match = feedRatings.get(row.imdbId);
        if (!match) continue;
        await db
          .update(movies)
          .set({
            avgRating: match.averageRating,
            ratingCount: match.numVotes,
            imdbSyncedAt: syncTime,
          })
          .where(eq(movies.id, row.id));
        syncedCount++;
      }

      lastFeedSyncAt = syncTime.getTime();
      lastFeedSyncCount = syncedCount;

      return {
        syncedCount,
        totalCatalog: validRows.length,
        syncedAt: syncTime.toISOString(),
      };
    } finally {
      inFlightFeedSync = null;
    }
  })();

  return inFlightFeedSync;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CineMatch/1.0)',
        Accept: 'application/json,text/html,*/*',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(
  url: string,
  timeoutMs = 5000,
): Promise<{ text: string; finalUrl: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CineMatch/1.0)',
        Accept: 'text/html,application/xhtml+xml,*/*',
      },
    });
    if (!res.ok) return null;
    const text = await res.text();
    return { text, finalUrl: res.url };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchImdbSuggestionSnapshot(
  imdbId: string,
  title: string,
): Promise<{ liveRank: number | null; liveCast: string | null }> {
  const clean = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  const firstChar = clean[0] || 'a';
  const data = await fetchJsonWithTimeout<{
    d?: Array<{ id?: string; rank?: number; s?: string }>;
  }>(`https://v3.sg.media-imdb.com/suggestion/${firstChar}/${encodeURIComponent(title)}.json`);

  const match = (data?.d ?? []).find((entry) => entry.id === imdbId);
  return {
    liveRank: typeof match?.rank === 'number' ? match.rank : null,
    liveCast: typeof match?.s === 'string' ? match.s : null,
  };
}

async function fetchLetterboxdStatsByImdbId(
  imdbId: string,
  knownSlug?: string | null,
): Promise<{
  publicReviewCount: number | null;
  publicRatingCount: number | null;
  letterboxdRating: number | null;
  letterboxdUrl: string | null;
}> {
  const targetUrl = knownSlug
    ? `https://letterboxd.com/film/${knownSlug}/`
    : `https://letterboxd.com/imdb/${imdbId}/`;
  const page = await fetchTextWithTimeout(targetUrl, 5000);
  if (!page) {
    return {
      publicReviewCount: null,
      publicRatingCount: null,
      letterboxdRating: null,
      letterboxdUrl: null,
    };
  }

  const ldMatch = page.text.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/);
  if (!ldMatch) {
    return {
      publicReviewCount: null,
      publicRatingCount: null,
      letterboxdRating: null,
      letterboxdUrl: page.finalUrl.includes('/film/') ? page.finalUrl : null,
    };
  }

  try {
    const cleaned = ldMatch[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const parsed = JSON.parse(cleaned) as {
      aggregateRating?: {
        reviewCount?: number;
        ratingCount?: number;
        ratingValue?: number;
      };
    };
    const agg = parsed.aggregateRating;
    if (!agg) {
      return {
        publicReviewCount: null,
        publicRatingCount: null,
        letterboxdRating: null,
        letterboxdUrl: page.finalUrl.includes('/film/') ? page.finalUrl : null,
      };
    }

    return {
      publicReviewCount: typeof agg.reviewCount === 'number' ? Math.round(agg.reviewCount) : null,
      publicRatingCount: typeof agg.ratingCount === 'number' ? Math.round(agg.ratingCount) : null,
      letterboxdRating:
        typeof agg.ratingValue === 'number' ? Number(agg.ratingValue.toFixed(2)) : null,
      letterboxdUrl: page.finalUrl.includes('/film/') ? page.finalUrl : null,
    };
  } catch {
    return {
      publicReviewCount: null,
      publicRatingCount: null,
      letterboxdRating: null,
      letterboxdUrl: null,
    };
  }
}

async function fetchWikidataLinksByImdbId(
  imdbId: string,
): Promise<{ rtPath: string | null; lbSlug: string | null }> {
  const sparql = `SELECT ?rt ?lb WHERE { ?item wdt:P345 "${imdbId}" . OPTIONAL { ?item wdt:P1258 ?rt . } OPTIONAL { ?item wdt:P6127 ?lb . } } LIMIT 1`;
  const data = await fetchJsonWithTimeout<{
    results?: {
      bindings?: Array<{
        rt?: { value?: string };
        lb?: { value?: string };
      }>;
    };
  }>(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, 4500);

  const binding = data?.results?.bindings?.[0];
  return {
    rtPath: binding?.rt?.value ?? null,
    lbSlug: binding?.lb?.value ?? null,
  };
}

async function fetchRottenTomatoesStats(rtPath: string): Promise<{
  criticReviewCount: number | null;
  tomatometerScore: number | null;
  audienceScore: number | null;
  audienceBandedCount: string | null;
  rtUrl: string;
}> {
  const cleanPath = rtPath.replace(/^\/+/, '');
  const rtUrl = `https://www.rottentomatoes.com/${cleanPath}`;
  const page = await fetchTextWithTimeout(rtUrl, 5000);
  if (!page) {
    return {
      criticReviewCount: null,
      tomatometerScore: null,
      audienceScore: null,
      audienceBandedCount: null,
      rtUrl,
    };
  }

  let criticReviewCount: number | null = null;
  let tomatometerScore: number | null = null;
  let audienceScore: number | null = null;
  let audienceBandedCount: string | null = null;

  const scMatch = page.text.match(
    /<script[^>]*id="media-scorecard-json"[^>]*>([\s\S]*?)<\/script>/,
  );
  if (scMatch) {
    try {
      const sc = JSON.parse(scMatch[1]) as {
        criticsScore?: { reviewCount?: number; scorePercent?: string };
        audienceScore?: { scorePercent?: string; bandedRatingCount?: string };
      };
      if (typeof sc.criticsScore?.reviewCount === 'number') {
        criticReviewCount = sc.criticsScore.reviewCount;
      }
      if (typeof sc.criticsScore?.scorePercent === 'string') {
        const parsed = parseInt(sc.criticsScore.scorePercent.replace('%', ''), 10);
        if (Number.isFinite(parsed)) tomatometerScore = parsed;
      }
      if (typeof sc.audienceScore?.scorePercent === 'string') {
        const parsed = parseInt(sc.audienceScore.scorePercent.replace('%', ''), 10);
        if (Number.isFinite(parsed)) audienceScore = parsed;
      }
      if (typeof sc.audienceScore?.bandedRatingCount === 'string') {
        audienceBandedCount = sc.audienceScore.bandedRatingCount;
      }
    } catch {
      // Fallback to JSON-LD below
    }
  }

  if (criticReviewCount === null || tomatometerScore === null) {
    const ldMatch = page.text.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/);
    if (ldMatch) {
      try {
        const obj = JSON.parse(ldMatch[1]) as {
          aggregateRating?: { reviewCount?: number; ratingValue?: string | number };
        };
        if (criticReviewCount === null && typeof obj.aggregateRating?.reviewCount === 'number') {
          criticReviewCount = obj.aggregateRating.reviewCount;
        }
        if (tomatometerScore === null && obj.aggregateRating?.ratingValue !== undefined) {
          const parsed = Number(obj.aggregateRating.ratingValue);
          if (Number.isFinite(parsed)) tomatometerScore = Math.round(parsed);
        }
      } catch {
        // Ignore parse failures
      }
    }
  }

  return {
    criticReviewCount,
    tomatometerScore,
    audienceScore,
    audienceBandedCount,
    rtUrl,
  };
}

/**
 * Fetches live public review counts, IMDb popularity rank, and critic/audience metrics
 * for an IMDb title ID, and optionally persists the fresh counts to Cloud SQL.
 */
export async function fetchLivePublicReviewStats(
  imdbId: string,
  title: string,
  movieId?: number,
): Promise<LivePublicReviewFeed> {
  if (!/^tt\d{5,}$/.test(imdbId)) {
    return {
      imdbId,
      liveRank: null,
      liveCast: null,
      publicReviewCount: null,
      publicRatingCount: null,
      letterboxdRating: null,
      letterboxdUrl: null,
      criticReviewCount: null,
      tomatometerScore: null,
      audienceScore: null,
      audienceBandedCount: null,
      rtUrl: null,
      fetchedAt: new Date().toISOString(),
    };
  }

  const cached = publicReviewCache.get(imdbId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const existingPromise = inFlightReviewLookups.get(imdbId);
  if (existingPromise) {
    return existingPromise;
  }

  const lookupPromise = (async () => {
    try {
      const [suggestion, wikidata] = await Promise.all([
        fetchImdbSuggestionSnapshot(imdbId, title),
        fetchWikidataLinksByImdbId(imdbId),
      ]);

      const [letterboxd, rt] = await Promise.all([
        fetchLetterboxdStatsByImdbId(imdbId, wikidata.lbSlug),
        wikidata.rtPath
          ? fetchRottenTomatoesStats(wikidata.rtPath)
          : Promise.resolve({
              criticReviewCount: null,
              tomatometerScore: null,
              audienceScore: null,
              audienceBandedCount: null,
              rtUrl: null,
            }),
      ]);

      const result: LivePublicReviewFeed = {
        imdbId,
        liveRank: suggestion.liveRank,
        liveCast: suggestion.liveCast,
        publicReviewCount: letterboxd.publicReviewCount,
        publicRatingCount: letterboxd.publicRatingCount,
        letterboxdRating: letterboxd.letterboxdRating,
        letterboxdUrl: letterboxd.letterboxdUrl,
        criticReviewCount: rt.criticReviewCount,
        tomatometerScore: rt.tomatometerScore,
        audienceScore: rt.audienceScore,
        audienceBandedCount: rt.audienceBandedCount,
        rtUrl: rt.rtUrl,
        fetchedAt: new Date().toISOString(),
      };

      publicReviewCache.set(imdbId, {
        expiresAt: Date.now() + PUBLIC_REVIEW_CACHE_TTL_MS,
        data: result,
      });

      if (
        movieId &&
        (result.publicReviewCount !== null ||
          result.criticReviewCount !== null ||
          result.tomatometerScore !== null)
      ) {
        const updatePayload: {
          publicReviewCount?: number;
          criticReviewCount?: number;
          tomatometerScore?: number;
        } = {};
        if (result.publicReviewCount !== null) {
          updatePayload.publicReviewCount = result.publicReviewCount;
        }
        if (result.criticReviewCount !== null) {
          updatePayload.criticReviewCount = result.criticReviewCount;
        }
        if (result.tomatometerScore !== null) {
          updatePayload.tomatometerScore = result.tomatometerScore;
        }
        await db.update(movies).set(updatePayload).where(eq(movies.id, movieId));
      }

      return result;
    } finally {
      inFlightReviewLookups.delete(imdbId);
    }
  })();

  inFlightReviewLookups.set(imdbId, lookupPromise);
  return lookupPromise;
}

let backgroundWarmStarted = false;

/**
 * Gently populates public review counts for catalog films that do not have them cached yet
 * in Cloud SQL (runs in small batches so upstream hosts are never hammered).
 */
export function schedulePublicReviewBackfill() {
  if (backgroundWarmStarted) return;
  backgroundWarmStarted = true;

  void (async () => {
    try {
      const rows = await db
        .select({
          id: movies.id,
          imdbId: movies.imdbId,
          title: movies.title,
          publicReviewCount: movies.publicReviewCount,
          criticReviewCount: movies.criticReviewCount,
        })
        .from(movies);

      const pending = rows.filter(
        (r) =>
          /^tt\d{5,}$/.test(r.imdbId) &&
          r.publicReviewCount === null &&
          r.criticReviewCount === null,
      );

      for (let i = 0; i < pending.length; i += 4) {
        const batch = pending.slice(i, i + 4);
        await Promise.all(
          batch.map((m) => fetchLivePublicReviewStats(m.imdbId, m.title, m.id).catch(() => null)),
        );
      }
    } catch {
      // Non-fatal background enrichment
    }
  })();
}
