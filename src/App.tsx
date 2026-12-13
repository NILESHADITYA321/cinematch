import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Dices,
  EyeOff,
  Eye,
  LogOut,
  Search,
  Sparkles,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import type {
  MovieDTO,
  PersonalityProfile,
  RecommendedMovie,
} from './lib/recommender';
import {
  ALL_GENRES,
  INTERNATIONAL_INDUSTRIES,
  MOOD_PROFILES,
  REGIONAL_INDIAN_INDUSTRIES,
} from './data/catalog';
import { MovieCard } from './components/MovieCard';
import { MovieDetailModal } from './components/MovieDetailModal';
import { AiAssistantPanel } from './components/AiAssistantPanel';
import { GlobalExplorerView } from './components/GlobalExplorerView';
import { MovieFaceOffView } from './components/MovieFaceOffView';
import {
  WatchlistAndProfileView,
  type WatchlistEntry,
} from './components/WatchlistAndProfileView';
import { GroupMovieNightView } from './components/GroupMovieNightView';

type ActiveTab = 'discover' | 'explorer' | 'faceoff' | 'watchlist' | 'groups';

interface UserRatingRecord {
  id: number;
  movieId: number;
  rating: number;
  review: string;
  containsSpoiler: boolean;
}

interface UserPrefsState {
  preferredGenres: string[];
  preferredIndustries: string[];
  preferredLanguages: string[];
  spoilerFreeDefault: boolean;
}

const DEFAULT_COLLECTIONS = [
  'Weekend Watchlist',
  'Must-Watch Classics',
  'Korean Thriller Collection',
  'Underrated Bollywood Movies',
  'Favourite Action Movies',
];

const DEFAULT_PREFS: UserPrefsState = {
  preferredGenres: ['Thriller', 'Science Fiction', 'Drama'],
  preferredIndustries: ['Hollywood', 'Hallyuwood', 'Bollywood', 'Mollywood'],
  preferredLanguages: ['English', 'Hindi', 'Korean'],
  spoilerFreeDefault: true,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('discover');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [movies, setMovies] = useState<MovieDTO[]>([]);
  const [hiddenGems, setHiddenGems] = useState<Array<MovieDTO & { gemScore: number }>>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [recommendations, setRecommendations] = useState<RecommendedMovie[]>([]);
  const [collectionRecs, setCollectionRecs] = useState<RecommendedMovie[]>([]);
  const [personality, setPersonality] = useState<PersonalityProfile>({
    genreBreakdown: [],
    topLanguages: [],
    topIndustries: [],
    totalSignals: 0,
  });

  const [selectedMood, setSelectedMood] = useState<string>('');
  const [discoverSearch, setDiscoverSearch] = useState<string>('');
  const [spoilerFreeMode, setSpoilerFreeMode] = useState<boolean>(true);
  const [preferences, setPreferences] = useState<UserPrefsState>(DEFAULT_PREFS);
  const [userRatings, setUserRatings] = useState<UserRatingRecord[]>([]);
  const [watchlistEntries, setWatchlistEntries] = useState<WatchlistEntry[]>([]);
  const [customCollections, setCustomCollections] = useState<string[]>(DEFAULT_COLLECTIONS);

  const [selectedMovie, setSelectedMovie] = useState<MovieDTO | null>(null);
  const [faceOffPair, setFaceOffPair] = useState<[number, number]>([1, 4]);
  const [randomGenreFilter, setRandomGenreFilter] = useState<string>('All');
  const [randomIndustryFilter, setRandomIndustryFilter] = useState<string>('All');
  const [showAllRecs, setShowAllRecs] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/movies');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load movies.');
      const list = Array.isArray(data.movies) ? (data.movies as MovieDTO[]) : [];
      setMovies(list);
      setHiddenGems(Array.isArray(data.hiddenGems) ? data.hiddenGems : []);
      setFaceOffPair((prev) => {
        if (prev[0] && prev[1] && list.some((m) => m.id === prev[0]) && list.some((m) => m.id === prev[1])) {
          return prev;
        }
        return list.length >= 2 ? [list[0].id, list[1].id] : prev;
      });
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to load catalog.');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  // Load initial catalog from Cloud SQL backend
  useEffect(() => {
    setCatalogLoading(true);
    loadCatalog();
  }, [loadCatalog]);

  // Auth state observer
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Sync user bundle from Cloud SQL when signed in
  const refreshUserBundle = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const res = await authFetch('/api/me');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to sync user account.');

      if (data.preferences) {
        setPreferences(data.preferences);
        setSpoilerFreeMode(Boolean(data.preferences.spoilerFreeDefault));
      }
      if (Array.isArray(data.ratings)) {
        setUserRatings(data.ratings);
      }
      if (Array.isArray(data.watchlist)) {
        setWatchlistEntries(data.watchlist);
        const foundCols = new Set(DEFAULT_COLLECTIONS);
        data.watchlist.forEach((w: WatchlistEntry) => foundCols.add(w.collectionName));
        setCustomCollections(Array.from(foundCols));
      }
      if (data.personality) {
        setPersonality(data.personality);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Account sync error.');
    }
  }, [showToast]);

  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser) {
      refreshUserBundle();
    } else {
      // Guest defaults
      setPreferences(DEFAULT_PREFS);
      setUserRatings([]);
      setWatchlistEntries([]);
    }
  }, [authReady, firebaseUser, refreshUserBundle]);

  // Compute Hybrid Recommendations whenever mood, preferences, ratings, or watchlist changes
  useEffect(() => {
    if (movies.length === 0) return;
    let active = true;
    fetch('/api/recommendations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mood: selectedMood || undefined,
        preferredGenres: preferences.preferredGenres,
        preferredIndustries: preferences.preferredIndustries,
        preferredLanguages: preferences.preferredLanguages,
        localRatings: userRatings.map((r) => ({ movieId: r.movieId, rating: r.rating })),
        localWatchlistIds: watchlistEntries.map((w) => w.movieId),
        limit: 12,
      }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data.recommendations)) {
          setRecommendations(data.recommendations);
        }
        if (data.personality) {
          setPersonality(data.personality);
        }
      })
      .catch(() => {
        // Ignore transient recompute error if catalog already rendered
      });

    return () => {
      active = false;
    };
  }, [movies.length, selectedMood, preferences, userRatings, watchlistEntries]);

  // Compute recommendations specifically from saved watchlist items
  useEffect(() => {
    if (movies.length === 0 || watchlistEntries.length === 0) {
      setCollectionRecs([]);
      return;
    }
    const savedMovies = movies.filter((m) => watchlistEntries.some((w) => w.movieId === m.id));
    const savedGenres = Array.from(new Set(savedMovies.flatMap((m) => m.genres)));
    const savedIndustries = Array.from(new Set(savedMovies.map((m) => m.industry)));
    const savedLangs = Array.from(new Set(savedMovies.map((m) => m.language)));

    fetch('/api/recommendations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        preferredGenres: savedGenres,
        preferredIndustries: savedIndustries,
        preferredLanguages: savedLangs,
        localRatings: savedMovies.map((m) => ({ movieId: m.id, rating: 9 })),
        limit: 6,
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.recommendations)) {
          const savedIds = new Set(watchlistEntries.map((w) => w.movieId));
          setCollectionRecs(
            (data.recommendations as RecommendedMovie[]).filter(
              (rec) => !savedIds.has(rec.movie.id),
            ),
          );
        }
      })
      .catch(() => {});
  }, [movies, watchlistEntries]);

  const savedMovieIds = useMemo(
    () => new Set(watchlistEntries.map((w) => w.movieId)),
    [watchlistEntries],
  );

  const comparedIds = useMemo(() => new Set(faceOffPair), [faceOffPair]);

  const ratingByMovieId = useMemo(() => {
    const map = new Map<number, UserRatingRecord>();
    userRatings.forEach((r) => map.set(r.movieId, r));
    return map;
  }, [userRatings]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in with Google.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google Sign-In was cancelled.');
    }
  };

  const handleSignOut = async () => {
    await logOut();
    showToast('Signed out.');
  };

  const handleToggleWatchlist = async (movie: MovieDTO) => {
    const existing = watchlistEntries.find((w) => w.movieId === movie.id);

    if (!firebaseUser) {
      if (existing) {
        setWatchlistEntries((prev) => prev.filter((w) => w.movieId !== movie.id));
        showToast(`Removed "${movie.title}" from session watchlist.`);
      } else {
        setWatchlistEntries((prev) => [
          { id: Date.now(), movieId: movie.id, collectionName: 'Weekend Watchlist' },
          ...prev,
        ]);
        showToast(`Saved "${movie.title}" locally. Sign in to sync across devices.`);
      }
      return;
    }

    try {
      if (existing) {
        const matchingEntries = watchlistEntries.filter((w) => w.movieId === movie.id);
        for (const entry of matchingEntries) {
          const res = await authFetch(`/api/watchlist/${entry.id}`, { method: 'DELETE' });
          if (!res.ok) throw new Error('Failed to remove from watchlist.');
        }
        setWatchlistEntries((prev) => prev.filter((w) => w.movieId !== movie.id));
        showToast(`Removed "${movie.title}" from watchlist.`);
      } else {
        const res = await authFetch('/api/watchlist', {
          method: 'POST',
          body: JSON.stringify({ movieId: movie.id, collectionName: 'Weekend Watchlist' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save to watchlist.');
        await refreshUserBundle();
        showToast(`Saved "${movie.title}" to Weekend Watchlist.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Watchlist update failed.');
    }
  };

  const handleSaveToCollection = async (movie: MovieDTO, collectionName: string) => {
    const duplicate = watchlistEntries.some(
      (w) => w.movieId === movie.id && w.collectionName === collectionName,
    );
    if (duplicate) {
      showToast(`"${movie.title}" is already in ${collectionName}.`);
      return;
    }

    if (!firebaseUser) {
      setWatchlistEntries((prev) => [
        { id: Date.now(), movieId: movie.id, collectionName },
        ...prev,
      ]);
      showToast(`Saved "${movie.title}" to ${collectionName} (session).`);
      return;
    }

    try {
      const res = await authFetch('/api/watchlist', {
        method: 'POST',
        body: JSON.stringify({ movieId: movie.id, collectionName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save to watchlist.');
      await refreshUserBundle();
      showToast(`Saved "${movie.title}" to ${collectionName}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Watchlist update failed.');
    }
  };

  const handleRemoveWatchlistEntry = async (entryId: number) => {
    if (!firebaseUser) {
      setWatchlistEntries((prev) => prev.filter((w) => w.id !== entryId));
      return;
    }
    try {
      const res = await authFetch(`/api/watchlist/${entryId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to remove watchlist item.');
      setWatchlistEntries((prev) => prev.filter((w) => w.id !== entryId));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Remove failed.');
    }
  };

  const handleSubmitRating = async (
    movieId: number,
    rating: number,
    review: string,
    containsSpoiler: boolean,
  ) => {
    if (!firebaseUser) {
      setUserRatings((prev) => {
        const others = prev.filter((r) => r.movieId !== movieId);
        return [{ id: Date.now(), movieId, rating, review, containsSpoiler }, ...others];
      });
      showToast('Rating applied to your session recommendations. Sign in to save permanently.');
      return;
    }

    const res = await authFetch('/api/ratings', {
      method: 'POST',
      body: JSON.stringify({ movieId, rating, review, containsSpoiler }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to submit rating.');
    await Promise.all([refreshUserBundle(), loadCatalog()]);
  };

  const handleSavePreferences = async (nextPrefs: UserPrefsState) => {
    setPreferences(nextPrefs);
    setSpoilerFreeMode(nextPrefs.spoilerFreeDefault);
    if (!firebaseUser) {
      showToast('Preferences applied for this session. Sign in to save permanently.');
      return;
    }
    const res = await authFetch('/api/me/preferences', {
      method: 'PUT',
      body: JSON.stringify(nextPrefs),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save preferences.');
    await refreshUserBundle();
  };

  const handleToggleCompare = (movie: MovieDTO) => {
    if (faceOffPair[0] === movie.id || faceOffPair[1] === movie.id) {
      setActiveTab('faceoff');
      return;
    }
    setFaceOffPair((prev) => [prev[1], movie.id]);
    showToast(`Added "${movie.title}" to Movie Face-Off.`);
  };

  const handlePickRandomMovie = () => {
    const pool = movies.filter((m) => {
      if (randomGenreFilter !== 'All' && !m.genres.includes(randomGenreFilter)) return false;
      if (randomIndustryFilter !== 'All' && m.industry !== randomIndustryFilter) return false;
      if (selectedMood) {
        const moodObj = MOOD_PROFILES.find((mp) => mp.id === selectedMood);
        if (moodObj && !m.genres.some((g) => (moodObj.genres as readonly string[]).includes(g))) {
          return false;
        }
      }
      return true;
    });

    const source = pool.length > 0 ? pool : movies;
    if (source.length === 0) return;
    const picked = source[Math.floor(Math.random() * source.length)];
    setSelectedMovie(picked);
  };

  const filteredRecommendations = useMemo(() => {
    if (!discoverSearch.trim()) return recommendations;
    const q = discoverSearch.trim().toLowerCase();
    return recommendations.filter((r) => {
      const m = r.movie;
      return `${m.title} ${m.director} ${m.industry} ${m.language} ${m.genres.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [recommendations, discoverSearch]);

  const allIndustries = useMemo(
    () => [
      ...INTERNATIONAL_INDUSTRIES.map((i) => i.name),
      ...REGIONAL_INDIAN_INDUSTRIES.map((i) => i.name),
    ],
    [],
  );

  return (
    <div className="min-h-screen bg-[#08090B] text-[#F3F1EC]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#08090B]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-6 py-4">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            className="font-display text-xl font-semibold tracking-tight text-[#F3F1EC] whitespace-nowrap shrink-0"
          >
            CineMatch
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#A39F97]"
          >
            {[
              { id: 'discover', label: 'Discover' },
              { id: 'explorer', label: 'Global Explorer' },
              { id: 'faceoff', label: 'Face-Off' },
              { id: 'watchlist', label: 'Watchlist' },
              { id: 'groups', label: 'Group Night' },
            ].map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id as ActiveTab)}
                  className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#E5A93B] text-[#F3F1EC]'
                      : 'border-transparent hover:text-[#F3F1EC]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {firebaseUser ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.12] bg-[#111318] px-4 text-xs font-medium text-[#F3F1EC] transition-colors hover:border-[#E5A93B] hover:text-[#E5A93B] whitespace-nowrap shrink-0"
              >
                <span className="max-w-[120px] truncate">
                  {firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Account'}
                </span>
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex h-10 items-center rounded-lg bg-[#E5A93B] px-5 text-xs font-semibold text-[#08090B] transition-colors hover:bg-[#F0BE5C] whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Mobile single-line scrollable nav strip */}
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-5 overflow-x-auto border-t border-white/[0.06] px-6 py-2.5 text-xs font-medium text-[#A39F97] md:hidden"
        >
          {[
            { id: 'discover', label: 'Discover' },
            { id: 'explorer', label: 'Global Explorer' },
            { id: 'faceoff', label: 'Face-Off' },
            { id: 'watchlist', label: 'Watchlist' },
            { id: 'groups', label: 'Group Night' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id as ActiveTab)}
              className={`whitespace-nowrap shrink-0 ${
                activeTab === item.id ? 'font-semibold text-[#E5A93B]' : 'text-[#A39F97]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Viewport Container */}
      <main className="mx-auto max-w-[1280px] px-6 py-10">
        {catalogError && (
          <div
            role="alert"
            className="mb-8 rounded-xl border border-red-500/30 bg-red-950/25 p-4 text-sm text-red-200"
          >
            {catalogError}
          </div>
        )}

        {activeTab === 'discover' && (
          <div className="space-y-14">
            {/* Split-Screen Editorial Hero */}
            <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
              <div className="flex flex-col justify-between py-2 lg:col-span-6">
                <div>
                  <p className="text-xs font-medium tracking-wide text-[#E5A93B]">
                    Global &amp; Regional Cinema Discovery
                  </p>
                  <h1 className="headline-balance font-display mt-3 text-4xl font-semibold leading-[1.1] tracking-tight text-[#F3F1EC] sm:text-5xl">
                    Discover cinema beyond the obvious
                  </h1>
                  <p className="mt-4 max-w-xl text-base leading-relaxed text-[#B5B0A6]">
                    CineMatch pairs hybrid collaborative and content-based recommendations with
                    explainable match reasoning across 15 world and regional Indian film
                    industries—from Hallyuwood and Hollywood to Mollywood, Tollywood, and
                    Nollywood.
                  </p>
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <a
                    href="#ai-assistant"
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#E5A93B] px-5 text-sm font-semibold text-[#08090B] transition-colors hover:bg-[#F0BE5C] whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    Ask Movie Assistant
                  </a>

                  <button
                    type="button"
                    onClick={handlePickRandomMovie}
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/[0.14] bg-[#111318] px-5 text-sm font-medium text-[#F3F1EC] transition-colors hover:border-[#E5A93B] hover:text-[#E5A93B] whitespace-nowrap shrink-0"
                  >
                    <Dices className="h-4 w-4" aria-hidden="true" />
                    Random Movie Picker
                  </button>
                </div>
              </div>

              <div className="relative min-h-[280px] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111318] lg:col-span-6">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_global_cinema_1797174529419.jpg"
                    alt="Arthouse cinema screening room with warm projector beam"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[280px] items-center justify-center bg-gradient-to-br from-[#1B1D24] to-[#08090B] p-8">
                    <p className="font-display text-2xl text-[#E5A93B]">CineMatch Screening Room</p>
                  </div>
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08090B]/90 via-black/30 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                  <div>
                    <p className="text-xs text-[#E5A93B]">Curated World Cinema</p>
                    <p className="font-display mt-0.5 text-lg font-medium text-[#F3F1EC]">
                      Subtitled, dubbed, and spoiler-protected discovery
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('explorer')}
                    className="rounded-lg border border-white/20 bg-[#08090B]/80 px-3.5 py-2 text-xs font-medium text-[#F3F1EC] backdrop-blur-sm transition-colors hover:border-[#E5A93B] hover:text-[#E5A93B] whitespace-nowrap shrink-0"
                  >
                    Explore Global Cinema
                  </button>
                </div>
              </div>
            </section>

            {/* Full-Width 4-Column Summary Strip below Hero Split */}
            <section className="grid grid-cols-2 gap-6 border-y border-white/[0.08] py-6 md:grid-cols-4">
              <div>
                <p className="font-mono-tabular text-2xl font-semibold text-[#F3F1EC]">16</p>
                <p className="mt-1 text-xs text-[#9C9890]">
                  Global &amp; regional cinema hubs
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-2xl font-semibold text-[#F3F1EC]">16</p>
                <p className="mt-1 text-xs text-[#9C9890]">
                  Multi-label cinema genres indexed
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-2xl font-semibold text-[#F3F1EC]">6</p>
                <p className="mt-1 text-xs text-[#9C9890]">
                  Mood profiles blended with taste DNA
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-2xl font-semibold text-[#E5A93B]">
                  {spoilerFreeMode ? 'Protected' : 'Open'}
                </p>
                <p className="mt-1 text-xs text-[#9C9890]">
                  Spoiler-Free review &amp; ending guard
                </p>
              </div>
            </section>

            {/* Workspace Toolbar: Mood Selector, Search, Random Filters, Spoiler-Free Mode */}
            <section className="space-y-4">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#111318] p-1">
                  <button
                    type="button"
                    onClick={() => setSelectedMood('')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      selectedMood === ''
                        ? 'bg-[#E5A93B] text-[#08090B]'
                        : 'text-[#B5B0A6] hover:text-[#F3F1EC]'
                    }`}
                  >
                    All Moods
                  </button>
                  {MOOD_PROFILES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMood(m.id)}
                      title={m.summary}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        selectedMood === m.id
                          ? 'bg-[#E5A93B] text-[#08090B]'
                          : 'text-[#B5B0A6] hover:text-[#F3F1EC]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8D8981]"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={discoverSearch}
                      onChange={(e) => setDiscoverSearch(e.target.value)}
                      placeholder="Filter picks..."
                      className="h-9 w-48 rounded-lg border border-white/[0.1] bg-[#111318] pl-8 pr-3 text-xs text-[#F3F1EC] placeholder-[#78746C] focus:border-[#E5A93B] focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setSpoilerFreeMode((v) => !v)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      spoilerFreeMode
                        ? 'border-[#E5A93B]/50 bg-[#E5A93B]/10 text-[#E5A93B]'
                        : 'border-white/[0.1] bg-[#111318] text-[#B5B0A6]'
                    }`}
                  >
                    {spoilerFreeMode ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Spoiler-Free: {spoilerFreeMode ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              {/* Random Picker Constraints Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#111318]/60 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium text-[#C7C2B8]">Random Picker Scope:</span>
                  <select
                    aria-label="Random picker genre"
                    value={randomGenreFilter}
                    onChange={(e) => setRandomGenreFilter(e.target.value)}
                    className="h-8 rounded-lg border border-white/[0.1] bg-[#08090B] px-2.5 text-xs text-[#F3F1EC]"
                  >
                    <option value="All">Any Genre</option>
                    {ALL_GENRES.map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Random picker industry"
                    value={randomIndustryFilter}
                    onChange={(e) => setRandomIndustryFilter(e.target.value)}
                    className="h-8 rounded-lg border border-white/[0.1] bg-[#08090B] px-2.5 text-xs text-[#F3F1EC]"
                  >
                    <option value="All">Any Industry</option>
                    {allIndustries.map((ind) => (
                      <option key={ind} value={ind}>
                        {ind}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handlePickRandomMovie}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-medium text-[#E5A93B] hover:border-[#E5A93B] whitespace-nowrap shrink-0"
                >
                  <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                  Surprise Me
                </button>
              </div>
            </section>

            {/* Hybrid Personalized Recommendations */}
            <section className="space-y-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-medium text-[#E5A93B]">
                    Explainable Hybrid Recommendations
                  </p>
                  <h2 className="headline-balance font-display mt-1 text-2xl font-semibold tracking-tight text-[#F3F1EC] md:text-3xl">
                    {selectedMood
                      ? `${MOOD_PROFILES.find((m) => m.id === selectedMood)?.label} Mood Matches`
                      : 'Recommended For You'}
                  </h2>
                </div>
                <div className="flex items-center gap-4 self-start">
                  {filteredRecommendations.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setShowAllRecs((v) => !v)}
                      className="text-xs font-medium text-[#C7C2B8] hover:text-[#E5A93B]"
                    >
                      {showAllRecs ? 'Show Top 6' : `Show All ${filteredRecommendations.length}`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('watchlist')}
                    className="text-xs font-medium text-[#E5A93B] hover:underline"
                  >
                    Tune Genre &amp; Industry Preferences
                  </button>
                </div>
              </div>

              {catalogLoading ? (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div
                      key={i}
                      className="h-80 animate-pulse rounded-xl border border-white/[0.06] bg-[#111318]"
                    />
                  ))}
                </div>
              ) : filteredRecommendations.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#111318] p-8 text-center">
                  <p className="text-sm text-[#C7C2B8]">
                    No recommendations matched your search filter.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {(showAllRecs
                    ? filteredRecommendations
                    : filteredRecommendations.slice(0, 6)
                  ).map((rec) => (
                    <MovieCard
                      key={rec.movie.id}
                      movie={rec.movie}
                      matchScore={rec.matchScore}
                      explanation={rec.explanation}
                      isSaved={savedMovieIds.has(rec.movie.id)}
                      isCompared={comparedIds.has(rec.movie.id)}
                      onSelect={setSelectedMovie}
                      onToggleWatchlist={(m) => handleToggleWatchlist(m)}
                      onToggleCompare={handleToggleCompare}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* AI-Powered Movie Assistant */}
            <AiAssistantPanel
              savedMovieIds={savedMovieIds}
              comparedIds={comparedIds}
              onSelectMovie={setSelectedMovie}
              onToggleWatchlist={(m) => handleToggleWatchlist(m)}
              onToggleCompare={handleToggleCompare}
            />

            {/* Hidden Gems Discovery */}
            <section className="space-y-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-medium text-[#E5A93B]">Hidden Gems Discovery</p>
                  <h2 className="headline-balance font-display mt-1 text-2xl font-semibold tracking-tight text-[#F3F1EC] md:text-3xl">
                    Critically Loved, Quietly Released
                  </h2>
                </div>
                <p className="text-xs text-[#9C9890]">
                  High audience ratings paired with lower mainstream visibility
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {hiddenGems.slice(0, 6).map((gem) => (
                  <MovieCard
                    key={gem.id}
                    movie={gem}
                    explanation={`Hidden Gem Score ${gem.gemScore} — ${gem.avgRating.toFixed(
                      1,
                    )}/10 rating with ${gem.popularity}/100 mainstream exposure.`}
                    isSaved={savedMovieIds.has(gem.id)}
                    isCompared={comparedIds.has(gem.id)}
                    onSelect={setSelectedMovie}
                    onToggleWatchlist={(m) => handleToggleWatchlist(m)}
                    onToggleCompare={handleToggleCompare}
                  />
                ))}
              </div>
            </section>

            {/* Movie Personality Snapshot */}
            {personality.genreBreakdown.length > 0 && (
              <section className="rounded-2xl border border-white/[0.08] bg-[#111318] p-6 md:p-8">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-medium text-[#E5A93B]">Movie Personality Profile</p>
                    <h2 className="font-display mt-1 text-2xl font-semibold text-[#F3F1EC]">
                      Your Current Taste Distribution
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('watchlist')}
                    className="self-start text-xs font-medium text-[#E5A93B] hover:underline"
                  >
                    Open Full Profile &amp; Watchlist
                  </button>
                </div>

                <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                  {personality.genreBreakdown.map((g) => (
                    <div
                      key={g.genre}
                      className="rounded-xl border border-white/[0.06] bg-[#08090B] p-4"
                    >
                      <p className="font-mono-tabular text-xl font-semibold text-[#E5A93B]">
                        {g.percentage}%
                      </p>
                      <p className="mt-1 text-xs font-medium text-[#E6E2D8]">{g.genre}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {activeTab === 'explorer' && (
          <GlobalExplorerView
            movies={movies}
            savedMovieIds={savedMovieIds}
            comparedIds={comparedIds}
            isSignedIn={Boolean(firebaseUser)}
            onSelectMovie={setSelectedMovie}
            onToggleWatchlist={(m) => handleToggleWatchlist(m)}
            onToggleCompare={handleToggleCompare}
            onRefreshCatalog={loadCatalog}
            onSignIn={handleSignIn}
          />
        )}

        {activeTab === 'faceoff' && (
          <MovieFaceOffView
            movies={movies}
            leftMovieId={faceOffPair[0]}
            rightMovieId={faceOffPair[1]}
            onChangeLeft={(id) => setFaceOffPair([id, faceOffPair[1]])}
            onChangeRight={(id) => setFaceOffPair([faceOffPair[0], id])}
            onSelectMovie={setSelectedMovie}
          />
        )}

        {activeTab === 'watchlist' && (
          <WatchlistAndProfileView
            movies={movies}
            watchlistEntries={watchlistEntries}
            collections={customCollections}
            preferences={preferences}
            personality={personality}
            collectionRecs={collectionRecs}
            isSignedIn={Boolean(firebaseUser)}
            comparedIds={comparedIds}
            onSelectMovie={setSelectedMovie}
            onRemoveWatchlist={handleRemoveWatchlistEntry}
            onAddCollection={(name) =>
              setCustomCollections((prev) => (prev.includes(name) ? prev : [...prev, name]))
            }
            onToggleWatchlist={(m) => handleToggleWatchlist(m)}
            onToggleCompare={handleToggleCompare}
            onSavePreferences={handleSavePreferences}
            onSignIn={handleSignIn}
          />
        )}

        {activeTab === 'groups' && (
          <GroupMovieNightView
            movies={movies}
            isSignedIn={Boolean(firebaseUser)}
            onSignIn={handleSignIn}
            onSelectMovie={setSelectedMovie}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="mt-16 border-t border-white/[0.08] py-8">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-4 px-6 text-xs text-[#8D8981] sm:flex-row sm:items-center">
          <p>CineMatch — Global &amp; Regional Cinema Discovery</p>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('explorer')}
              className="hover:text-[#F3F1EC]"
            >
              15 Film Industries
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('faceoff')}
              className="hover:text-[#F3F1EC]"
            >
              Movie Face-Off
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('groups')}
              className="hover:text-[#F3F1EC]"
            >
              Group Movie Night
            </button>
          </div>
        </div>
      </footer>

      {/* Movie Detail Modal */}
      <MovieDetailModal
        movie={selectedMovie}
        spoilerFreeMode={spoilerFreeMode}
        isSaved={selectedMovie ? savedMovieIds.has(selectedMovie.id) : false}
        userRating={selectedMovie ? ratingByMovieId.get(selectedMovie.id) : undefined}
        collections={customCollections}
        onClose={() => setSelectedMovie(null)}
        onSaveWatchlist={(m, col) => handleSaveToCollection(m, col)}
        onSubmitRating={handleSubmitRating}
      />

      {/* Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border border-[#E5A93B]/40 bg-[#111318] px-4 py-3 text-xs font-medium text-[#F3F1EC] shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
