import React from 'react';
import { Bookmark, BookmarkCheck, ExternalLink, Scale, Star, Tv } from 'lucide-react';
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
  const visiblePlatforms = movie.streamingPlatforms.slice(0, 3);
  const extraPlatformCount = Math.max(0, movie.streamingPlatforms.length - visiblePlatforms.length);
  const hasJustWatchFeed =
    Boolean(movie.justwatchSyncedAt) ||
    movie.streamingPlatforms.some((p) => p.source === 'JustWatch');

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

          {/* Live JustWatch Regional & Global OTT Availability Badges */}
          {visiblePlatforms.length > 0 && (
            <div className="mt-3 border-t border-white/[0.06] pt-2.5">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] text-[#8D8981]">
                <span className="inline-flex items-center gap-1 font-medium text-[#B5B0A6]">
                  <Tv className="h-3 w-3 text-[#E5A93B]" aria-hidden="true" />
                  {hasJustWatchFeed ? 'JustWatch OTT' : 'Where to Stream'}
                </span>
                {movie.justwatchUrl && (
                  <a
                    href={movie.justwatchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#9C9890] transition-colors hover:text-[#E5A93B]"
                  >
                    All regions ↗
                  </a>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {visiblePlatforms.map((platform) => {
                  const isRegional = platform.scope === 'Regional';
                  const offerMode =
                    platform.monetizationType === 'RENT'
                      ? ' · Rent'
                      : platform.monetizationType === 'BUY'
                        ? ' · Buy'
                        : platform.monetizationType === 'FREE' || platform.monetizationType === 'ADS'
                          ? ' · Free'
                          : '';
                  return (
                    <a
                      key={`${platform.name}-${platform.region}-${platform.monetizationType ?? 'stream'}`}
                      href={platform.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`${platform.name} (${platform.region}${isRegional ? ' Regional OTT' : ' Global OTT'}${offerMode})`}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        isRegional
                          ? 'border-[#E5A93B]/35 bg-[#E5A93B]/10 text-[#F3F1EC] hover:border-[#E5A93B]'
                          : 'border-white/[0.1] bg-[#161920] text-[#D8D4CA] hover:border-white/25 hover:text-[#F3F1EC]'
                      }`}
                    >
                      <span className="truncate max-w-[120px]">{platform.name}</span>
                      <span
                        className={`font-mono-tabular text-[10px] ${
                          isRegional ? 'text-[#E5A93B]' : 'text-[#8D8981]'
                        }`}
                      >
                        {platform.region}
                        {offerMode}
                      </span>
                      <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-70" aria-hidden="true" />
                    </a>
                  );
                })}
                {extraPlatformCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onSelect(movie)}
                    className="font-mono-tabular rounded-md border border-white/[0.08] px-2 py-1 text-[10px] text-[#9C9890] transition-colors hover:border-[#E5A93B]/40 hover:text-[#E5A93B] whitespace-nowrap"
                  >
                    +{extraPlatformCount} more
                  </button>
                )}
              </div>
            </div>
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
