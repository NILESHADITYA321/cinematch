import React, { useMemo, useState } from 'react';
import { Globe, Languages, Search } from 'lucide-react';
import type { MovieDTO } from '../lib/recommender';
import {
  ALL_GENRES,
  INTERNATIONAL_INDUSTRIES,
  REGIONAL_INDIAN_INDUSTRIES,
} from '../data/catalog';
import { MovieCard } from './MovieCard';

interface GlobalExplorerViewProps {
  movies: MovieDTO[];
  savedMovieIds: Set<number>;
  comparedIds: Set<number>;
  onSelectMovie: (movie: MovieDTO) => void;
  onToggleWatchlist: (movie: MovieDTO) => void;
  onToggleCompare: (movie: MovieDTO) => void;
}

export const GlobalExplorerView: React.FC<GlobalExplorerViewProps> = ({
  movies,
  savedMovieIds,
  comparedIds,
  onSelectMovie,
  onToggleWatchlist,
  onToggleCompare,
}) => {
  const [regionScope, setRegionScope] = useState<'all' | 'international' | 'regional-indian'>('all');
  const [selectedIndustry, setSelectedIndustry] = useState<string>('All');
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [originalLang, setOriginalLang] = useState<string>('All');
  const [subtitleLang, setSubtitleLang] = useState<string>('All');
  const [searchText, setSearchText] = useState<string>('');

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
    return movies.filter((m) => {
      if (regionScope === 'international' && !internationalNames.has(m.industry)) return false;
      if (regionScope === 'regional-indian' && !regionalNames.has(m.industry)) return false;
      if (selectedIndustry !== 'All' && m.industry !== selectedIndustry) return false;
      if (selectedGenre !== 'All' && !m.genres.includes(selectedGenre)) return false;
      if (originalLang !== 'All' && m.language !== originalLang) return false;
      if (
        subtitleLang !== 'All' &&
        !m.subtitleLanguages.includes(subtitleLang) &&
        !m.dubbedLanguages.includes(subtitleLang)
      ) {
        return false;
      }
      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const hay = `${m.title} ${m.director} ${m.industry} ${m.country} ${m.language} ${m.castList.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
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
    searchText,
  ]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-[#E5A93B]">
            Global Cinema Explorer &amp; Language Bridge
          </p>
          <h1 className="headline-balance font-display mt-1 text-3xl font-semibold tracking-tight text-[#F3F1EC] md:text-4xl">
            Explore World &amp; Regional Industries
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A39F97]">
            Browse 15 film industries across international and regional Indian cinema, or use
            Language Bridge to locate foreign films available with your preferred subtitles or dubs.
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

      {/* Language Bridge & Genre Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/[0.08] bg-[#111318] p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8D8981]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Title, director, or actor..."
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
                {lang === 'All' ? 'Language Bridge: Any Subs/Dub' : `Subs/Dub in ${lang}`}
              </option>
            ))}
          </select>
        </div>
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
          searchText) && (
          <button
            type="button"
            onClick={() => {
              setSelectedIndustry('All');
              setSelectedGenre('All');
              setOriginalLang('All');
              setSubtitleLang('All');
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
            No films matched that exact combination of industry, genre, and Language Bridge filters.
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
