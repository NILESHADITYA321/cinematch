import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Eye,
  EyeOff,
  Play,
  Star,
  X,
} from 'lucide-react';
import type { MovieDTO } from '../lib/recommender';
import { PosterArtwork } from './PosterArtwork';

interface ReviewItem {
  id: number;
  userName: string;
  rating: number;
  review: string;
  containsSpoiler: boolean;
  ratingDate: string;
}

interface MovieDetailModalProps {
  movie: MovieDTO | null;
  spoilerFreeMode: boolean;
  isSaved: boolean;
  userRating?: { rating: number; review: string; containsSpoiler: boolean };
  collections: string[];
  onClose: () => void;
  onSaveWatchlist: (movie: MovieDTO, collectionName: string) => void;
  onSubmitRating: (
    movieId: number,
    rating: number,
    review: string,
    containsSpoiler: boolean,
  ) => Promise<void>;
}

export const MovieDetailModal: React.FC<MovieDetailModalProps> = ({
  movie,
  spoilerFreeMode,
  isSaved,
  userRating,
  collections,
  onClose,
  onSaveWatchlist,
  onSubmitRating,
}) => {
  const [revealSpoiler, setRevealSpoiler] = useState(false);
  const [selectedCollection, setSelectedCollection] = useState(
    collections[0] ?? 'Weekend Watchlist',
  );
  const [ratingScore, setRatingScore] = useState<number>(userRating?.rating ?? 8);
  const [reviewText, setReviewText] = useState<string>(userRating?.review ?? '');
  const [containsSpoiler, setContainsSpoiler] = useState<boolean>(
    userRating?.containsSpoiler ?? false,
  );
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [hiddenSpoilerCount, setHiddenSpoilerCount] = useState<number>(0);
  const [loadingReviews, setLoadingReviews] = useState<boolean>(false);
  const [savingRating, setSavingRating] = useState<boolean>(false);
  const [ratingFeedback, setRatingFeedback] = useState<string>('');
  const [imdbSnapshot, setImdbSnapshot] = useState<{
    imdbRating: number;
    imdbVoteCount: number;
    imdbSyncedAt: string | null;
    liveRank: number | null;
    publicReviewCount: number | null;
    publicRatingCount: number | null;
    letterboxdRating: number | null;
    letterboxdUrl: string | null;
    criticReviewCount: number | null;
    tomatometerScore: number | null;
    audienceScore: number | null;
    audienceBandedCount: string | null;
    rtUrl: string | null;
    communityAvgRating: number | null;
    communityRatingCount: number;
    totalPublicReviewCount: number;
  } | null>(null);
  const [loadingLiveFeed, setLoadingLiveFeed] = useState<boolean>(false);

  useEffect(() => {
    setRevealSpoiler(false);
    setRatingScore(userRating?.rating ?? 8);
    setReviewText(userRating?.review ?? '');
    setContainsSpoiler(userRating?.containsSpoiler ?? false);
    setRatingFeedback('');
  }, [movie?.id, userRating]);

  useEffect(() => {
    if (!movie) {
      setImdbSnapshot(null);
      return;
    }
    let active = true;
    setLoadingReviews(true);
    setLoadingLiveFeed(true);
    fetch(`/api/movies/${movie.id}/reviews?spoilerFree=${spoilerFreeMode}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setReviews(Array.isArray(data.reviews) ? data.reviews : []);
        setHiddenSpoilerCount(Number(data.hiddenCount ?? 0));
      })
      .catch(() => {
        if (active) setReviews([]);
      })
      .finally(() => {
        if (active) setLoadingReviews(false);
      });

    fetch(`/api/movies/${movie.id}/imdb`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setImdbSnapshot({
          imdbRating: typeof data.imdbRating === 'number' ? data.imdbRating : movie.avgRating,
          imdbVoteCount: typeof data.imdbVoteCount === 'number' ? data.imdbVoteCount : movie.ratingCount,
          imdbSyncedAt: typeof data.imdbSyncedAt === 'string' ? data.imdbSyncedAt : movie.imdbSyncedAt,
          liveRank: typeof data.liveRank === 'number' ? data.liveRank : null,
          publicReviewCount:
            typeof data.publicReviewCount === 'number'
              ? data.publicReviewCount
              : movie.publicReviewCount,
          publicRatingCount: typeof data.publicRatingCount === 'number' ? data.publicRatingCount : null,
          letterboxdRating: typeof data.letterboxdRating === 'number' ? data.letterboxdRating : null,
          letterboxdUrl: typeof data.letterboxdUrl === 'string' ? data.letterboxdUrl : null,
          criticReviewCount:
            typeof data.criticReviewCount === 'number'
              ? data.criticReviewCount
              : movie.criticReviewCount,
          tomatometerScore:
            typeof data.tomatometerScore === 'number'
              ? data.tomatometerScore
              : movie.tomatometerScore,
          audienceScore: typeof data.audienceScore === 'number' ? data.audienceScore : null,
          audienceBandedCount:
            typeof data.audienceBandedCount === 'string' ? data.audienceBandedCount : null,
          rtUrl: typeof data.rtUrl === 'string' ? data.rtUrl : null,
          communityAvgRating:
            typeof data.communityAvgRating === 'number' ? data.communityAvgRating : null,
          communityRatingCount: Number(data.communityRatingCount ?? movie.communityRatingCount),
          totalPublicReviewCount: Number(data.totalPublicReviewCount ?? 0),
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingLiveFeed(false);
      });

    return () => {
      active = false;
    };
  }, [movie, spoilerFreeMode]);

  useEffect(() => {
    if (!movie) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [movie, onClose]);

  if (!movie) return null;

  const handleRatingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRating(true);
    setRatingFeedback('');
    try {
      await onSubmitRating(movie.id, ratingScore, reviewText, containsSpoiler);
      setRatingFeedback('Your rating and review are saved.');
      const res = await fetch(`/api/movies/${movie.id}/reviews?spoilerFree=${spoilerFreeMode}`);
      const data = await res.json();
      setReviews(Array.isArray(data.reviews) ? data.reviews : []);
      setHiddenSpoilerCount(Number(data.hiddenCount ?? 0));
    } catch (err) {
      setRatingFeedback(err instanceof Error ? err.message : 'Unable to save rating.');
    } finally {
      setSavingRating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="movie-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0D0F13] text-[#F3F1EC]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close movie details"
          className="absolute right-4 top-4 z-20 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#08090B]/90 text-[#F3F1EC] transition-colors hover:border-[#E5A93B] hover:text-[#E5A93B]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-5">
            <PosterArtwork
              posterKey={movie.posterKey}
              title={movie.title}
              director={movie.director}
              releaseYear={movie.releaseYear}
              industry={movie.industry}
              language={movie.language}
              className="aspect-[4/3] w-full md:aspect-auto md:h-full md:min-h-[340px]"
            />
          </div>

          <div className="p-6 md:col-span-7 md:p-8">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9C9890]">
              <span>{movie.industry}</span>
              <span aria-hidden="true">·</span>
              <span>{movie.country}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{movie.releaseYear}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{movie.durationMins} min</span>
            </div>

            <h2
              id="movie-modal-title"
              className="headline-balance font-display mt-2 text-3xl font-semibold tracking-tight text-[#F3F1EC]"
            >
              {movie.title}
            </h2>

            <div className="mt-4 space-y-3 rounded-xl border border-white/[0.08] bg-[#14171D] p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#9C9890]">
                    <span>IMDb Rating Feed</span>
                    {movie.imdbId && (
                      <span className="font-mono-tabular text-[#8D8981]">· {movie.imdbId}</span>
                    )}
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono-tabular inline-flex items-center gap-1.5 text-lg font-semibold text-[#E5A93B]">
                      <Star className="h-4 w-4 fill-[#E5A93B]" aria-hidden="true" />
                      {(imdbSnapshot?.imdbRating ?? movie.avgRating).toFixed(1)} / 10
                    </span>
                    <span className="font-mono-tabular text-xs text-[#8D8981]">
                      ({(imdbSnapshot?.imdbVoteCount ?? movie.ratingCount).toLocaleString()} IMDb votes)
                    </span>
                  </div>
                  <p className="font-mono-tabular mt-1 text-[11px] text-[#B5B0A6]">
                    {imdbSnapshot?.liveRank
                      ? `Live IMDb Popularity Rank #${imdbSnapshot.liveRank.toLocaleString()}`
                      : 'Official IMDb Dataset Feed'}
                    {(imdbSnapshot?.imdbSyncedAt ?? movie.imdbSyncedAt) && (
                      <span className="text-[#8D8981]">
                        {' '}
                        · Synced{' '}
                        {new Date(
                          (imdbSnapshot?.imdbSyncedAt ?? movie.imdbSyncedAt) as string,
                        ).toLocaleDateString()}
                      </span>
                    )}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[#9C9890]">CineMatch Community</p>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono-tabular text-lg font-semibold text-[#F3F1EC]">
                      {imdbSnapshot?.communityAvgRating !== null &&
                      imdbSnapshot?.communityAvgRating !== undefined
                        ? `${imdbSnapshot.communityAvgRating.toFixed(1)} / 10`
                        : movie.communityAvgRating !== null
                          ? `${movie.communityAvgRating.toFixed(1)} / 10`
                          : 'Unrated'}
                    </span>
                    <span className="font-mono-tabular text-xs text-[#8D8981]">
                      ({imdbSnapshot?.communityRatingCount ?? movie.communityRatingCount} CineMatch
                      ratings)
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#8D8981]">{movie.genres.join(' · ')}</p>
                </div>
              </div>

              <div className="border-t border-white/[0.06] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#F3F1EC]">Live Public Review Counts</span>
                  {loadingLiveFeed ? (
                    <span className="text-[11px] text-[#8D8981]">Refreshing live feeds...</span>
                  ) : (
                    <span className="font-mono-tabular text-[11px] text-[#E5A93B]">
                      {(
                        imdbSnapshot?.totalPublicReviewCount ??
                        (movie.publicReviewCount ?? 0) +
                          (movie.criticReviewCount ?? 0) +
                          movie.communityRatingCount
                      ).toLocaleString()}{' '}
                      tracked public reviews
                    </span>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#B5B0A6]">
                  {(imdbSnapshot?.publicReviewCount ?? movie.publicReviewCount) !== null && (
                    <span>
                      Public Written Reviews:{' '}
                      <strong className="font-mono-tabular text-[#F3F1EC]">
                        {(
                          imdbSnapshot?.publicReviewCount ?? movie.publicReviewCount ?? 0
                        ).toLocaleString()}
                      </strong>
                      {imdbSnapshot?.letterboxdRating && (
                        <span className="font-mono-tabular text-[#8D8981]">
                          {' '}
                          ({imdbSnapshot.letterboxdRating}/5 on{' '}
                          {imdbSnapshot.letterboxdUrl ? (
                            <a
                              href={imdbSnapshot.letterboxdUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#E5A93B] hover:underline"
                            >
                              Letterboxd ↗
                            </a>
                          ) : (
                            'Letterboxd'
                          )}
                          )
                        </span>
                      )}
                    </span>
                  )}

                  {(imdbSnapshot?.criticReviewCount ?? movie.criticReviewCount) !== null && (
                    <span>
                      Critic Reviews:{' '}
                      <strong className="font-mono-tabular text-[#F3F1EC]">
                        {(
                          imdbSnapshot?.criticReviewCount ?? movie.criticReviewCount ?? 0
                        ).toLocaleString()}
                      </strong>
                      {(imdbSnapshot?.tomatometerScore ?? movie.tomatometerScore) !== null && (
                        <span className="font-mono-tabular text-[#8D8981]">
                          {' '}
                          ({imdbSnapshot?.tomatometerScore ?? movie.tomatometerScore}% Tomatometer
                          {imdbSnapshot?.audienceScore !== null &&
                          imdbSnapshot?.audienceScore !== undefined
                            ? ` · ${imdbSnapshot.audienceScore}% Audience`
                            : ''}
                          )
                        </span>
                      )}
                    </span>
                  )}

                  {imdbSnapshot?.rtUrl && (
                    <a
                      href={imdbSnapshot.rtUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#E5A93B] hover:underline"
                    >
                      Rotten Tomatoes ↗
                    </a>
                  )}
                </div>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#D8D4CA]">{movie.description}</p>

            {/* Director & Cast */}
            <div className="mt-5 space-y-1.5 border-t border-white/[0.08] pt-4 text-xs">
              <p className="text-[#9C9890]">
                <span className="font-medium text-[#F3F1EC]">Director:</span> {movie.director}
              </p>
              <p className="text-[#9C9890]">
                <span className="font-medium text-[#F3F1EC]">Cast:</span>{' '}
                {movie.castList.join(', ')}
              </p>
            </div>

            {/* Language Bridge */}
            <div className="mt-4 space-y-1.5 border-t border-white/[0.08] pt-4 text-xs">
              <p className="text-[#9C9890]">
                <span className="font-medium text-[#F3F1EC]">Original Audio:</span>{' '}
                {movie.language}
              </p>
              <p className="text-[#9C9890]">
                <span className="font-medium text-[#F3F1EC]">Subtitles Available:</span>{' '}
                {movie.subtitleLanguages.join(', ')}
              </p>
              <p className="text-[#9C9890]">
                <span className="font-medium text-[#F3F1EC]">Dubbed Audio:</span>{' '}
                {movie.dubbedLanguages.length > 0
                  ? movie.dubbedLanguages.join(', ')
                  : 'Original audio with subtitles'}
              </p>
            </div>

            {/* Spoiler-Free Mode Guard */}
            {movie.spoilerNote && (
              <div className="mt-5 rounded-xl border border-white/[0.08] bg-[#14171D] p-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs font-medium text-[#E5A93B]">
                    Plot Twist &amp; Ending Notes
                  </span>
                  <button
                    type="button"
                    onClick={() => setRevealSpoiler((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D8D4CA] hover:text-[#E5A93B] whitespace-nowrap shrink-0"
                  >
                    {revealSpoiler || !spoilerFreeMode ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        Hide Plot Note
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Reveal Spoiler
                      </>
                    )}
                  </button>
                </div>
                {revealSpoiler || !spoilerFreeMode ? (
                  <p className="mt-2 text-xs leading-relaxed text-[#C7C2B8]">
                    {movie.spoilerNote}
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-[#8D8981]">
                    Protected by Spoiler-Free Mode. Click &ldquo;Reveal Spoiler&rdquo; if you have
                    already seen the film.
                  </p>
                )}
              </div>
            )}

            {/* Where to Watch & External Links */}
            <div className="mt-5 border-t border-white/[0.08] pt-4">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#F3F1EC]">
                  Where to Watch · JustWatch OTT Availability
                </p>
                {movie.justwatchUrl && (
                  <a
                    href={movie.justwatchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E5A93B] hover:underline"
                  >
                    <span>JustWatch Guide</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {movie.streamingPlatforms.map((platform) => {
                  const isRegional = platform.scope === 'Regional';
                  const modeLabel =
                    platform.monetizationType && platform.monetizationType !== 'FLATRATE'
                      ? ` · ${platform.monetizationType.charAt(0) + platform.monetizationType.slice(1).toLowerCase()}`
                      : '';
                  return (
                    <a
                      key={`${platform.name}-${platform.region}-${platform.monetizationType ?? 'stream'}`}
                      href={platform.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isRegional
                          ? 'border-[#E5A93B]/35 bg-[#E5A93B]/10 text-[#F3F1EC] hover:border-[#E5A93B] hover:text-[#E5A93B]'
                          : 'border-white/[0.1] bg-[#161920] text-[#F3F1EC] hover:border-[#E5A93B] hover:text-[#E5A93B]'
                      }`}
                    >
                      <span>{platform.name}</span>
                      <span className="font-mono-tabular text-[11px] text-[#9C9890]">
                        ({platform.region}
                        {platform.scope ? ` · ${platform.scope}` : ''}
                        {modeLabel})
                      </span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  );
                })}
                <a
                  href={movie.trailerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5A93B]/40 bg-[#E5A93B]/10 px-3 py-2 text-xs font-medium text-[#E5A93B] transition-colors hover:bg-[#E5A93B]/20 whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Watch Trailer</span>
                </a>
                <a
                  href={movie.imdbUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5A93B]/35 bg-[#161920] px-3 py-2 text-xs font-medium text-[#E5A93B] transition-colors hover:border-[#E5A93B] whitespace-nowrap shrink-0"
                >
                  <span>IMDb Title</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
                <a
                  href={movie.imdbRatingsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-xs text-[#C7C2B8] transition-colors hover:border-white/25 hover:text-[#F3F1EC] whitespace-nowrap shrink-0"
                >
                  <span>IMDb Ratings</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
                <a
                  href={movie.imdbReviewsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-xs text-[#C7C2B8] transition-colors hover:border-white/25 hover:text-[#F3F1EC] whitespace-nowrap shrink-0"
                >
                  <span>IMDb Reviews</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>

            {/* Smart Watchlist Save */}
            <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-white/[0.08] pt-4">
              <label htmlFor="collection-select" className="sr-only">
                Watchlist collection
              </label>
              <select
                id="collection-select"
                value={selectedCollection}
                onChange={(e) => setSelectedCollection(e.target.value)}
                className="h-10 rounded-lg border border-white/[0.12] bg-[#14171D] px-3 text-xs text-[#F3F1EC] focus:border-[#E5A93B] focus:outline-none"
              >
                {collections.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSaveWatchlist(movie, selectedCollection)}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E5A93B] px-4 text-xs font-semibold text-[#08090B] transition-colors hover:bg-[#F0BE5C] whitespace-nowrap shrink-0"
              >
                {isSaved ? (
                  <>
                    <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
                    Add to Another Collection
                  </>
                ) : (
                  <>
                    <Bookmark className="h-4 w-4" aria-hidden="true" />
                    Save to Watchlist
                  </>
                )}
              </button>
            </div>

            {/* Rate & Review Form */}
            <form
              onSubmit={handleRatingSubmit}
              className="mt-6 space-y-3 border-t border-white/[0.08] pt-5"
            >
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-sm font-semibold text-[#F3F1EC]">Rate &amp; Review</h3>
                <span className="font-mono-tabular text-sm font-semibold text-[#E5A93B]">
                  {ratingScore} / 10
                </span>
              </div>

              <input
                type="range"
                min={1}
                max={10}
                step={0.5}
                value={ratingScore}
                onChange={(e) => setRatingScore(Number(e.target.value))}
                aria-label="Movie rating from 1 to 10"
                className="w-full accent-[#E5A93B]"
              />

              <textarea
                rows={2}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder="Share your thoughts on the direction, pacing, or performances..."
                className="w-full rounded-lg border border-white/[0.12] bg-[#14171D] p-3 text-xs text-[#F3F1EC] placeholder-[#78746C] focus:border-[#E5A93B] focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-[#B5B0A6]">
                  <input
                    type="checkbox"
                    checked={containsSpoiler}
                    onChange={(e) => setContainsSpoiler(e.target.checked)}
                    className="h-4 w-4 rounded border-white/20 bg-[#14171D] accent-[#E5A93B]"
                  />
                  Contains plot spoilers
                </label>

                <button
                  type="submit"
                  disabled={savingRating}
                  className="inline-flex h-10 items-center rounded-lg border border-white/15 bg-[#191C24] px-4 text-xs font-semibold text-[#F3F1EC] transition-colors hover:border-[#E5A93B] hover:text-[#E5A93B] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {savingRating ? 'Saving...' : 'Submit Rating'}
                </button>
              </div>
              {ratingFeedback && (
                <p className="text-xs text-[#E5A93B]" role="status">
                  {ratingFeedback}
                </p>
              )}
            </form>

            {/* Community Reviews */}
            <div className="mt-6 border-t border-white/[0.08] pt-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#F3F1EC]">Community Notes</h3>
                {hiddenSpoilerCount > 0 && (
                  <span className="text-xs text-[#8D8981]">
                    {hiddenSpoilerCount} spoiler review{hiddenSpoilerCount > 1 ? 's' : ''} hidden
                  </span>
                )}
              </div>

              {loadingReviews ? (
                <p className="text-xs text-[#8D8981]">Loading community reviews...</p>
              ) : reviews.length === 0 && !userRating ? (
                <p className="text-xs text-[#8D8981]">
                  No community reviews yet. Be the first to rate this film.
                </p>
              ) : (
                <div className="space-y-3">
                  {userRating &&
                    reviews.length === 0 &&
                    (!spoilerFreeMode || !userRating.containsSpoiler) && (
                      <div className="rounded-lg border border-[#E5A93B]/25 bg-[#14171D] p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#E5A93B]">Your Review</span>
                          <span className="font-mono-tabular text-[#E5A93B]">
                            {userRating.rating.toFixed(1)} / 10
                          </span>
                        </div>
                        {userRating.review && (
                          <p className="mt-1.5 text-[#C7C2B8]">{userRating.review}</p>
                        )}
                      </div>
                    )}
                  {reviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-lg border border-white/[0.06] bg-[#14171D] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#F3F1EC]">{rev.userName}</span>
                        <span className="font-mono-tabular text-[#E5A93B]">
                          {rev.rating.toFixed(1)} / 10
                        </span>
                      </div>
                      {rev.review && <p className="mt-1.5 text-[#C7C2B8]">{rev.review}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
