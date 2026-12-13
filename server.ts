import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  addToWatchlist,
  castGroupVote,
  createMovieGroup,
  getAllMoviesWithGenres,
  getOrCreateUser,
  getReviewsForMovie,
  getUserBundle,
  getUserGroupsWithConsensus,
  insertImportedMovie,
  joinMovieGroupByCode,
  removeFromWatchlist,
  upsertMovieRating,
  upsertUserPreferences,
} from './src/db/queries.ts';
import {
  ALL_GENRES,
  INTERNATIONAL_INDUSTRIES,
  MOOD_PROFILES,
  REGIONAL_INDIAN_INDUSTRIES,
} from './src/data/catalog.ts';
import {
  computePersonalityProfile,
  generateHybridRecommendations,
  getHiddenGems,
} from './src/lib/recommender.ts';
import {
  fetchLivePublicReviewStats,
  getImdbFeedStatus,
  lookupImdbRatingsFromFeed,
  schedulePublicReviewBackfill,
  syncCatalogWithImdbRatingsFeed,
} from './src/lib/imdb-feeds.ts';
import {
  fetchLiveJustWatchAvailability,
  getJustWatchSyncStatus,
  syncCatalogWithJustWatch,
} from './src/lib/justwatch.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  let lastManualSyncAt = 0;
  let lastJustWatchManualSyncAt = 0;

  // Public: Catalog & Metadata (auto-synced with official IMDb ratings & JustWatch OTT feeds)
  app.get('/api/movies', async (_req, res) => {
    try {
      await getAllMoviesWithGenres();
      await Promise.all([
        syncCatalogWithImdbRatingsFeed(false).catch((feedErr) => {
          console.warn('Non-fatal IMDb ratings feed sync warning:', feedErr);
        }),
        syncCatalogWithJustWatch(false).catch((jwErr) => {
          console.warn('Non-fatal JustWatch OTT sync warning:', jwErr);
        }),
      ]);
      schedulePublicReviewBackfill();

      const allMovies = await getAllMoviesWithGenres();
      res.json({
        movies: allMovies,
        genres: ALL_GENRES,
        internationalIndustries: INTERNATIONAL_INDUSTRIES,
        regionalIndianIndustries: REGIONAL_INDIAN_INDUSTRIES,
        moods: MOOD_PROFILES,
        hiddenGems: getHiddenGems(allMovies),
        imdbFeedStatus: getImdbFeedStatus(),
        justwatchSyncStatus: getJustWatchSyncStatus(),
      });
    } catch (error: unknown) {
      console.error('GET /api/movies error:', error);
      const message = error instanceof Error ? error.message : 'Failed to load catalog';
      res.status(500).json({ error: message });
    }
  });

  // Public: Trigger a live refresh against IMDb's official ratings dataset
  app.post('/api/imdb/sync', async (_req, res) => {
    try {
      const now = Date.now();
      const force = now - lastManualSyncAt > 60_000;
      if (force) {
        lastManualSyncAt = now;
      }
      const result = await syncCatalogWithImdbRatingsFeed(force);
      const allMovies = await getAllMoviesWithGenres();
      res.json({
        ...result,
        imdbFeedStatus: getImdbFeedStatus(),
        movies: allMovies,
      });
    } catch (error: unknown) {
      console.error('POST /api/imdb/sync error:', error);
      const message = error instanceof Error ? error.message : 'Failed to sync IMDb rating feed';
      res.status(502).json({ error: message });
    }
  });

  // Public: Trigger a live refresh against JustWatch GraphQL across regional & global OTT hubs
  app.post('/api/justwatch/sync', async (_req, res) => {
    try {
      const now = Date.now();
      const force = now - lastJustWatchManualSyncAt > 60_000;
      if (force) {
        lastJustWatchManualSyncAt = now;
      }
      const result = await syncCatalogWithJustWatch(force);
      const allMovies = await getAllMoviesWithGenres();
      res.json({
        ...result,
        justwatchSyncStatus: getJustWatchSyncStatus(),
        movies: allMovies,
      });
    } catch (error: unknown) {
      console.error('POST /api/justwatch/sync error:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to sync JustWatch availability';
      res.status(502).json({ error: message });
    }
  });

  // Public: Live JustWatch OTT streaming availability for a single catalog movie
  app.get('/api/movies/:id/justwatch', async (req, res) => {
    try {
      const movieId = Number(req.params.id);
      if (!Number.isInteger(movieId) || movieId <= 0) {
        res.status(400).json({ error: 'Invalid movie ID' });
        return;
      }
      const allMovies = await getAllMoviesWithGenres();
      const movie = allMovies.find((m) => m.id === movieId);
      if (!movie) {
        res.status(404).json({ error: 'Movie not found' });
        return;
      }

      const jw = await fetchLiveJustWatchAvailability({
        imdbId: movie.imdbId,
        title: movie.title,
        releaseYear: movie.releaseYear,
        country: movie.country,
        industry: movie.industry,
        movieId: movie.id,
        fallbackPlatforms: movie.streamingPlatforms,
      });

      res.json({
        movieId: movie.id,
        imdbId: movie.imdbId,
        streamingPlatforms: jw.platforms,
        justwatchUrl: jw.justwatchUrl,
        justwatchSyncedAt: jw.syncedAt,
      });
    } catch (error: unknown) {
      console.error('GET /api/movies/:id/justwatch error:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to fetch JustWatch availability';
      res.status(500).json({ error: message });
    }
  });

  // Public: Live IMDb Rating Feed & Public Review Counts for a catalog movie
  app.get('/api/movies/:id/imdb', async (req, res) => {
    try {
      const movieId = Number(req.params.id);
      if (!Number.isInteger(movieId) || movieId <= 0) {
        res.status(400).json({ error: 'Invalid movie ID' });
        return;
      }
      const allMovies = await getAllMoviesWithGenres();
      const movie = allMovies.find((m) => m.id === movieId);
      if (!movie) {
        res.status(404).json({ error: 'Movie not found' });
        return;
      }

      const liveFeeds = movie.imdbId
        ? await fetchLivePublicReviewStats(movie.imdbId, movie.title, movie.id)
        : null;

      const publicReviewCount = liveFeeds?.publicReviewCount ?? movie.publicReviewCount ?? null;
      const criticReviewCount = liveFeeds?.criticReviewCount ?? movie.criticReviewCount ?? null;
      const tomatometerScore = liveFeeds?.tomatometerScore ?? movie.tomatometerScore ?? null;
      const totalPublicReviewCount =
        (publicReviewCount ?? 0) + (criticReviewCount ?? 0) + movie.communityRatingCount;

      res.json({
        imdbId: movie.imdbId,
        imdbUrl: movie.imdbUrl,
        imdbRatingsUrl: movie.imdbRatingsUrl,
        imdbReviewsUrl: movie.imdbReviewsUrl,
        imdbRating: movie.avgRating,
        imdbVoteCount: movie.ratingCount,
        imdbSyncedAt: movie.imdbSyncedAt ?? getImdbFeedStatus().lastSyncedAt,
        feedSource: 'IMDb Official Ratings Dataset (datasets.imdbws.com)',
        liveRank: liveFeeds?.liveRank ?? null,
        liveCast: liveFeeds?.liveCast ?? null,
        publicReviewCount,
        publicRatingCount: liveFeeds?.publicRatingCount ?? null,
        letterboxdRating: liveFeeds?.letterboxdRating ?? null,
        letterboxdUrl: liveFeeds?.letterboxdUrl ?? null,
        criticReviewCount,
        tomatometerScore,
        audienceScore: liveFeeds?.audienceScore ?? null,
        audienceBandedCount: liveFeeds?.audienceBandedCount ?? null,
        rtUrl: liveFeeds?.rtUrl ?? null,
        communityAvgRating: movie.communityAvgRating,
        communityRatingCount: movie.communityRatingCount,
        totalPublicReviewCount,
        fetchedAt: liveFeeds?.fetchedAt ?? new Date().toISOString(),
      });
    } catch (error: unknown) {
      console.error('GET /api/movies/:id/imdb error:', error);
      const message = error instanceof Error ? error.message : 'Failed to fetch IMDb snapshot';
      res.status(500).json({ error: message });
    }
  });

  // Public: Live IMDb Title Search
  app.get('/api/imdb/search', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (q.length < 2) {
        res.json({ results: [] });
        return;
      }

      const clean = q.toLowerCase().replace(/[^a-z0-9]/g, '');
      const firstChar = clean[0] || 'a';
      const imdbRes = await fetch(
        `https://v3.sg.media-imdb.com/suggestion/${firstChar}/${encodeURIComponent(q)}.json`,
      );
      if (!imdbRes.ok) {
        res.status(502).json({ error: 'Unable to reach IMDb title search right now.' });
        return;
      }

      const data = (await imdbRes.json()) as {
        d?: Array<{
          id?: string;
          l?: string;
          q?: string;
          qid?: string;
          rank?: number;
          s?: string;
          y?: number;
        }>;
      };

      const catalog = await getAllMoviesWithGenres();
      const catalogByImdbId = new Map(
        catalog.filter((m) => m.imdbId).map((m) => [m.imdbId, m]),
      );

      const results = (data.d ?? [])
        .filter((item) => item.id?.startsWith('tt') && (item.qid === 'movie' || item.q === 'feature'))
        .slice(0, 8)
        .map((item) => {
          const existing = item.id ? catalogByImdbId.get(item.id) : undefined;
          return {
            imdbId: item.id ?? '',
            title: item.l ?? '',
            year: item.y ?? null,
            cast: item.s ?? '',
            rank: typeof item.rank === 'number' ? item.rank : null,
            imdbUrl: `https://www.imdb.com/title/${item.id}/`,
            imdbRatingsUrl: `https://www.imdb.com/title/${item.id}/ratings/`,
            catalogMovieId: existing?.id ?? null,
          };
        });

      res.json({ results });
    } catch (error: unknown) {
      console.error('GET /api/imdb/search error:', error);
      const message = error instanceof Error ? error.message : 'IMDb search failed';
      res.status(502).json({ error: message });
    }
  });

  // Authenticated: Import a movie from IMDb into Cloud SQL catalog
  app.post('/api/imdb/import', requireAuth, async (req: AuthRequest, res) => {
    try {
      const imdbId: string = typeof req.body?.imdbId === 'string' ? req.body.imdbId.trim() : '';
      const title: string = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const year: number = Number(req.body?.year) || 2020;
      const castRaw: string = typeof req.body?.cast === 'string' ? req.body.cast : '';

      if (!/^tt\d{5,}$/.test(imdbId) || !title) {
        res.status(400).json({ error: 'Valid IMDb ID and title are required.' });
        return;
      }

      const catalog = await getAllMoviesWithGenres();
      const existing = catalog.find((m) => m.imdbId === imdbId);
      if (existing) {
        res.json({ movie: existing, alreadyExisted: true });
        return;
      }

      let enriched = {
        description: `${title} (${year}) — imported from IMDb.`,
        director: 'Unknown Director',
        language: 'English',
        country: 'United States',
        industry: 'Hollywood',
        durationMins: 120,
        genres: ['Drama'],
        avgRating: 7.5,
        ratingCount: 15000,
        castList: castRaw
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean),
        subtitleLanguages: ['English', 'Hindi'],
      };

      if (ai) {
        try {
          const aiRes = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Provide concise factual metadata for the film "${title}" (${year}, IMDb ${imdbId}, starring ${castRaw || 'unknown'}). Pick genres ONLY from: ${ALL_GENRES.map((g) => g.name).join(', ')}. Pick industry ONLY from: Hollywood, Bollywood, Hallyuwood, Nollywood, Lollywood, Dhallywood, Ghollywood, Wellywood, Tollywood, Bengali cinema, Kollywood, Mollywood, Sandalwood, Pollywood, Bhojiwood, World Auteur.`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  description: { type: Type.STRING },
                  director: { type: Type.STRING },
                  language: { type: Type.STRING },
                  country: { type: Type.STRING },
                  industry: { type: Type.STRING },
                  durationMins: { type: Type.INTEGER },
                  genres: { type: Type.ARRAY, items: { type: Type.STRING } },
                  approxImdbRating: { type: Type.NUMBER },
                  approxImdbVotes: { type: Type.INTEGER },
                  castList: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['description', 'director', 'language', 'country', 'industry', 'genres'],
              },
            },
          });
          const data = JSON.parse((aiRes.text ?? '{}').trim());
          enriched = {
            description: data.description || enriched.description,
            director: data.director || enriched.director,
            language: data.language || enriched.language,
            country: data.country || enriched.country,
            industry: data.industry || enriched.industry,
            durationMins: Number(data.durationMins) > 40 ? Number(data.durationMins) : 120,
            genres: Array.isArray(data.genres) && data.genres.length > 0 ? data.genres : ['Drama'],
            avgRating:
              typeof data.approxImdbRating === 'number' && data.approxImdbRating > 0 && data.approxImdbRating <= 10
                ? Number(data.approxImdbRating.toFixed(1))
                : 7.5,
            ratingCount:
              typeof data.approxImdbVotes === 'number' && data.approxImdbVotes > 0
                ? data.approxImdbVotes
                : 15000,
            castList:
              Array.isArray(data.castList) && data.castList.length > 0
                ? data.castList
                : enriched.castList,
            subtitleLanguages: ['English', 'Hindi'],
          };
        } catch {
          // Keep clean fallback metadata if Gemini call fails
        }
      }

      const [feedRatings] = await Promise.all([
        lookupImdbRatingsFromFeed([imdbId]).catch(() => new Map()),
      ]);
      const exactFeed = feedRatings.get(imdbId);

      const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${imdbId}`;
      const insertedId = await insertImportedMovie({
        slug,
        imdbId,
        title,
        description: enriched.description,
        spoilerNote: '',
        releaseYear: year,
        language: enriched.language,
        country: enriched.country,
        industry: enriched.industry,
        durationMins: enriched.durationMins,
        director: enriched.director,
        castList: enriched.castList.length > 0 ? enriched.castList : ['Cast on IMDb'],
        genres: enriched.genres,
        subtitleLanguages: enriched.subtitleLanguages,
        dubbedLanguages: [],
        streamingPlatforms: [
          { name: 'IMDb Watch Options', region: 'Global', url: `https://www.imdb.com/title/${imdbId}/` },
        ],
        avgRating: exactFeed?.averageRating ?? enriched.avgRating,
        ratingCount: exactFeed?.numVotes ?? enriched.ratingCount,
        popularity: 60,
        posterKey: 'typographic:hollywood-teal',
        trailerUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(title + ' ' + year + ' Trailer')}`,
        externalUrl: `https://www.imdb.com/title/${imdbId}/`,
      });

      if (insertedId > 0) {
        await Promise.all([
          fetchLivePublicReviewStats(imdbId, title, insertedId).catch(() => null),
          fetchLiveJustWatchAvailability({
            imdbId,
            title,
            releaseYear: year,
            country: enriched.country,
            industry: enriched.industry,
            movieId: insertedId,
          }).catch(() => null),
        ]);
      }

      const updatedCatalog = await getAllMoviesWithGenres();
      const created = updatedCatalog.find((m) => m.id === insertedId || m.imdbId === imdbId);
      res.json({ movie: created, alreadyExisted: false });
    } catch (error: unknown) {
      console.error('POST /api/imdb/import error:', error);
      const message = error instanceof Error ? error.message : 'Failed to import IMDb title';
      res.status(500).json({ error: message });
    }
  });

  // Public: Movie Reviews (with optional spoiler-free filter)
  app.get('/api/movies/:id/reviews', async (req, res) => {
    try {
      const movieId = Number(req.params.id);
      if (!Number.isInteger(movieId) || movieId <= 0) {
        res.status(400).json({ error: 'Invalid movie ID' });
        return;
      }
      const spoilerFree = req.query.spoilerFree === 'true';
      const rows = await getReviewsForMovie(movieId);
      const filtered = spoilerFree ? rows.filter((r) => !r.containsSpoiler) : rows;
      res.json({ reviews: filtered, hiddenCount: rows.length - filtered.length });
    } catch (error: unknown) {
      console.error('GET /api/movies/:id/reviews error:', error);
      const message = error instanceof Error ? error.message : 'Failed to load reviews';
      res.status(500).json({ error: message });
    }
  });

  // Hybrid Recommendations (supports guest preferences or authenticated user DB profile)
  app.post('/api/recommendations', async (req, res) => {
    try {
      const {
        mood,
        preferredGenres = ['Thriller', 'Science Fiction', 'Drama'],
        preferredIndustries = ['Hollywood', 'Hallyuwood', 'Bollywood', 'Mollywood'],
        preferredLanguages = ['English', 'Hindi', 'Korean'],
        localRatings = [],
        localWatchlistIds = [],
        limit = 12,
      } = req.body ?? {};

      const catalog = await getAllMoviesWithGenres();

      const recommendations = generateHybridRecommendations(
        catalog,
        Array.isArray(localRatings) ? localRatings : [],
        {
          preferredGenres: Array.isArray(preferredGenres) ? preferredGenres : [],
          preferredIndustries: Array.isArray(preferredIndustries) ? preferredIndustries : [],
          preferredLanguages: Array.isArray(preferredLanguages) ? preferredLanguages : [],
        },
        { mood: typeof mood === 'string' ? mood : undefined, limit: Number(limit) || 12 },
      );

      const personality = computePersonalityProfile(
        catalog,
        Array.isArray(localRatings) ? localRatings : [],
        {
          preferredGenres: Array.isArray(preferredGenres) ? preferredGenres : [],
          preferredIndustries: Array.isArray(preferredIndustries) ? preferredIndustries : [],
          preferredLanguages: Array.isArray(preferredLanguages) ? preferredLanguages : [],
        },
        Array.isArray(localWatchlistIds) ? localWatchlistIds : [],
      );

      res.json({ recommendations, personality });
    } catch (error: unknown) {
      console.error('POST /api/recommendations error:', error);
      const message = error instanceof Error ? error.message : 'Failed to compute recommendations';
      res.status(500).json({ error: message });
    }
  });

  // Authenticated: Sync user & fetch workspace bundle
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, name);
      const bundle = await getUserBundle(dbUser.id);
      const catalog = await getAllMoviesWithGenres();

      const personality = computePersonalityProfile(
        catalog,
        bundle.ratings.map((r) => ({ movieId: r.movieId, rating: r.rating })),
        bundle.preferences,
        bundle.watchlist.map((w) => w.movieId),
      );

      res.json({
        user: {
          id: dbUser.id,
          uid: dbUser.uid,
          name: dbUser.name,
          email: dbUser.email,
          preferredLanguage: dbUser.preferredLanguage,
        },
        ...bundle,
        personality,
      });
    } catch (error: unknown) {
      console.error('GET /api/me error:', error);
      const message = error instanceof Error ? error.message : 'Failed to fetch user profile';
      res.status(500).json({ error: message });
    }
  });

  // Authenticated: Update preferences
  app.put('/api/me/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, name);

      const {
        preferredGenres = [],
        preferredIndustries = [],
        preferredLanguages = [],
        spoilerFreeDefault = true,
      } = req.body ?? {};

      const updated = await upsertUserPreferences(dbUser.id, {
        preferredGenres: Array.isArray(preferredGenres) ? preferredGenres : [],
        preferredIndustries: Array.isArray(preferredIndustries) ? preferredIndustries : [],
        preferredLanguages: Array.isArray(preferredLanguages) ? preferredLanguages : [],
        spoilerFreeDefault: Boolean(spoilerFreeDefault),
      });

      res.json({ preferences: updated });
    } catch (error: unknown) {
      console.error('PUT /api/me/preferences error:', error);
      const message = error instanceof Error ? error.message : 'Failed to update preferences';
      res.status(500).json({ error: message });
    }
  });

  // Authenticated: Save Rating & Review
  app.post('/api/ratings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, name);

      const movieId = Number(req.body?.movieId);
      const rating = Number(req.body?.rating);
      const review = typeof req.body?.review === 'string' ? req.body.review.trim().slice(0, 1500) : '';
      const containsSpoiler = Boolean(req.body?.containsSpoiler);

      if (!Number.isInteger(movieId) || movieId <= 0) {
        res.status(400).json({ error: 'Valid movieId is required.' });
        return;
      }
      if (Number.isNaN(rating) || rating < 1 || rating > 10) {
        res.status(400).json({ error: 'Rating must be between 1 and 10.' });
        return;
      }

      const saved = await upsertMovieRating(dbUser.id, movieId, rating, review, containsSpoiler);
      res.json({ rating: saved });
    } catch (error: unknown) {
      console.error('POST /api/ratings error:', error);
      const message = error instanceof Error ? error.message : 'Failed to save rating';
      res.status(500).json({ error: message });
    }
  });

  // Authenticated: Watchlist Add & Remove
  app.post('/api/watchlist', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, name);

      const movieId = Number(req.body?.movieId);
      const collectionName =
        typeof req.body?.collectionName === 'string' && req.body.collectionName.trim()
          ? req.body.collectionName.trim().slice(0, 60)
          : 'Weekend Watchlist';

      if (!Number.isInteger(movieId) || movieId <= 0) {
        res.status(400).json({ error: 'Valid movieId is required.' });
        return;
      }

      const item = await addToWatchlist(dbUser.id, movieId, collectionName);
      res.json({ item });
    } catch (error: unknown) {
      console.error('POST /api/watchlist error:', error);
      const message = error instanceof Error ? error.message : 'Failed to add to watchlist';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/watchlist/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, name);

      const watchlistId = Number(req.params.id);
      if (!Number.isInteger(watchlistId) || watchlistId <= 0) {
        res.status(400).json({ error: 'Valid watchlist item id is required.' });
        return;
      }

      await removeFromWatchlist(dbUser.id, watchlistId);
      res.json({ deleted: true });
    } catch (error: unknown) {
      console.error('DELETE /api/watchlist/:id error:', error);
      const message = error instanceof Error ? error.message : 'Failed to remove watchlist item';
      res.status(500).json({ error: message });
    }
  });

  // Authenticated: Group Movie Night
  app.get('/api/groups', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, name);

      const userGroups = await getUserGroupsWithConsensus(dbUser.id);
      res.json({ groups: userGroups });
    } catch (error: unknown) {
      console.error('GET /api/groups error:', error);
      const message = error instanceof Error ? error.message : 'Failed to load groups';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/groups', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, name);

      const groupName =
        typeof req.body?.groupName === 'string' ? req.body.groupName.trim().slice(0, 80) : '';
      if (!groupName) {
        res.status(400).json({ error: 'Group name is required.' });
        return;
      }

      const group = await createMovieGroup(dbUser.id, groupName);
      res.json({ group });
    } catch (error: unknown) {
      console.error('POST /api/groups error:', error);
      const message = error instanceof Error ? error.message : 'Failed to create group';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/groups/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, name);

      const inviteCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : '';
      if (!inviteCode) {
        res.status(400).json({ error: 'Invite code is required.' });
        return;
      }

      const group = await joinMovieGroupByCode(dbUser.id, inviteCode);
      if (!group) {
        res.status(404).json({ error: 'No group found with that invite code.' });
        return;
      }

      res.json({ group });
    } catch (error: unknown) {
      console.error('POST /api/groups/join error:', error);
      const message = error instanceof Error ? error.message : 'Failed to join group';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/groups/:groupId/vote', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const dbUser = await getOrCreateUser(uid, email, name);

      const groupId = Number(req.params.groupId);
      const movieId = Number(req.body?.movieId);
      const vote = Number(req.body?.vote);

      if (!Number.isInteger(groupId) || !Number.isInteger(movieId) || (vote !== 1 && vote !== -1)) {
        res.status(400).json({ error: 'Invalid group vote parameters.' });
        return;
      }

      const saved = await castGroupVote(dbUser.id, groupId, movieId, vote);
      res.json({ vote: saved });
    } catch (error: unknown) {
      console.error('POST /api/groups/:groupId/vote error:', error);
      const message = error instanceof Error ? error.message : 'Failed to record vote';
      res.status(500).json({ error: message });
    }
  });

  // AI-Powered Movie Assistant (Server-side Gemini API)
  app.post('/api/assistant', async (req, res) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      if (!query) {
        res.status(400).json({ error: 'Please enter a movie discovery question.' });
        return;
      }

      if (!ai) {
        res.status(503).json({
          error:
            'The AI Movie Assistant is unavailable because GEMINI_API_KEY is not configured in Settings > Secrets.',
        });
        return;
      }

      const catalog = await getAllMoviesWithGenres();
      const catalogSummary = catalog.map((m) => ({
        slug: m.slug,
        title: m.title,
        year: m.releaseYear,
        industry: m.industry,
        language: m.language,
        country: m.country,
        genres: m.genres,
        director: m.director,
        cast: m.castList,
        subtitles: m.subtitleLanguages,
        dubs: m.dubbedLanguages,
        rating: m.avgRating,
        popularity: m.popularity,
        description: m.description,
      }));

      let responseText = '';
      let lastErr: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `User query: "${query}"\n\nAvailable CineMatch Catalog (JSON):\n${JSON.stringify(catalogSummary)}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction:
                'You are the CineMatch AI Movie Assistant. Interpret natural-language movie discovery requests across global and regional Indian cinema. Select matching movies strictly from the provided CineMatch Catalog JSON slugs, explain why each pick matches the query, and extract structured search filters (genres, industries, subtitleLanguage, minRating, minYear, hiddenGemsOnly) when relevant. Keep your summary crisp, knowledgeable, and spoiler-free.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: {
                    type: Type.STRING,
                    description: 'Concise, friendly natural-language response answering the user query.',
                  },
                  extractedFilters: {
                    type: Type.OBJECT,
                    properties: {
                      genres: { type: Type.ARRAY, items: { type: Type.STRING } },
                      industries: { type: Type.ARRAY, items: { type: Type.STRING } },
                      subtitleLanguage: { type: Type.STRING },
                      minRating: { type: Type.NUMBER },
                      minYear: { type: Type.INTEGER },
                      hiddenGemsOnly: { type: Type.BOOLEAN },
                    },
                  },
                  picks: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        slug: { type: Type.STRING },
                        reason: { type: Type.STRING },
                      },
                      required: ['slug', 'reason'],
                    },
                  },
                },
                required: ['summary', 'picks'],
              },
            },
          });
          responseText = (response.text ?? '{}').trim();
          lastErr = null;
          break;
        } catch (err: unknown) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : '';
          const transient = /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|INTERNAL/i.test(msg);
          if (!transient || attempt === 2) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
        }
      }
      if (lastErr) throw lastErr;

      const cleanedJson = responseText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
      const parsed = JSON.parse(cleanedJson) as {
        summary: string;
        extractedFilters?: {
          genres?: string[];
          industries?: string[];
          subtitleLanguage?: string;
          minRating?: number;
          minYear?: number;
          hiddenGemsOnly?: boolean;
        };
        picks?: Array<{ slug: string; reason: string }>;
      };

      const movieBySlug = new Map(catalog.map((m) => [m.slug, m]));
      const resolvedPicks = (parsed.picks ?? [])
        .map((p) => {
          const movie = movieBySlug.get(p.slug);
          return movie ? { movie, reason: p.reason } : null;
        })
        .filter((x): x is { movie: (typeof catalog)[number]; reason: string } => x !== null);

      res.json({
        summary: parsed.summary,
        extractedFilters: parsed.extractedFilters ?? {},
        picks: resolvedPicks,
      });
    } catch (error: unknown) {
      console.error('POST /api/assistant error:', error);
      const message =
        error instanceof Error ? error.message : 'AI Movie Assistant encountered an upstream error.';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CineMatch server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
