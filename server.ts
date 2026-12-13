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

  // Public: Catalog & Metadata
  app.get('/api/movies', async (_req, res) => {
    try {
      const allMovies = await getAllMoviesWithGenres();
      res.json({
        movies: allMovies,
        genres: ALL_GENRES,
        internationalIndustries: INTERNATIONAL_INDUSTRIES,
        regionalIndianIndustries: REGIONAL_INDIAN_INDUSTRIES,
        moods: MOOD_PROFILES,
        hiddenGems: getHiddenGems(allMovies),
      });
    } catch (error: unknown) {
      console.error('GET /api/movies error:', error);
      const message = error instanceof Error ? error.message : 'Failed to load catalog';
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
