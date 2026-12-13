import React, { useMemo, useState } from 'react';
import { ExternalLink, Globe, Languages, Plus, RefreshCw, Search } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { MovieDTO } from '../lib/recommender';
import {
  ALL_GENRES,
  INTERNATIONAL_INDUSTRIES,
  REGIONAL_INDIAN_INDUSTRIES,
} from '../data/catalog';
import { MovieCard } from './MovieCard';

interface ImdbSearchHit {
  imdbId: string;
  title: string;
  year: number | null;
  cast: string;
  rank: number | null;
  imdbUrl: string;
  imdbRatingsUrl: string;
  catalogMovieId: number | null;
}

interface GlobalExplorerViewProps {
  movies: MovieDTO[];
  savedMovieIds: Set<number>;
  comparedIds: Set<number>;
  isSignedIn: boolean;
  onSelectMovie: (movie: MovieDTO) => void;
  onToggleWatchlist: (movie: MovieDTO) => void;
  onToggleCompare: (movie: MovieDTO) => void;
  onRefreshCatalog: () => Promise<void>;
  onSignIn: () => void;
}

export const GlobalExplorerView: React.FC<GlobalExplorerViewProps> = ({
  movies,
  savedMovieIds,
  comparedIds,
  isSignedIn,
  onSelectMovie,
  onToggleWatchlist,
  onToggleCompare,
  onRefreshCatalog,
  onSignIn,
}) => {
  const [regionScope, setRegionScope] = useState<'all' | 'international' | 'regional-indian'>('all');
  const [selectedIndustry, setSelectedIndustry] = useState<string>('All');
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [originalLang, setOriginalLang] = useState<string>('All');
  const [subtitleLang, setSubtitleLang] = useState<string>('All');
  const [minImdbRating, setMinImdbRating] = useState<number>(0);
  const [sortBy, setSortBy] = useState<'imdb' | 'popularity' | 'newest' | 'gems'>('imdb');
  const [searchText, setSearchText] = useState<string>('');

  // Live IMDb Search state
  const [imdbQuery, setImdbQuery] = useState('');
  const [imdbResults, setImdbResults] = useState<ImdbSearchHit[]>([]);
  const [imdbLoading, setImdbLoading] = useState(false);
  const [imdbError, setImdbError] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [syncingFeed, setSyncingFeed] = useState(false);
  const [syncingJustWatch, setSyncingJustWatch] = useState(false);
  const [feedSyncNotice, setFeedSyncNotice] = useState<string | null>(null);

  const availableOriginalLanguages = useMemo(
    () => ['All', ...Array.from(new Set(movies.map((m) => m.language))).sort()],
    [movies],
  );

  const availableSubtitleLanguages = useMemo(() => {
    const subs = new Set<string>();
    movies.forEach((m) => m.subtitleLanguages.forEach((s) => subs.add(s)));
    return ['All', ...Array.from(subs).sort()];
  }, [movies]);

  const regionalNames = useMemo(
    () => new Set(REGIONAL_INDIAN_INDUSTRIES.map((i) => i.name)),
    [],
  );
  const internationalNames = useMemo(
    () => new Set(INTERNATIONAL_INDUSTRIES.map((i) => i.name)),
    [],
  );

  const displayedIndustries = useMemo(() => {
    if (regionScope === 'international') return INTERNATIONAL_INDUSTRIES;
    if (regionScope === 'regional-indian') return REGIONAL_INDIAN_INDUSTRIES;
    return [...INTERNATIONAL_INDUSTRIES, ...REGIONAL_INDIAN_INDUSTRIES];
  }, [regionScope]);

  const filteredMovies = useMemo(() => {
    const filtered = movies.filter((m) => {
      if (regionScope === 'international' && !internationalNames.has(m.industry)) return false;
      if (regionScope === 'regional-indian' && !regionalNames.has(m.industry)) return false;
      if (selectedIndustry !== 'All' && m.industry !== selectedIndustry) return false;
      if (selectedGenre !== 'All' && !m.genres.includes(selectedGenre)) return false;
      if (originalLang !== 'All' && m.language !== originalLang) return false;
      if (m.avgRating < minImdbRating) return false;
      if (
        subtitleLang !== 'All' &&
        !m.subtitleLanguages.includes(subtitleLang) &&
        !m.dubbedLanguages.includes(subtitleLang)
      ) {
        return false;
      }
      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const hay = `${m.title} ${m.director} ${m.industry} ${m.country} ${m.language} ${m.imdbId} ${m.castList.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'popularity') return b.popularity - a.popularity;
      if (sortBy === 'newest') return b.releaseYear - a.releaseYear;
      if (sortBy === 'gems') {
        const gemA = a.avgRating * 10 - a.popularity * 0.45;
        const gemB = b.avgRating * 10 - b.popularity * 0.45;
        return gemB - gemA;
      }
      return b.avgRating - a.avgRating;
    });
  }, [
    movies,
    regionScope,
    internationalNames,
    regionalNames,
    selectedIndustry,
    selectedGenre,
    originalLang,
    subtitleLang,
    minImdbRating,
    sortBy,
    searchText,
  ]);

  const handleImdbSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = imdbQuery.trim();
    if (q.length < 2) return;
    setImdbLoading(true);
    setImdbError(null);
    try {
      const res = await fetch(`/api/imdb/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'IMDb search failed.');
      setImdbResults(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      setImdbError(err instanceof Error ? err.message : 'Unable to search IMDb.');
      setImdbResults([]);
    } finally {
      setImdbLoading(false);
    }
  };

  const handleImportImdb = async (hit: ImdbSearchHit) => {
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    setImportingId(hit.imdbId);
    setImdbError(null);
    try {
      const res = await authFetch('/api/imdb/import', {
        method: 'POST',
        body: JSON.stringify({
          imdbId: hit.imdbId,
          title: hit.title,
          year: hit.year,
          cast: hit.cast,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to import movie.');
      await onRefreshCatalog();
      if (data.movie) {
        onSelectMovie(data.movie as MovieDTO);
      }
      setImdbResults((prev) =>
        prev.map((item) =>
          item.imdbId === hit.imdbId && data.movie?.id
            ? { ...item, catalogMovieId: data.movie.id }
            : item,
        ),
      );
    } catch (err) {
      setImdbError(err instanceof Error ? err.message : 'Unable to import movie from IMDb.');
    } finally {
      setImportingId(null);
    }
  };

  const handleSyncImdbFeed = async () => {
    setSyncingFeed(true);
    setFeedSyncNotice(null);
    try {
      const res = await fetch('/api/imdb/sync', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'IMDb feed sync failed.');
      await onRefreshCatalog();
      setFeedSyncNotice(
        `Synced ${data.syncedCount ?? movies.length} records from IMDb Official Ratings Dataset.`,
      );
    } catch (err) {
      setFeedSyncNotice(err instanceof Error ? err.message : 'Unable to sync IMDb feed.');
    } finally {
      setSyncingFeed(false);
    }
  };

  const handleSyncJustWatch = async () => {
    setSyncingJustWatch(true);
    setFeedSyncNotice(null);
    try {
      const res = await fetch('/api/justwatch/sync', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'JustWatch OTT sync failed.');
      await onRefreshCatalog();
      setFeedSyncNotice(
        `Synced live regional & global OTT streaming offers for ${data.syncedCount ?? movies.length} films via JustWatch.`,
      );
    } catch (err) {
      setFeedSyncNotice(
        err instanceof Error ? err.message : 'Unable to sync JustWatch availability.',
      );
    } finally {
      setSyncingJustWatch(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-[#E5A93B]">
            Global Cinema Explorer, IMDb Lookup &amp; Language Bridge
          </p>
          <h1 className="headline-balance font-display mt-1 text-3xl font-semibold tracking-tight text-[#F3F1EC] md:text-4xl">
            Explore World &amp; Regional Industries
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A39F97]">
            Browse 16 global and regional film hubs, filter by IMDb rating and Language Bridge
            subtitles, or look up and import any movie directly from IMDb.
          </p>
        </div>

        {/* Segmented Industry Scope Tabs */}
        <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#111318] p-1 self-start">
          {[
            { id: 'all', label: 'All Industries' },
            { id: 'international', label: 'International (9)' },
            { id: 'regional-indian', label: 'Regional Indian (7)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setRegionScope(tab.id as typeof regionScope);
                setSelectedIndustry('All');
              }}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                regionScope === tab.id
                  ? 'bg-[#E5A93B] text-[#08090B]'
                  : 'text-[#B5B0A6] hover:text-[#F3F1EC]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live IMDb Search & Rating Feed Sync */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111318] p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-semibold text-[#F3F1EC]">
              Live IMDb Title Search &amp; Official Rating Feed
            </p>
            <p className="text-xs text-[#9C9890]">
              Catalog ratings sync with IMDb&apos;s official ratings dataset and live public review
              feeds. Look up any IMDb title below to inspect or import it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSyncImdbFeed}
              disabled={syncingFeed}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#08090B] px-3.5 text-xs font-medium text-[#F3F1EC] transition-colors hover:border-[#E5A93B] hover:text-[#E5A93B] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingFeed ? 'animate-spin text-[#E5A93B]' : ''}`}
                aria-hidden="true"
              />
              {syncingFeed ? 'Syncing IMDb...' : 'Sync IMDb Feed'}
            </button>
            <button
              type="button"
              onClick={handleSyncJustWatch}
              disabled={syncingJustWatch}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#08090B] px-3.5 text-xs font-medium text-[#F3F1EC] transition-colors hover:border-[#E5A93B] hover:text-[#E5A93B] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingJustWatch ? 'animate-spin text-[#E5A93B]' : ''}`}
                aria-hidden="true"
              />
              {syncingJustWatch ? 'Syncing OTT...' : 'Sync JustWatch OTT'}
            </button>
            <form
              onSubmit={handleImdbSearch}
              className="flex w-full gap-2 md:w-auto md:min-w-[340px]"
            >
              <input
                type="text"
                value={imdbQuery}
                onChange={(e) => setImdbQuery(e.target.value)}
                placeholder="Search IMDb (e.g. Oldboy, Oppenheimer, Swades)..."
                className="h-10 flex-1 rounded-lg border border-white/[0.12] bg-[#08090B] px-3 text-xs text-[#F3F1EC] placeholder-[#78746C] focus:border-[#E5A93B] focus:outline-none"
              />
              <button
                type="submit"
                disabled={imdbLoading || imdbQuery.trim().length < 2}
                className="inline-flex h-10 items-center rounded-lg bg-[#E5A93B] px-4 text-xs font-semibold text-[#08090B] hover:bg-[#F0BE5C] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {imdbLoading ? 'Searching...' : 'Search IMDb'}
              </button>
            </form>
          </div>
        </div>

        {feedSyncNotice && (
          <p className="mt-2.5 text-xs text-[#E5A93B]" role="status">
            {feedSyncNotice}
          </p>
        )}

        {imdbError && (
          <p className="mt-3 text-xs text-red-300" role="alert">
            {imdbError}
          </p>
        )}

        {imdbResults.length > 0 && (
          <div className="mt-4 divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#08090B]">
            {imdbResults.map((hit) => {
              const existingMovie = hit.catalogMovieId
                ? movies.find((m) => m.id === hit.catalogMovieId)
                : undefined;
              return (
                <div
                  key={hit.imdbId}
                  className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#F3F1EC]">{hit.title}</span>
                      {hit.year && (
                        <span className="font-mono-tabular text-[#8D8981]">({hit.year})</span>
                      )}
                      <span className="font-mono-tabular text-[#E5A93B]">{hit.imdbId}</span>
                      {hit.rank && (
                        <span className="font-mono-tabular text-[#9C9890]">
                          · IMDb Rank #{hit.rank.toLocaleString()}
                        </span>
                      )}
                    </div>
                    {hit.cast && <p className="mt-0.5 text-[11px] text-[#9C9890]">{hit.cast}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={hit.imdbUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 text-[11px] text-[#C7C2B8] hover:border-white/25 hover:text-[#F3F1EC] whitespace-nowrap"
                    >
                      IMDb <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    <a
                      href={hit.imdbRatingsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 text-[11px] text-[#C7C2B8] hover:border-white/25 hover:text-[#F3F1EC] whitespace-nowrap"
                    >
                      Ratings <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    {existingMovie ? (
                      <button
                        type="button"
                        onClick={() => onSelectMovie(existingMovie)}
                        className="inline-flex h-8 items-center rounded-lg border border-[#E5A93B]/40 bg-[#E5A93B]/10 px-3 text-[11px] font-medium text-[#E5A93B] hover:bg-[#E5A93B]/20 whitespace-nowrap"
                      >
                        Open in CineMatch
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={importingId === hit.imdbId}
                        onClick={() => handleImportImdb(hit)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#E5A93B] px-3 text-[11px] font-semibold text-[#08090B] hover:bg-[#F0BE5C] disabled:opacity-50 whitespace-nowrap"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        {importingId === hit.imdbId
                          ? 'Importing...'
                          : isSignedIn
                            ? 'Add to Catalog'
                            : 'Sign In to Add'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Industry Selector Grid */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => setSelectedIndustry('All')}
          className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
            selectedIndustry === 'All'
              ? 'border-[#E5A93B] bg-[#E5A93B]/10 text-[#F3F1EC]'
              : 'border-white/[0.08] bg-[#111318] text-[#C7C2B8] hover:border-white/20'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
            <Globe className="h-3.5 w-3.5 text-[#E5A93B]" aria-hidden="true" />
            All Industries
          </span>
          <span className="mt-1 text-[11px] text-[#8D8981]">Full global catalog</span>
        </button>

        {displayedIndustries.map((ind) => (
          <button
            key={ind.name}
            type="button"
            onClick={() => setSelectedIndustry(ind.name)}
            className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
              selectedIndustry === ind.name
                ? 'border-[#E5A93B] bg-[#E5A93B]/10 text-[#F3F1EC]'
                : 'border-white/[0.08] bg-[#111318] text-[#C7C2B8] hover:border-white/20'
            }`}
          >
            <span className="text-xs font-semibold">{ind.name}</span>
            <span className="mt-1 line-clamp-1 text-[11px] text-[#8D8981]">{ind.country}</span>
          </button>
        ))}
      </div>

      {/* Language Bridge, IMDb Rating & Genre Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/[0.08] bg-[#111318] p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8D8981]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Title, director, tt ID..."
            className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#08090B] pl-9 pr-3 text-xs text-[#F3F1EC] placeholder-[#78746C] focus:border-[#E5A93B] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by genre"
          value={selectedGenre}
          onChange={(e) => setSelectedGenre(e.target.value)}
          className="h-10 rounded-lg border border-white/[0.1] bg-[#08090B] px-3 text-xs text-[#F3F1EC] focus:border-[#E5A93B] focus:outline-none"
        >
          <option value="All">All 16 Genres</option>
          {ALL_GENRES.map((g) => (
            <option key={g.name} value={g.name}>
              {g.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by original language"
          value={originalLang}
          onChange={(e) => setOriginalLang(e.target.value)}
          className="h-10 rounded-lg border border-white/[0.1] bg-[#08090B] px-3 text-xs text-[#F3F1EC] focus:border-[#E5A93B] focus:outline-none"
        >
          {availableOriginalLanguages.map((lang) => (
            <option key={lang} value={lang}>
              {lang === 'All' ? 'Original Audio: Any' : `Audio: ${lang}`}
            </option>
          ))}
        </select>

        <div className="relative flex items-center">
          <Languages
            className="pointer-events-none absolute left-3 h-4 w-4 text-[#E5A93B]"
            aria-hidden="true"
          />
          <select
            aria-label="Language Bridge subtitle or dub filter"
            value={subtitleLang}
            onChange={(e) => setSubtitleLang(e.target.value)}
            className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#08090B] pl-9 pr-3 text-xs text-[#F3F1EC] focus:border-[#E5A93B] focus:outline-none"
          >
            {availableSubtitleLanguages.map((lang) => (
              <option key={lang} value={lang}>
                {lang === 'All' ? 'Subs/Dub: Any' : `Subs/Dub: ${lang}`}
              </option>
            ))}
          </select>
        </div>

        <select
          aria-label="Minimum IMDb rating"
          value={minImdbRating}
          onChange={(e) => setMinImdbRating(Number(e.target.value))}
          className="h-10 rounded-lg border border-white/[0.1] bg-[#08090B] px-3 text-xs text-[#F3F1EC] focus:border-[#E5A93B] focus:outline-none"
        >
          <option value={0}>IMDb Rating: Any</option>
          <option value={7.5}>IMDb 7.5+</option>
          <option value={8.0}>IMDb 8.0+</option>
          <option value={8.5}>IMDb 8.5+</option>
        </select>

        <select
          aria-label="Sort catalog"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="h-10 rounded-lg border border-white/[0.1] bg-[#08090B] px-3 text-xs text-[#F3F1EC] focus:border-[#E5A93B] focus:outline-none"
        >
          <option value="imdb">Sort: Highest IMDb</option>
          <option value="popularity">Sort: Most Popular</option>
          <option value="newest">Sort: Newest Release</option>
          <option value="gems">Sort: Hidden Gems</option>
        </select>
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-[#9C9890]">
        <span>
          Showing <strong className="font-mono-tabular text-[#F3F1EC]">{filteredMovies.length}</strong>{' '}
          films
        </span>
        {(selectedIndustry !== 'All' ||
          selectedGenre !== 'All' ||
          originalLang !== 'All' ||
          subtitleLang !== 'All' ||
          minImdbRating > 0 ||
          searchText) && (
          <button
            type="button"
            onClick={() => {
              setSelectedIndustry('All');
              setSelectedGenre('All');
              setOriginalLang('All');
              setSubtitleLang('All');
              setMinImdbRating(0);
              setSearchText('');
            }}
            className="text-[#E5A93B] hover:underline"
          >
            Reset Filters
          </button>
        )}
      </div>

      {filteredMovies.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111318] p-10 text-center">
          <p className="text-sm text-[#C7C2B8]">
            No films matched that combination of industry, genre, IMDb rating, and Language Bridge
            filters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredMovies.map((movie) => (
            <MovieCard
              key={movie.id}
              movie={movie}
              isSaved={savedMovieIds.has(movie.id)}
              isCompared={comparedIds.has(movie.id)}
              onSelect={onSelectMovie}
              onToggleWatchlist={onToggleWatchlist}
              onToggleCompare={onToggleCompare}
            />
          ))}
        </div>
      )}
    </div>
  );
};
