import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface StreamingPlatform {
  name: string;
  region: string;
  url: string;
  monetizationType?: string;
  scope?: 'Regional' | 'Global';
  source?: 'JustWatch' | 'Catalog';
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  preferredLanguage: text('preferred_language').notNull().default('English'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const movies = pgTable('movies', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  imdbId: text('imdb_id').notNull().default(''),
  title: text('title').notNull(),
  description: text('description').notNull(),
  spoilerNote: text('spoiler_note').notNull().default(''),
  releaseYear: integer('release_year').notNull(),
  language: text('language').notNull(),
  country: text('country').notNull(),
  industry: text('industry').notNull(),
  durationMins: integer('duration_mins').notNull(),
  director: text('director').notNull(),
  castList: jsonb('cast_list').$type<string[]>().notNull(),
  subtitleLanguages: jsonb('subtitle_languages').$type<string[]>().notNull(),
  dubbedLanguages: jsonb('dubbed_languages').$type<string[]>().notNull(),
  streamingPlatforms: jsonb('streaming_platforms').$type<StreamingPlatform[]>().notNull(),
  avgRating: real('avg_rating').notNull(),
  ratingCount: integer('rating_count').notNull(),
  publicReviewCount: integer('public_review_count'),
  criticReviewCount: integer('critic_review_count'),
  tomatometerScore: integer('tomatometer_score'),
  imdbSyncedAt: timestamp('imdb_synced_at'),
  justwatchUrl: text('justwatch_url'),
  justwatchSyncedAt: timestamp('justwatch_synced_at'),
  popularity: real('popularity').notNull(),
  posterKey: text('poster_key').notNull(),
  trailerUrl: text('trailer_url').notNull(),
  externalUrl: text('external_url').notNull(),
});

export const genres = pgTable('genres', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull(),
});

export const movieGenres = pgTable(
  'movie_genres',
  {
    movieId: integer('movie_id')
      .references(() => movies.id, { onDelete: 'cascade' })
      .notNull(),
    genreId: integer('genre_id')
      .references(() => genres.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.movieId, t.genreId] })],
);

export const ratings = pgTable('ratings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  movieId: integer('movie_id')
    .references(() => movies.id, { onDelete: 'cascade' })
    .notNull(),
  rating: real('rating').notNull(),
  review: text('review').notNull().default(''),
  containsSpoiler: boolean('contains_spoiler').notNull().default(false),
  ratingDate: timestamp('rating_date').defaultNow().notNull(),
});

export const watchlist = pgTable('watchlist', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  movieId: integer('movie_id')
    .references(() => movies.id, { onDelete: 'cascade' })
    .notNull(),
  collectionName: text('collection_name').notNull().default('Weekend Watchlist'),
  addedDate: timestamp('added_date').defaultNow().notNull(),
});

export const userPreferences = pgTable('user_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  preferredGenres: jsonb('preferred_genres').$type<string[]>().notNull(),
  preferredIndustries: jsonb('preferred_industries').$type<string[]>().notNull(),
  preferredLanguages: jsonb('preferred_languages').$type<string[]>().notNull(),
  spoilerFreeDefault: boolean('spoiler_free_default').notNull().default(true),
});

export const groups = pgTable('groups', {
  id: serial('id').primaryKey(),
  groupName: text('group_name').notNull(),
  inviteCode: text('invite_code').notNull().unique(),
  createdBy: integer('created_by')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const groupMembers = pgTable('group_members', {
  id: serial('id').primaryKey(),
  groupId: integer('group_id')
    .references(() => groups.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

export const groupVotes = pgTable('group_votes', {
  id: serial('id').primaryKey(),
  groupId: integer('group_id')
    .references(() => groups.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  movieId: integer('movie_id')
    .references(() => movies.id, { onDelete: 'cascade' })
    .notNull(),
  vote: integer('vote').notNull(),
});

export const usersRelations = relations(users, ({ many, one }) => ({
  ratings: many(ratings),
  watchlist: many(watchlist),
  preferences: one(userPreferences),
}));

export const moviesRelations = relations(movies, ({ many }) => ({
  movieGenres: many(movieGenres),
  ratings: many(ratings),
  watchlist: many(watchlist),
}));

export const genresRelations = relations(genres, ({ many }) => ({
  movieGenres: many(movieGenres),
}));

export const movieGenresRelations = relations(movieGenres, ({ one }) => ({
  movie: one(movies, {
    fields: [movieGenres.movieId],
    references: [movies.id],
  }),
  genre: one(genres, {
    fields: [movieGenres.genreId],
    references: [genres.id],
  }),
}));
