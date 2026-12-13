import React from 'react';
import { Bookmark, BookmarkCheck, Scale, Star } from 'lucide-react';
import type { MovieDTO } from '../lib/recommender';
import { PosterArtwork } from './PosterArtwork';

interface MovieCardProps {
  movie: MovieDTO;
  matchScore?: number;
  explanation?: string;
  isSaved?: boolean;
  isCompared?: boolean;
  onSelect: (movie: MovieDTO) => void;
  onToggleWatchlist: (movie: MovieDTO) => void;
  onToggleCompare: (movie: MovieDTO) => void;
}

export const MovieCard: React.FC<MovieCardProps> = ({
  movie,
  matchScore,
  explanation,
  isSaved = false,
  isCompared = false,
  onSelect,
  onToggleWatchlist,
  onToggleCompare,
}) => {
  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#111318] transition-colors duration-200 hover:border-white/[0.18]">
      <button
        type="button"
        onClick={() => onSelect(movie)}
        className="relative aspect-[4/3] w-full overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B]"
      >
        <PosterArtwork
          posterKey={movie.posterKey}
          title={movie.title}
          director={movie.director}
          releaseYear={movie.releaseYear}
          industry={movie.industry}
          language={movie.language}
          className="h-full w-full"
        />
      </button>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          {/* Unboxed metadata line with clean separators (Zero-Pill Discipline) */}
          <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-[#9C9890]">
            <span className="truncate">
              {movie.industry} · {movie.language}
            </span>
            <span className="font-mono-tabular flex shrink-0 items-center gap-1 text-[#E5A93B]">
              <Star className="h-3.5 w-3.5 fill-[#E5A93B]" aria-hidden="true" />
              IMDb {movie.avgRating.toFixed(1)}
              <span className="text-[#8D8981]">
                ({movie.ratingCount >= 1_000_000
                  ? `${(movie.ratingCount / 1_000_000).toFixed(1)}M`
                  : movie.ratingCount >= 1_000
                    ? `${Math.round(movie.ratingCount / 1_000)}K`
                    : movie.ratingCount})
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => onSelect(movie)}
            className="text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B]"
          >
            <h3 className="font-display text-lg font-semibold leading-snug text-[#F3F1EC] transition-colors group-hover:text-[#E5A93B]">
              {movie.title}
            </h3>
          </button>

          <p className="mt-1 text-xs text-[#8D8981]">
            {movie.genres.slice(0, 3).join(' · ')} ·{' '}
            <span className="font-mono-tabular">{movie.durationMins}m</span>
            {((movie.publicReviewCount ?? 0) + (movie.criticReviewCount ?? 0) + movie.communityRatingCount) > 0 && (
              <>
                {' · '}
                <span className="font-mono-tabular text-[#D8D4CA]">
                  {(() => {
                    const total =
                      (movie.publicReviewCount ?? 0) +
                      (movie.criticReviewCount ?? 0) +
                      movie.communityRatingCount;
                    if (total >= 1_000_000) return `${(total / 1_000_000).toFixed(1)}M`;
                    if (total >= 1_000) return `${Math.round(total / 1_000)}K`;
                    return total.toLocaleString();
                  })()}{' '}
                  public reviews
                </span>
              </>
            )}
            {movie.communityAvgRating !== null && (
              <>
                {' · '}
                <span className="font-mono-tabular text-[#E5A93B]">
                  CineMatch {movie.communityAvgRating.toFixed(1)} ({movie.communityRatingCount})
                </span>
              </>
            )}
          </p>

          {explanation ? (
            <p className="mt-2.5 text-xs leading-relaxed text-[#C7C2B8]">
              {matchScore !== undefined && (
                <span className="font-mono-tabular mr-1.5 font-medium text-[#E5A93B]">
                  {matchScore}% match —
                </span>
              )}
              {explanation}
            </p>
          ) : (
            <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#A39F97]">
              {movie.description}
            </p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelect(movie)}
              className="text-xs font-medium text-[#E5A93B] transition-colors hover:text-[#F0BE5C] whitespace-nowrap shrink-0"
            >
              Details &amp; Ratings
            </button>
            {movie.imdbUrl && (
              <a
                href={movie.imdbUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono-tabular text-[11px] font-medium text-[#9C9890] transition-colors hover:text-[#F3F1EC] whitespace-nowrap shrink-0"
              >
                IMDb ↗
              </a>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleCompare(movie)}
              aria-label={isCompared ? `Open ${movie.title} in Face-Off` : `Compare ${movie.title}`}
              title={isCompared ? 'Open in Face-Off' : 'Compare in Face-Off'}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                isCompared
                  ? 'border-[#E5A93B] bg-[#E5A93B]/15 text-[#E5A93B]'
                  : 'border-white/[0.08] bg-transparent text-[#9C9890] hover:border-white/20 hover:text-[#F3F1EC]'
              }`}
            >
              <Scale className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onToggleWatchlist(movie)}
              aria-label={isSaved ? `Remove ${movie.title} from watchlist` : `Save ${movie.title} to watchlist`}
              title={isSaved ? 'Saved in Watchlist' : 'Save to Watchlist'}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                isSaved
                  ? 'border-[#E5A93B] bg-[#E5A93B]/15 text-[#E5A93B]'
                  : 'border-white/[0.08] bg-transparent text-[#9C9890] hover:border-white/20 hover:text-[#F3F1EC]'
              }`}
            >
              {isSaved ? (
                <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Bookmark className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
