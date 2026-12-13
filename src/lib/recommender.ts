export interface MovieDTO {
  id: number;
  slug: string;
  imdbId: string;
  imdbUrl: string;
  imdbRatingsUrl: string;
  imdbReviewsUrl: string;
  title: string;
  description: string;
  spoilerNote: string;
  releaseYear: number;
  language: string;
  country: string;
  industry: string;
  durationMins: number;
  director: string;
  castList: string[];
  genres: string[];
  subtitleLanguages: string[];
  dubbedLanguages: string[];
  streamingPlatforms: Array<{
    name: string;
    region: string;
    url: string;
    monetizationType?: string;
    scope?: 'Regional' | 'Global';
    source?: 'JustWatch' | 'Catalog';
  }>;
  justwatchUrl: string | null;
  justwatchSyncedAt: string | null;
  avgRating: number;
  ratingCount: number;
  publicReviewCount: number | null;
  criticReviewCount: number | null;
  tomatometerScore: number | null;
  imdbSyncedAt: string | null;
  communityAvgRating: number | null;
  communityRatingCount: number;
  popularity: number;
  posterKey: string;
  trailerUrl: string;
  externalUrl: string;
}

export interface UserRatingInput {
  movieId: number;
  rating: number;
}

export interface UserPreferencesInput {
  preferredGenres: string[];
  preferredIndustries: string[];
  preferredLanguages: string[];
}

export interface RecommendedMovie {
  movie: MovieDTO;
  matchScore: number;
  collaborativeScore: number;
  contentScore: number;
  explanation: string;
}

export interface PersonalityProfile {
  genreBreakdown: Array<{ genre: string; percentage: number }>;
  topLanguages: Array<{ language: string; count: number }>;
  topIndustries: Array<{ industry: string; count: number }>;
  totalSignals: number;
}

const MOOD_GENRE_MAP: Record<string, string[]> = {
  happy: ['Comedy', 'Family', 'Musical'],
  sad: ['Drama', 'Documentary'],
  romantic: ['Romance', 'Musical', 'Drama'],
  excited: ['Action', 'Adventure', 'Thriller', 'Science Fiction'],
  scared: ['Horror', 'Thriller', 'Mystery'],
  relaxed: ['Comedy', 'Family', 'Animation', 'Romance'],
};

/**
 * Simulated peer taste clusters grounded in MovieLens-style collaborative patterns.
 * Real user ratings stored in Cloud SQL are combined with these peer vectors to compute cosine similarity.
 */
const PEER_TASTE_CLUSTERS: Array<{
  label: string;
  industryFocus: string[];
  genreFocus: string[];
  ratingsBySlug: Record<string, number>;
}> = [
  {
    label: 'Seoul & Mumbai Neo-Noir Enthusiasts',
    industryFocus: ['Hallyuwood', 'Bollywood', 'Mollywood', 'Bengali cinema'],
    genreFocus: ['Thriller', 'Mystery', 'Crime'],
    ratingsBySlug: {
      'memories-of-murder': 9.5,
      parasite: 9.4,
      'decision-to-leave': 8.9,
      'the-wailing': 9.0,
      andhadhun: 9.1,
      drishyam: 9.0,
      'baishe-srabon': 8.8,
      aynabaji: 9.1,
    },
  },
  {
    label: 'Global Epic & Sci-Fi Explorers',
    industryFocus: ['Hollywood', 'Tollywood', 'Sandalwood', 'Lollywood'],
    genreFocus: ['Science Fiction', 'Action', 'Adventure', 'Fantasy'],
    ratingsBySlug: {
      interstellar: 9.6,
      arrival: 9.0,
      rrr: 8.9,
      kantara: 8.8,
      'maula-jatt': 8.7,
      'vikram-vedha': 8.8,
      lucia: 8.7,
      'spirited-away': 9.2,
    },
  },
  {
    label: 'Humanist & Regional Gem Curators',
    industryFocus: ['Mollywood', 'Tollywood', 'Bollywood', 'World Auteur', 'Wellywood'],
    genreFocus: ['Drama', 'Romance', 'Comedy', 'Family'],
    ratingsBySlug: {
      'kumbalangi-nights': 9.4,
      'co-kancharapalem': 9.5,
      masaan: 9.2,
      'a-separation': 9.3,
      joyland: 8.8,
      'kaaka-muttai': 9.0,
      'hunt-for-the-wilderpeople': 8.8,
      angrej: 8.6,
    },
  },
  {
    label: 'African & Folkloric Cinema Followers',
    industryFocus: ['Nollywood', 'Ghollywood', 'Bollywood', 'Sandalwood'],
    genreFocus: ['Drama', 'Fantasy', 'Crime', 'Horror'],
    ratingsBySlug: {
      'king-of-boys': 8.8,
      'the-figurine': 8.4,
      'burial-of-kojo': 8.7,
      tumbbad: 9.2,
      deswa: 8.5,
      'free-solo': 8.6,
    },
  },
];

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function generateHybridRecommendations(
  catalog: MovieDTO[],
  userRatings: UserRatingInput[],
  prefs: UserPreferencesInput,
  options?: { mood?: string; limit?: number; excludeRated?: boolean },
): RecommendedMovie[] {
  const limit = options?.limit ?? 12;
  const moodKey = options?.mood?.toLowerCase() ?? '';
  const moodGenres = MOOD_GENRE_MAP[moodKey] ?? [];
  const ratedMap = new Map(userRatings.map((r) => [r.movieId, r.rating]));
  const slugById = new Map(catalog.map((m) => [m.id, m.slug]));

  // Build user rating vector over all slugs for collaborative cosine similarity
  const allSlugs = catalog.map((m) => m.slug);
  const userSlugRatings = new Map<string, number>();
  for (const r of userRatings) {
    const slug = slugById.get(r.movieId);
    if (slug) userSlugRatings.set(slug, r.rating);
  }

  // Also infer soft affinity from rated movies >= 7
  const likedMovies = catalog.filter((m) => (ratedMap.get(m.id) ?? 0) >= 7);
  const likedGenres = new Set<string>(prefs.preferredGenres);
  const likedIndustries = new Set<string>(prefs.preferredIndustries);
  const likedLanguages = new Set<string>(prefs.preferredLanguages);
  const likedDirectors = new Set<string>();

  for (const m of likedMovies) {
    m.genres.forEach((g) => likedGenres.add(g));
    likedIndustries.add(m.industry);
    likedLanguages.add(m.language);
    likedDirectors.add(m.director);
  }

  // Compute similarity to each peer cluster
  const userVec = allSlugs.map((slug) => userSlugRatings.get(slug) ?? 0);
  const clusterWeights = PEER_TASTE_CLUSTERS.map((cluster) => {
    const clusterVec = allSlugs.map((slug) => cluster.ratingsBySlug[slug] ?? 0);
    let sim = cosineSimilarity(userVec, clusterVec);
    // Cold-start fallback from declared preferences
    if (userRatings.length === 0) {
      const genreOverlap = cluster.genreFocus.filter((g) => likedGenres.has(g)).length;
      const indOverlap = cluster.industryFocus.filter((ind) => likedIndustries.has(ind)).length;
      sim = Math.min(1, genreOverlap * 0.25 + indOverlap * 0.25 + 0.15);
    }
    return { cluster, weight: sim };
  });

  const scored: RecommendedMovie[] = [];

  for (const movie of catalog) {
    if (options?.excludeRated && ratedMap.has(movie.id)) {
      continue;
    }

    const matchedMoodGenres = movie.genres.filter((g) => moodGenres.includes(g));
    if (moodGenres.length > 0) {
      if (matchedMoodGenres.length === 0) {
        continue;
      }
      if (
        (moodKey === 'happy' || moodKey === 'relaxed') &&
        (movie.genres.includes('Horror') || movie.genres.includes('Crime'))
      ) {
        continue;
      }
    }

    // 1. Content-Based Score (0..1)
    const genreMatchCount = movie.genres.filter((g) => likedGenres.has(g)).length;
    const genreScore =
      likedGenres.size > 0 ? Math.min(1, genreMatchCount / Math.max(1, Math.min(2, movie.genres.length))) : 0.45;
    const industryScore = likedIndustries.has(movie.industry) ? 1 : 0.15;
    const langMatch =
      likedLanguages.has(movie.language) ||
      movie.subtitleLanguages.some((s) => likedLanguages.has(s)) ||
      movie.dubbedLanguages.some((d) => likedLanguages.has(d))
        ? 1
        : 0.2;
    const directorBonus = likedDirectors.has(movie.director) ? 0.15 : 0;
    const contentScore = Math.min(
      1,
      genreScore * 0.5 + industryScore * 0.25 + langMatch * 0.2 + directorBonus,
    );

    // 2. Collaborative Score (0..1)
    let collabSum = 0;
    let weightTotal = 0;
    let bestPeerLabel = '';
    let bestPeerContrib = 0;

    for (const { cluster, weight } of clusterWeights) {
      const peerRating = cluster.ratingsBySlug[movie.slug];
      if (peerRating !== undefined && weight > 0) {
        const contrib = (peerRating / 10) * weight;
        collabSum += contrib;
        weightTotal += weight;
        if (contrib > bestPeerContrib) {
          bestPeerContrib = contrib;
          bestPeerLabel = cluster.label;
        }
      }
    }
    const collaborativeScore =
      weightTotal > 0 ? Math.min(1, collabSum / weightTotal) : Math.min(1, movie.avgRating / 10);

    // 3. Mood Boost (0..1) — primary genre position boosts fit
    let moodScore = 0;
    if (moodGenres.length > 0) {
      const primaryBonus = moodGenres.includes(movie.genres[0]) ? 0.25 : 0;
      moodScore = Math.min(1, 0.45 + matchedMoodGenres.length * 0.2 + primaryBonus);
    }

    // 4. Quality baseline
    const qualityScore = Math.min(1, movie.avgRating / 10);

    const hybridRaw =
      moodGenres.length > 0
        ? moodScore * 0.55 + contentScore * 0.22 + collaborativeScore * 0.18 + qualityScore * 0.05
        : contentScore * 0.5 + collaborativeScore * 0.4 + qualityScore * 0.1;

    const matchScore = Math.round(Math.min(99, Math.max(48, hybridRaw * 100)));

    // 5. Explainable Recommendation (Section 6.6 & 7.5)
    const reasons: string[] = [];
    if (matchedMoodGenres.length > 0 && moodKey) {
      reasons.push(`Fits your ${moodKey} mood via ${matchedMoodGenres.slice(0, 2).join(' & ')}`);
    }
    const matchingUserGenres = movie.genres.filter((g) => likedGenres.has(g));
    if (matchingUserGenres.length > 0) {
      reasons.push(`matches your interest in ${matchingUserGenres.slice(0, 2).join(' and ')}`);
    }
    if (likedIndustries.has(movie.industry)) {
      reasons.push(`aligned with your ${movie.industry} preference`);
    }
    if (likedDirectors.has(movie.director)) {
      reasons.push(`directed by ${movie.director}, whose work you rated highly`);
    }
    if (bestPeerLabel && collaborativeScore >= 0.78) {
      reasons.push(`highly rated by ${bestPeerLabel.toLowerCase()}`);
    }
    if (movie.popularity <= 55 && movie.avgRating >= 7.7) {
      reasons.push(`critically acclaimed hidden gem (${movie.avgRating.toFixed(1)}/10)`);
    }

    const explanation =
      reasons.length > 0
        ? `Recommended because it ${reasons[0]}${reasons[1] ? ` and ${reasons[1]}` : ''}.`
        : `Recommended for its ${movie.avgRating.toFixed(1)}/10 audience score in ${movie.industry} cinema.`;

    scored.push({
      movie,
      matchScore,
      collaborativeScore: Math.round(collaborativeScore * 100),
      contentScore: Math.round(contentScore * 100),
      explanation: explanation.charAt(0).toUpperCase() + explanation.slice(1),
    });
  }

  return scored.sort((a, b) => b.matchScore - a.matchScore).slice(0, limit);
}

export function getHiddenGems(catalog: MovieDTO[]): Array<MovieDTO & { gemScore: number }> {
  return catalog
    .filter((m) => m.avgRating >= 7.5 && m.popularity <= 62)
    .map((m) => ({
      ...m,
      gemScore: Number(((m.avgRating * 10) - m.popularity * 0.45).toFixed(1)),
    }))
    .sort((a, b) => b.gemScore - a.gemScore);
}

export function computePersonalityProfile(
  catalog: MovieDTO[],
  userRatings: UserRatingInput[],
  prefs: UserPreferencesInput,
  watchlistMovieIds: number[],
): PersonalityProfile {
  const movieById = new Map(catalog.map((m) => [m.id, m]));
  const genreWeights = new Map<string, number>();
  const languageCounts = new Map<string, number>();
  const industryCounts = new Map<string, number>();

  let totalSignals = 0;

  for (const g of prefs.preferredGenres) {
    genreWeights.set(g, (genreWeights.get(g) ?? 0) + 2);
    totalSignals++;
  }
  for (const ind of prefs.preferredIndustries) {
    industryCounts.set(ind, (industryCounts.get(ind) ?? 0) + 2);
  }
  for (const lang of prefs.preferredLanguages) {
    languageCounts.set(lang, (languageCounts.get(lang) ?? 0) + 2);
  }

  for (const r of userRatings) {
    const movie = movieById.get(r.movieId);
    if (!movie) continue;
    const weight = Math.max(0.5, r.rating / 2.5);
    movie.genres.forEach((g) => genreWeights.set(g, (genreWeights.get(g) ?? 0) + weight));
    languageCounts.set(movie.language, (languageCounts.get(movie.language) ?? 0) + 2);
    industryCounts.set(movie.industry, (industryCounts.get(movie.industry) ?? 0) + 2);
    totalSignals++;
  }

  for (const mId of watchlistMovieIds) {
    const movie = movieById.get(mId);
    if (!movie) continue;
    movie.genres.forEach((g) => genreWeights.set(g, (genreWeights.get(g) ?? 0) + 1.5));
    languageCounts.set(movie.language, (languageCounts.get(movie.language) ?? 0) + 1);
    industryCounts.set(movie.industry, (industryCounts.get(movie.industry) ?? 0) + 1);
    totalSignals++;
  }

  const totalGenreWeight = Array.from(genreWeights.values()).reduce((sum, v) => sum + v, 0) || 1;
  const genreBreakdown = Array.from(genreWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([genre, weight]) => ({
      genre,
      percentage: Math.round((weight / totalGenreWeight) * 100),
    }));

  const topLanguages = Array.from(languageCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([language, count]) => ({ language, count: Math.round(count) }));

  const topIndustries = Array.from(industryCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([industry, count]) => ({ industry, count: Math.round(count) }));

  return {
    genreBreakdown,
    topLanguages,
    topIndustries,
    totalSignals,
  };
}
