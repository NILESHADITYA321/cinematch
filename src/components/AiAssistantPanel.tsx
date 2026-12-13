import React, { useState } from 'react';
import { ArrowRight, MessageSquareText, RotateCcw } from 'lucide-react';
import type { MovieDTO } from '../lib/recommender';
import { MovieCard } from './MovieCard';

interface AssistantPick {
  movie: MovieDTO;
  reason: string;
}

interface AssistantResponse {
  summary: string;
  extractedFilters: {
    genres?: string[];
    industries?: string[];
    subtitleLanguage?: string;
    minRating?: number;
    minYear?: number;
    hiddenGemsOnly?: boolean;
  };
  picks: AssistantPick[];
}

interface AiAssistantPanelProps {
  savedMovieIds: Set<number>;
  comparedIds: Set<number>;
  onSelectMovie: (movie: MovieDTO) => void;
  onToggleWatchlist: (movie: MovieDTO) => void;
  onToggleCompare: (movie: MovieDTO) => void;
}

const SAMPLE_QUERIES = [
  'Suggest underrated Korean thriller movies with ratings above 7.5 available with Hindi subtitles',
  'Suggest movies similar to Interstellar',
  'Recommend comedy movies released after 2015',
  'Find highly rated Bhojpuri or regional Indian hidden gems',
];

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  savedMovieIds,
  comparedIds,
  onSelectMovie,
  onToggleWatchlist,
  onToggleCompare,
}) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AssistantResponse | null>(null);

  const runQuery = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to get AI movie recommendations.');
      }
      setResult(data as AssistantResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Movie Assistant.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runQuery(query);
  };

  return (
    <section
      id="ai-assistant"
      className="rounded-2xl border border-white/[0.08] bg-[#111318] p-6 md:p-8"
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wide text-[#E5A93B]">
            Natural Language Discovery
          </p>
          <h2 className="headline-balance font-display mt-1 text-2xl font-semibold tracking-tight text-[#F3F1EC] md:text-3xl">
            Ask the Movie Assistant
          </h2>
        </div>
        {result && (
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setQuery('');
              setError(null);
            }}
            className="inline-flex h-9 items-center gap-1.5 self-start rounded-lg border border-white/10 px-3 text-xs text-[#C7C2B8] transition-colors hover:border-white/25 hover:text-[#F3F1EC] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Clear Results
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <MessageSquareText
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8D8981]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Suggest underrated Korean thrillers above 7.5 with Hindi subtitles..."
            className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#08090B] pl-10 pr-4 text-sm text-[#F3F1EC] placeholder-[#78746C] focus:border-[#E5A93B] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#E5A93B] px-6 text-sm font-semibold text-[#08090B] transition-colors hover:bg-[#F0BE5C] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <span>{loading ? 'Searching...' : 'Find Movies'}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#9C9890]">
        <span className="font-medium text-[#C7C2B8]">Try asking:</span>
        {SAMPLE_QUERIES.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => runQuery(sample)}
            className="text-left underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#E5A93B] hover:decoration-[#E5A93B]"
          >
            {sample}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-red-500/30 bg-red-950/25 p-4 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {loading && (
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-72 animate-pulse rounded-xl border border-white/[0.06] bg-[#161920]"
            />
          ))}
        </div>
      )}

      {!loading && result && (
        <div className="mt-6 space-y-5 border-t border-white/[0.08] pt-6">
          <div className="space-y-2">
            <p className="text-sm leading-relaxed text-[#E6E2D8]">{result.summary}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9C9890]">
              {result.extractedFilters.industries &&
                result.extractedFilters.industries.length > 0 && (
                  <span>Industries: {result.extractedFilters.industries.join(', ')}</span>
                )}
              {result.extractedFilters.genres && result.extractedFilters.genres.length > 0 && (
                <span>· Genres: {result.extractedFilters.genres.join(', ')}</span>
              )}
              {result.extractedFilters.subtitleLanguage && (
                <span>· Subtitles: {result.extractedFilters.subtitleLanguage}</span>
              )}
              {typeof result.extractedFilters.minRating === 'number' && (
                <span className="font-mono-tabular">
                  · Min Rating: {result.extractedFilters.minRating}
                </span>
              )}
            </div>
          </div>

          {result.picks.length === 0 ? (
            <p className="text-sm text-[#9C9890]">
              No catalog entries matched all constraints simultaneously. Try broadening the language
              or rating threshold.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {result.picks.map((pick) => (
                <MovieCard
                  key={pick.movie.id}
                  movie={pick.movie}
                  explanation={pick.reason}
                  isSaved={savedMovieIds.has(pick.movie.id)}
                  isCompared={comparedIds.has(pick.movie.id)}
                  onSelect={onSelectMovie}
                  onToggleWatchlist={onToggleWatchlist}
                  onToggleCompare={onToggleCompare}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
