import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  genres,
  groupMembers,
  groups,
  groupVotes,
  movieGenres,
  movies,
  ratings,
  userPreferences,
  users,
  watchlist,
} from './schema.ts';
import { ALL_GENRES, MOVIE_CATALOG, type MovieSeed } from '../data/catalog.ts';
import type { MovieDTO } from '../lib/recommender.ts';

let catalogSeedPromise: Promise<void> | null = null;

export async function ensureCatalogSeeded(): Promise<void> {
  if (catalogSeedPromise) {
    return catalogSeedPromise;
  }

  catalogSeedPromise = (async () => {
    try {
      for (const g of ALL_GENRES) {
        await db
          .insert(genres)
          .values({ name: g.name, description: g.description })
          .onConflictDoNothing({ target: genres.name });
      }

      const genreRows = await db.select().from(genres);
      const genreIdByName = new Map(genreRows.map((row) => [row.name, row.id]));

      const existingRows = await db
        .select({ id: movies.id, slug: movies.slug, imdbId: movies.imdbId })
        .from(movies);
      const existingBySlug = new Map(existingRows.map((r) => [r.slug, r]));

      for (const m of MOVIE_CATALOG) {
        const existing = existingBySlug.get(m.slug);
        if (existing) {
          if (!existing.imdbId) {
            await db
              .update(movies)
              .set({ imdbId: m.imdbId, externalUrl: m.externalUrl })
              .where(eq(movies.id, existing.id));
          }
          continue;
        }

        const inserted = await db
          .insert(movies)
          .values({
            slug: m.slug,
            imdbId: m.imdbId,
            title: m.title,
            description: m.description,
            spoilerNote: m.spoilerNote,
            releaseYear: m.releaseYear,
            language: m.language,
            country: m.country,
            industry: m.industry,
            durationMins: m.durationMins,
            director: m.director,
            castList: m.castList,
            subtitleLanguages: m.subtitleLanguages,
            dubbedLanguages: m.dubbedLanguages,
            streamingPlatforms: m.streamingPlatforms,
            avgRating: m.avgRating,
            ratingCount: m.ratingCount,
            popularity: m.popularity,
            posterKey: m.posterKey,
            trailerUrl: m.trailerUrl,
            externalUrl: m.externalUrl,
          })
          .onConflictDoNothing({ target: movies.slug })
          .returning({ id: movies.id });

        let movieId = inserted[0]?.id;
        if (!movieId) {
          const found = await db
            .select({ id: movies.id })
            .from(movies)
            .where(eq(movies.slug, m.slug))
            .limit(1);
          movieId = found[0]?.id;
        }

        if (movieId) {
          for (const genreName of m.genres) {
            const genreId = genreIdByName.get(genreName);
            if (genreId) {
              await db
                .insert(movieGenres)
                .values({ movieId, genreId })
                .onConflictDoNothing();
            }
          }
        }
      }
    } catch (error) {
      catalogSeedPromise = null;
      console.error('Failed to seed movie catalog:', error);
      throw new Error('Database catalog initialization failed.', { cause: error });
    }
  })();

  return catalogSeedPromise;
}

export async function getAllMoviesWithGenres(): Promise<MovieDTO[]> {
  try {
    await ensureCatalogSeeded();
    const [movieRows, joinRows, ratingStats] = await Promise.all([
      db.select().from(movies).orderBy(desc(movies.avgRating)),
      db
        .select({
          movieId: movieGenres.movieId,
          genreName: genres.name,
        })
        .from(movieGenres)
        .innerJoin(genres, eq(movieGenres.genreId, genres.id)),
      db
        .select({
          movieId: ratings.movieId,
          avgScore: sql<number>`AVG(${ratings.rating})`,
          voteCount: sql<number>`COUNT(${ratings.id})`,
        })
        .from(ratings)
        .groupBy(ratings.movieId),
    ]);

    const genresByMovieId = new Map<number, string[]>();
    for (const row of joinRows) {
      const existing = genresByMovieId.get(row.movieId) ?? [];
      existing.push(row.genreName);
      genresByMovieId.set(row.movieId, existing);
    }

    const communityStatsByMovieId = new Map<
      number,
      { avg: number; count: number }
    >();
    for (const stat of ratingStats) {
      const count = Number(stat.voteCount ?? 0);
      if (count > 0) {
        communityStatsByMovieId.set(stat.movieId, {
          avg: Number(Number(stat.avgScore).toFixed(1)),
          count,
        });
      }
    }

    return movieRows.map((m) => {
      const imdbId = m.imdbId || '';
      const imdbBase = imdbId ? `https://www.imdb.com/title/${imdbId}/` : m.externalUrl;
      const community = communityStatsByMovieId.get(m.id);

      return {
        id: m.id,
        slug: m.slug,
        imdbId,
        imdbUrl: imdbBase,
        imdbRatingsUrl: imdbId ? `https://www.imdb.com/title/${imdbId}/ratings/` : m.externalUrl,
        imdbReviewsUrl: imdbId ? `https://www.imdb.com/title/${imdbId}/reviews/` : m.externalUrl,
        title: m.title,
        description: m.description,
        spoilerNote: m.spoilerNote,
        releaseYear: m.releaseYear,
        language: m.language,
        country: m.country,
        industry: m.industry,
        durationMins: m.durationMins,
        director: m.director,
        castList: m.castList,
        genres: genresByMovieId.get(m.id) ?? [],
        subtitleLanguages: m.subtitleLanguages,
        dubbedLanguages: m.dubbedLanguages,
        streamingPlatforms: m.streamingPlatforms,
        justwatchUrl: m.justwatchUrl ?? null,
        justwatchSyncedAt: m.justwatchSyncedAt ? m.justwatchSyncedAt.toISOString() : null,
        avgRating: m.avgRating,
        ratingCount: m.ratingCount,
        publicReviewCount: m.publicReviewCount ?? null,
        criticReviewCount: m.criticReviewCount ?? null,
        tomatometerScore: m.tomatometerScore ?? null,
        imdbSyncedAt: m.imdbSyncedAt ? m.imdbSyncedAt.toISOString() : null,
        communityAvgRating: community ? community.avg : null,
        communityRatingCount: community ? community.count : 0,
        popularity: m.popularity,
        posterKey: m.posterKey,
        trailerUrl: m.trailerUrl,
        externalUrl: m.externalUrl,
      };
    });
  } catch (error) {
    console.error('Database query failed (getAllMoviesWithGenres):', error);
    throw new Error('Failed to load movies from database.', { cause: error });
  }
}

export async function insertImportedMovie(seed: MovieSeed): Promise<number> {
  try {
    const existing = await db
      .select({ id: movies.id })
      .from(movies)
      .where(eq(movies.imdbId, seed.imdbId))
      .limit(1);
    if (existing.length > 0) {
      return existing[0].id;
    }

    const [inserted] = await db
      .insert(movies)
      .values({
        slug: seed.slug,
        imdbId: seed.imdbId,
        title: seed.title,
        description: seed.description,
        spoilerNote: seed.spoilerNote,
        releaseYear: seed.releaseYear,
        language: seed.language,
        country: seed.country,
        industry: seed.industry,
        durationMins: seed.durationMins,
        director: seed.director,
        castList: seed.castList,
        subtitleLanguages: seed.subtitleLanguages,
        dubbedLanguages: seed.dubbedLanguages,
        streamingPlatforms: seed.streamingPlatforms,
        avgRating: seed.avgRating,
        ratingCount: seed.ratingCount,
        popularity: seed.popularity,
        posterKey: seed.posterKey,
        trailerUrl: seed.trailerUrl,
        externalUrl: seed.externalUrl,
      })
      .onConflictDoNothing({ target: movies.slug })
      .returning({ id: movies.id });

    const movieId =
      inserted?.id ??
      (await db.select({ id: movies.id }).from(movies).where(eq(movies.slug, seed.slug)).limit(1))[0]
        ?.id;

    if (movieId) {
      const genreRows = await db.select().from(genres);
      const genreIdByName = new Map(genreRows.map((row) => [row.name, row.id]));
      for (const genreName of seed.genres) {
        const gId = genreIdByName.get(genreName);
        if (gId) {
          await db
            .insert(movieGenres)
            .values({ movieId, genreId: gId })
            .onConflictDoNothing();
        }
      }
    }

    return movieId ?? 0;
  } catch (error) {
    console.error('Database insert failed (insertImportedMovie):', error);
    throw new Error('Failed to save imported IMDb movie.', { cause: error });
  }
}

export async function getOrCreateUser(uid: string, email: string, name?: string) {
  try {
    const safeName = name && name.trim().length > 0 ? name.trim() : email.split('@')[0] || 'Cinephile';
    const result = await db
      .insert(users)
      .values({ uid, email, name: safeName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, name: safeName },
      })
      .returning();

    const user = result[0];

    await db
      .insert(userPreferences)
      .values({
        userId: user.id,
        preferredGenres: ['Thriller', 'Science Fiction', 'Drama'],
        preferredIndustries: ['Hollywood', 'Hallyuwood', 'Bollywood', 'Mollywood'],
        preferredLanguages: ['English', 'Hindi', 'Korean'],
        spoilerFreeDefault: true,
      })
      .onConflictDoNothing({ target: userPreferences.userId });

    return user;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function getUserBundle(userId: number) {
  try {
    const [prefsRows, ratingRows, watchlistRows] = await Promise.all([
      db.select().from(userPreferences).where(eq(userPreferences.userId, userId)).limit(1),
      db
        .select({
          id: ratings.id,
          movieId: ratings.movieId,
          rating: ratings.rating,
          review: ratings.review,
          containsSpoiler: ratings.containsSpoiler,
          ratingDate: ratings.ratingDate,
        })
        .from(ratings)
        .where(eq(ratings.userId, userId))
        .orderBy(desc(ratings.ratingDate)),
      db
        .select({
          id: watchlist.id,
          movieId: watchlist.movieId,
          collectionName: watchlist.collectionName,
          addedDate: watchlist.addedDate,
        })
        .from(watchlist)
        .where(eq(watchlist.userId, userId))
        .orderBy(desc(watchlist.addedDate)),
    ]);

    return {
      preferences: prefsRows[0] ?? {
        preferredGenres: ['Thriller', 'Science Fiction', 'Drama'],
        preferredIndustries: ['Hollywood', 'Hallyuwood', 'Bollywood', 'Mollywood'],
        preferredLanguages: ['English', 'Hindi', 'Korean'],
        spoilerFreeDefault: true,
      },
      ratings: ratingRows,
      watchlist: watchlistRows,
    };
  } catch (error) {
    console.error('Database query failed (getUserBundle):', error);
    throw new Error('Failed to load user workspace data.', { cause: error });
  }
}

export async function upsertUserPreferences(
  userId: number,
  data: {
    preferredGenres: string[];
    preferredIndustries: string[];
    preferredLanguages: string[];
    spoilerFreeDefault: boolean;
  },
) {
  try {
    const res = await db
      .insert(userPreferences)
      .values({
        userId,
        preferredGenres: data.preferredGenres,
        preferredIndustries: data.preferredIndustries,
        preferredLanguages: data.preferredLanguages,
        spoilerFreeDefault: data.spoilerFreeDefault,
      })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: {
          preferredGenres: data.preferredGenres,
          preferredIndustries: data.preferredIndustries,
          preferredLanguages: data.preferredLanguages,
          spoilerFreeDefault: data.spoilerFreeDefault,
        },
      })
      .returning();
    return res[0];
  } catch (error) {
    console.error('Database update failed (upsertUserPreferences):', error);
    throw new Error('Failed to save preferences.', { cause: error });
  }
}

export async function upsertMovieRating(
  userId: number,
  movieId: number,
  ratingVal: number,
  review: string,
  containsSpoiler: boolean,
) {
  try {
    const existing = await db
      .select()
      .from(ratings)
      .where(and(eq(ratings.userId, userId), eq(ratings.movieId, movieId)))
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(ratings)
        .set({
          rating: ratingVal,
          review,
          containsSpoiler,
          ratingDate: new Date(),
        })
        .where(eq(ratings.id, existing[0].id))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(ratings)
      .values({
        userId,
        movieId,
        rating: ratingVal,
        review,
        containsSpoiler,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database insert failed (upsertMovieRating):', error);
    throw new Error('Failed to save movie rating.', { cause: error });
  }
}

export async function getReviewsForMovie(movieId: number) {
  try {
    return await db
      .select({
        id: ratings.id,
        userName: users.name,
        rating: ratings.rating,
        review: ratings.review,
        containsSpoiler: ratings.containsSpoiler,
        ratingDate: ratings.ratingDate,
      })
      .from(ratings)
      .innerJoin(users, eq(ratings.userId, users.id))
      .where(eq(ratings.movieId, movieId))
      .orderBy(desc(ratings.ratingDate))
      .limit(20);
  } catch (error) {
    console.error('Database query failed (getReviewsForMovie):', error);
    throw new Error('Failed to load movie reviews.', { cause: error });
  }
}

export async function addToWatchlist(userId: number, movieId: number, collectionName: string) {
  try {
    const existing = await db
      .select()
      .from(watchlist)
      .where(
        and(
          eq(watchlist.userId, userId),
          eq(watchlist.movieId, movieId),
          eq(watchlist.collectionName, collectionName),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      return existing[0];
    }

    const inserted = await db
      .insert(watchlist)
      .values({ userId, movieId, collectionName })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database insert failed (addToWatchlist):', error);
    throw new Error('Failed to add movie to watchlist.', { cause: error });
  }
}

export async function removeFromWatchlist(userId: number, watchlistId: number) {
  try {
    await db
      .delete(watchlist)
      .where(and(eq(watchlist.id, watchlistId), eq(watchlist.userId, userId)));
  } catch (error) {
    console.error('Database delete failed (removeFromWatchlist):', error);
    throw new Error('Failed to remove movie from watchlist.', { cause: error });
  }
}

export async function createMovieGroup(userId: number, groupName: string) {
  try {
    const inviteCode = `CM-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const [group] = await db
      .insert(groups)
      .values({
        groupName,
        inviteCode,
        createdBy: userId,
      })
      .returning();

    await db.insert(groupMembers).values({
      groupId: group.id,
      userId,
    });

    return group;
  } catch (error) {
    console.error('Database insert failed (createMovieGroup):', error);
    throw new Error('Failed to create movie group.', { cause: error });
  }
}

export async function joinMovieGroupByCode(userId: number, inviteCode: string) {
  try {
    const found = await db
      .select()
      .from(groups)
      .where(eq(groups.inviteCode, inviteCode.trim().toUpperCase()))
      .limit(1);

    if (found.length === 0) {
      return null;
    }

    const group = found[0];
    const existingMember = await db
      .select()
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, userId)))
      .limit(1);

    if (existingMember.length === 0) {
      await db.insert(groupMembers).values({ groupId: group.id, userId });
    }

    return group;
  } catch (error) {
    console.error('Database join failed (joinMovieGroupByCode):', error);
    throw new Error('Failed to join movie group.', { cause: error });
  }
}

export async function getUserGroupsWithConsensus(userId: number) {
  try {
    const memberships = await db
      .select({ groupId: groupMembers.groupId })
      .from(groupMembers)
      .where(eq(groupMembers.userId, userId));

    if (memberships.length === 0) {
      return [];
    }

    const groupIds = memberships.map((m) => m.groupId);
    const groupRows = await db.select().from(groups).where(inArray(groups.id, groupIds));
    const memberRows = await db
      .select({
        groupId: groupMembers.groupId,
        userId: users.id,
        name: users.name,
      })
      .from(groupMembers)
      .innerJoin(users, eq(groupMembers.userId, users.id))
      .where(inArray(groupMembers.groupId, groupIds));

    const voteRows = await db
      .select()
      .from(groupVotes)
      .where(inArray(groupVotes.groupId, groupIds));

    const prefRows = await db
      .select()
      .from(userPreferences)
      .where(
        inArray(
          userPreferences.userId,
          memberRows.map((m) => m.userId),
        ),
      );

    return groupRows.map((g) => {
      const members = memberRows.filter((m) => m.groupId === g.id);
      const votes = voteRows.filter((v) => v.groupId === g.id);
      const memberIds = new Set(members.map((m) => m.userId));
      const memberPrefs = prefRows.filter((p) => memberIds.has(p.userId));

      const voteScoreByMovie = new Map<number, number>();
      const myVotesByMovie = new Map<number, number>();

      for (const v of votes) {
        voteScoreByMovie.set(v.movieId, (voteScoreByMovie.get(v.movieId) ?? 0) + v.vote);
        if (v.userId === userId) {
          myVotesByMovie.set(v.movieId, v.vote);
        }
      }

      return {
        id: g.id,
        groupName: g.groupName,
        inviteCode: g.inviteCode,
        members: members.map((m) => ({ userId: m.userId, name: m.name })),
        voteScoreByMovie: Object.fromEntries(voteScoreByMovie),
        myVotesByMovie: Object.fromEntries(myVotesByMovie),
        memberPrefs: memberPrefs.map((p) => ({
          preferredGenres: p.preferredGenres,
          preferredIndustries: p.preferredIndustries,
          preferredLanguages: p.preferredLanguages,
        })),
      };
    });
  } catch (error) {
    console.error('Database query failed (getUserGroupsWithConsensus):', error);
    throw new Error('Failed to load group movie nights.', { cause: error });
  }
}

export async function castGroupVote(
  userId: number,
  groupId: number,
  movieId: number,
  vote: number,
) {
  try {
    const member = await db
      .select()
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
      .limit(1);

    if (member.length === 0) {
      throw new Error('You must be a member of this group to vote.');
    }

    const existing = await db
      .select()
      .from(groupVotes)
      .where(
        and(
          eq(groupVotes.groupId, groupId),
          eq(groupVotes.userId, userId),
          eq(groupVotes.movieId, movieId),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db
        .update(groupVotes)
        .set({ vote })
        .where(eq(groupVotes.id, existing[0].id))
        .returning();
      return updated;
    }

    const [inserted] = await db
      .insert(groupVotes)
      .values({ groupId, userId, movieId, vote })
      .returning();
    return inserted;
  } catch (error) {
    console.error('Database vote failed (castGroupVote):', error);
    throw new Error('Failed to record group vote.', { cause: error });
  }
}
