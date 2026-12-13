import React, { useMemo, useState } from 'react';
import { FolderPlus, Trash2 } from 'lucide-react';
import type { MovieDTO, PersonalityProfile, RecommendedMovie } from '../lib/recommender';
import {
  ALL_GENRES,
  INTERNATIONAL_INDUSTRIES,
  REGIONAL_INDIAN_INDUSTRIES,
} from '../data/catalog';
import { MovieCard } from './MovieCard';

export interface WatchlistEntry {
  id: number;
  movieId: number;
  collectionName: string;
  addedDate?: string;
}

interface WatchlistAndProfileViewProps {
  movies: MovieDTO[];
  watchlistEntries: WatchlistEntry[];
  collections: string[];
  preferences: {
    preferredGenres: string[];
    preferredIndustries: string[];
    preferredLanguages: string[];
    spoilerFreeDefault: boolean;
  };
  personality: PersonalityProfile;
  collectionRecs: RecommendedMovie[];
  isSignedIn: boolean;
  comparedIds: Set<number>;
  onSelectMovie: (movie: MovieDTO) => void;
  onRemoveWatchlist: (entryId: number) => void;
  onAddCollection: (name: string) => void;
  onToggleWatchlist: (movie: MovieDTO) => void;
  onToggleCompare: (movie: MovieDTO) => void;
  onSavePreferences: (prefs: {
    preferredGenres: string[];
    preferredIndustries: string[];
    preferredLanguages: string[];
    spoilerFreeDefault: boolean;
  }) => Promise<void>;
  onSignIn: () => void;
}

const LANGUAGES = [
  'English',
  'Hindi',
  'Korean',
  'Telugu',
  'Tamil',
  'Malayalam',
  'Kannada',
  'Bengali',
  'Punjabi',
  'Bhojpuri',
  'Urdu',
  'Japanese',
  'Persian',
];

export const WatchlistAndProfileView: React.FC<WatchlistAndProfileViewProps> = ({
  movies,
  watchlistEntries,
  collections,
  preferences,
  personality,
  collectionRecs,
  isSignedIn,
  comparedIds,
  onSelectMovie,
  onRemoveWatchlist,
  onAddCollection,
  onToggleWatchlist,
  onToggleCompare,
  onSavePreferences,
  onSignIn,
}) => {
  const [activeCollection, setActiveCollection] = useState<string>('All');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [draftGenres, setDraftGenres] = useState<string[]>(preferences.preferredGenres);
  const [draftIndustries, setDraftIndustries] = useState<string[]>(preferences.preferredIndustries);
  const [draftLanguages, setDraftLanguages] = useState<string[]>(preferences.preferredLanguages);
  const [draftSpoilerFree, setDraftSpoilerFree] = useState<boolean>(
    preferences.spoilerFreeDefault,
  );
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefNotice, setPrefNotice] = useState('');

  React.useEffect(() => {
    setDraftGenres(preferences.preferredGenres);
    setDraftIndustries(preferences.preferredIndustries);
    setDraftLanguages(preferences.preferredLanguages);
    setDraftSpoilerFree(preferences.spoilerFreeDefault);
  }, [preferences]);

  const movieById = useMemo(() => new Map(movies.map((m) => [m.id, m])), [movies]);
  const savedMovieIds = useMemo(
    () => new Set(watchlistEntries.map((w) => w.movieId)),
    [watchlistEntries],
  );

  const visibleEntries = useMemo(() => {
    return watchlistEntries.filter((w) =>
      activeCollection === 'All' ? true : w.collectionName === activeCollection,
    );
  }, [watchlistEntries, activeCollection]);

  const toggleItem = (list: string[], item: string, setter: (next: string[]) => void) => {
    if (list.includes(item)) {
      setter(list.filter((x) => x !== item));
    } else {
      setter([...list, item]);
    }
  };

  const handleSavePrefs = async () => {
    setSavingPrefs(true);
    setPrefNotice('');
    try {
      await onSavePreferences({
        preferredGenres: draftGenres,
        preferredIndustries: draftIndustries,
        preferredLanguages: draftLanguages,
        spoilerFreeDefault: draftSpoilerFree,
      });
      setPrefNotice('Taste preferences updated and recommendations refreshed.');
    } catch (err) {
      setPrefNotice(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const allIndustryNames = [
    ...INTERNATIONAL_INDUSTRIES.map((i) => i.name),
    ...REGIONAL_INDIAN_INDUSTRIES.map((i) => i.name),
  ];

  return (
    <div className="space-y-12">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-[#E5A93B]">
            Smart Watchlist &amp; Movie Personality Profile
          </p>
          <h1 className="headline-balance font-display mt-1 text-3xl font-semibold tracking-tight text-[#F3F1EC] md:text-4xl">
            Your Collections &amp; Taste DNA
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A39F97]">
            Organize saved films into curated collections and fine-tune your genre, language, and
            industry signals.
          </p>
        </div>

        {!isSignedIn && (
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex h-10 items-center rounded-lg bg-[#E5A93B] px-4 text-xs font-semibold text-[#08090B] transition-colors hover:bg-[#F0BE5C] whitespace-nowrap shrink-0 self-start"
          >
            Sign In to Sync Cloud Watchlist
          </button>
        )}
      </div>

      {/* Movie Personality Profile (Section 6.8) */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111318] p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-semibold text-[#F3F1EC]">
              Movie Personality Profile
            </h2>
            <span className="font-mono-tabular text-xs text-[#9C9890]">
              {personality.totalSignals} taste signals
            </span>
          </div>

          <div className="mt-5 space-y-3.5">
            {personality.genreBreakdown.map((item) => (
              <div key={item.genre} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#E6E2D8]">{item.genre}</span>
                  <span className="font-mono-tabular text-[#E5A93B]">{item.percentage}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="h-full rounded-full bg-[#E5A93B] transition-all duration-300"
                    style={{ width: `${Math.min(100, item.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
          <div className="rounded-2xl border border-white/[0.08] bg-[#111318] p-6">
            <h3 className="text-sm font-semibold text-[#F3F1EC]">Top Film Industries</h3>
            <ul className="mt-3 space-y-2 text-xs text-[#C7C2B8]">
              {personality.topIndustries.map((ind) => (
                <li key={ind.industry} className="flex items-center justify-between">
                  <span>{ind.industry}</span>
                  <span className="font-mono-tabular text-[#9C9890]">{ind.count} pts</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#111318] p-6">
            <h3 className="text-sm font-semibold text-[#F3F1EC]">Favourite Languages</h3>
            <ul className="mt-3 space-y-2 text-xs text-[#C7C2B8]">
              {personality.topLanguages.map((lang) => (
                <li key={lang.language} className="flex items-center justify-between">
                  <span>{lang.language}</span>
                  <span className="font-mono-tabular text-[#9C9890]">{lang.count} pts</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Smart Watchlist Collections */}
      <section className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-2xl font-semibold text-[#F3F1EC]">
            Saved Watchlist Collections
          </h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCollectionName.trim()) return;
              onAddCollection(newCollectionName.trim());
              setActiveCollection(newCollectionName.trim());
              setNewCollectionName('');
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              placeholder="New collection name..."
              className="h-9 rounded-lg border border-white/[0.12] bg-[#111318] px-3 text-xs text-[#F3F1EC] placeholder-[#78746C] focus:border-[#E5A93B] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#161920] px-3 text-xs font-medium text-[#F3F1EC] hover:border-[#E5A93B] hover:text-[#E5A93B] whitespace-nowrap shrink-0"
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Create
            </button>
          </form>
        </div>

        {/* Collection Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {['All', ...collections].map((col) => (
            <button
              key={col}
              type="button"
              onClick={() => setActiveCollection(col)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeCollection === col
                  ? 'bg-[#E5A93B] text-[#08090B]'
                  : 'border border-white/[0.08] bg-[#111318] text-[#C7C2B8] hover:border-white/20'
              }`}
            >
              {col}
            </button>
          ))}
        </div>

        {visibleEntries.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#111318] p-10 text-center">
            <p className="text-sm text-[#C7C2B8]">
              No movies saved in {activeCollection === 'All' ? 'your watchlist' : activeCollection} yet.
              Click the bookmark icon on any movie to organize it here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleEntries.map((entry) => {
              const movie = movieById.get(entry.movieId);
              if (!movie) return null;
              return (
                <div key={entry.id} className="space-y-2">
                  <MovieCard
                    movie={movie}
                    isSaved={savedMovieIds.has(movie.id)}
                    isCompared={comparedIds.has(movie.id)}
                    onSelect={onSelectMovie}
                    onToggleWatchlist={onToggleWatchlist}
                    onToggleCompare={onToggleCompare}
                  />
                  <div className="flex items-center justify-between px-1 text-xs text-[#9C9890]">
                    <span>Collection: {entry.collectionName}</span>
                    <button
                      type="button"
                      onClick={() => onRemoveWatchlist(entry.id)}
                      className="inline-flex items-center gap-1 text-[#C7C2B8] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recommended from Watchlist Taste */}
      {collectionRecs.length > 0 && (
        <section className="space-y-4 border-t border-white/[0.08] pt-8">
          <h2 className="font-display text-2xl font-semibold text-[#F3F1EC]">
            Next From Your Saved Taste
          </h2>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {collectionRecs.slice(0, 3).map((rec) => (
              <MovieCard
                key={rec.movie.id}
                movie={rec.movie}
                matchScore={rec.matchScore}
                explanation={rec.explanation}
                isSaved={savedMovieIds.has(rec.movie.id)}
                isCompared={comparedIds.has(rec.movie.id)}
                onSelect={onSelectMovie}
                onToggleWatchlist={onToggleWatchlist}
                onToggleCompare={onToggleCompare}
              />
            ))}
          </div>
        </section>
      )}

      {/* Taste Preferences Editor */}
      <section className="space-y-6 rounded-2xl border border-white/[0.08] bg-[#111318] p-6 md:p-8">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#F3F1EC]">
            Tune Your Discovery Preferences
          </h2>
          <p className="mt-1 text-xs text-[#9C9890]">
            Select favourite genres, industries, and languages to steer the hybrid recommendation
            engine.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium text-[#E6E2D8]">Preferred Genres</p>
            <div className="flex flex-wrap gap-2">
              {ALL_GENRES.map((g) => {
                const active = draftGenres.includes(g.name);
                return (
                  <button
                    key={g.name}
                    type="button"
                    onClick={() => toggleItem(draftGenres, g.name, setDraftGenres)}
                    className={`rounded-lg px-3 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#E5A93B] font-semibold text-[#08090B]'
                        : 'border border-white/[0.08] bg-[#08090B] text-[#B5B0A6] hover:border-white/25'
                    }`}
                  >
                    {g.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-[#E6E2D8]">Preferred Film Industries</p>
            <div className="flex flex-wrap gap-2">
              {allIndustryNames.map((ind) => {
                const active = draftIndustries.includes(ind);
                return (
                  <button
                    key={ind}
                    type="button"
                    onClick={() => toggleItem(draftIndustries, ind, setDraftIndustries)}
                    className={`rounded-lg px-3 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#E5A93B] font-semibold text-[#08090B]'
                        : 'border border-white/[0.08] bg-[#08090B] text-[#B5B0A6] hover:border-white/25'
                    }`}
                  >
                    {ind}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-[#E6E2D8]">Preferred Languages</p>
            <div className="flex flex-wrap gap-2">
              {LANGUAGES.map((lang) => {
                const active = draftLanguages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleItem(draftLanguages, lang, setDraftLanguages)}
                    className={`rounded-lg px-3 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#E5A93B] font-semibold text-[#08090B]'
                        : 'border border-white/[0.08] bg-[#08090B] text-[#B5B0A6] hover:border-white/25'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 pt-2 text-xs text-[#D8D4CA]">
            <input
              type="checkbox"
              checked={draftSpoilerFree}
              onChange={(e) => setDraftSpoilerFree(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-[#08090B] accent-[#E5A93B]"
            />
            Keep Spoiler-Free Mode enabled by default
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4 border-t border-white/[0.08] pt-4">
          <button
            type="button"
            onClick={handleSavePrefs}
            disabled={savingPrefs}
            className="inline-flex h-10 items-center rounded-lg bg-[#E5A93B] px-5 text-xs font-semibold text-[#08090B] transition-colors hover:bg-[#F0BE5C] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {savingPrefs ? 'Saving...' : 'Save Preferences'}
          </button>
          {prefNotice && (
            <span className="text-xs text-[#E5A93B]" role="status">
              {prefNotice}
            </span>
          )}
        </div>
      </section>
    </div>
  );
};
