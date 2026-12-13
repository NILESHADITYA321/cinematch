import React from 'react';
import { ArrowLeftRight, Star } from 'lucide-react';
import type { MovieDTO } from '../lib/recommender';
import { PosterArtwork } from './PosterArtwork';

interface MovieFaceOffViewProps {
  movies: MovieDTO[];
  leftMovieId: number;
  rightMovieId: number;
  onChangeLeft: (id: number) => void;
  onChangeRight: (id: number) => void;
  onSelectMovie: (movie: MovieDTO) => void;
}

export const MovieFaceOffView: React.FC<MovieFaceOffViewProps> = ({
  movies,
  leftMovieId,
  rightMovieId,
  onChangeLeft,
  onChangeRight,
  onSelectMovie,
}) => {
  const left = movies.find((m) => m.id === leftMovieId) ?? movies[0];
  const right = movies.find((m) => m.id === rightMovieId) ?? movies[1] ?? movies[0];

  if (!left || !right) return null;

  const swapMovies = () => {
    onChangeLeft(right.id);
    onChangeRight(left.id);
  };

  const rows: Array<{ label: string; leftVal: string; rightVal: string; highlight?: 'left' | 'right' | 'tie'; linkLeft?: string; linkRight?: string }> = [
    {
      label: 'IMDb Rating Feed',
      leftVal: `${left.avgRating.toFixed(1)} / 10 (${left.ratingCount.toLocaleString()} IMDb votes)`,
      rightVal: `${right.avgRating.toFixed(1)} / 10 (${right.ratingCount.toLocaleString()} IMDb votes)`,
      highlight:
        left.avgRating > right.avgRating ? 'left' : right.avgRating > left.avgRating ? 'right' : 'tie',
    },
    {
      label: 'Live Public Reviews',
      leftVal: `${((left.publicReviewCount ?? 0) + (left.criticReviewCount ?? 0) + left.communityRatingCount).toLocaleString()} total (${left.publicReviewCount !== null ? `${left.publicReviewCount.toLocaleString()} written` : 'open details to sync'}${left.criticReviewCount !== null ? ` · ${left.criticReviewCount} critic` : ''})`,
      rightVal: `${((right.publicReviewCount ?? 0) + (right.criticReviewCount ?? 0) + right.communityRatingCount).toLocaleString()} total (${right.publicReviewCount !== null ? `${right.publicReviewCount.toLocaleString()} written` : 'open details to sync'}${right.criticReviewCount !== null ? ` · ${right.criticReviewCount} critic` : ''})`,
    },
    {
      label: 'Critics Tomatometer',
      leftVal:
        left.tomatometerScore !== null
          ? `${left.tomatometerScore}% (${left.criticReviewCount ?? 0} critic reviews)`
          : 'Open Details to fetch',
      rightVal:
        right.tomatometerScore !== null
          ? `${right.tomatometerScore}% (${right.criticReviewCount ?? 0} critic reviews)`
          : 'Open Details to fetch',
    },
    {
      label: 'CineMatch Community',
      leftVal:
        left.communityAvgRating !== null
          ? `${left.communityAvgRating.toFixed(1)} / 10 (${left.communityRatingCount} ratings)`
          : 'No user ratings yet',
      rightVal:
        right.communityAvgRating !== null
          ? `${right.communityAvgRating.toFixed(1)} / 10 (${right.communityRatingCount} ratings)`
          : 'No user ratings yet',
    },
    {
      label: 'IMDb Entry',
      leftVal: left.imdbId || 'View on IMDb',
      rightVal: right.imdbId || 'View on IMDb',
      linkLeft: left.imdbUrl,
      linkRight: right.imdbUrl,
    },
    {
      label: 'Industry & Country',
      leftVal: `${left.industry} · ${left.country}`,
      rightVal: `${right.industry} · ${right.country}`,
    },
    {
      label: 'Original Language',
      leftVal: left.language,
      rightVal: right.language,
    },
    {
      label: 'Genres',
      leftVal: left.genres.join(', '),
      rightVal: right.genres.join(', '),
    },
    {
      label: 'Release Year',
      leftVal: String(left.releaseYear),
      rightVal: String(right.releaseYear),
    },
    {
      label: 'Runtime',
      leftVal: `${left.durationMins} minutes`,
      rightVal: `${right.durationMins} minutes`,
    },
    {
      label: 'Director',
      leftVal: left.director,
      rightVal: right.director,
    },
    {
      label: 'Lead Cast',
      leftVal: left.castList.join(', '),
      rightVal: right.castList.join(', '),
    },
    {
      label: 'Popularity Index',
      leftVal: `${left.popularity} / 100`,
      rightVal: `${right.popularity} / 100`,
    },
    {
      label: 'Subtitle & Dub Reach',
      leftVal: `${left.subtitleLanguages.length} subtitles · ${left.dubbedLanguages.length} dubs`,
      rightVal: `${right.subtitleLanguages.length} subtitles · ${right.dubbedLanguages.length} dubs`,
    },
    {
      label: 'Where to Watch (JustWatch)',
      leftVal: left.streamingPlatforms.map((p) => `${p.name} (${p.region})`).join(', '),
      rightVal: right.streamingPlatforms.map((p) => `${p.name} (${p.region})`).join(', '),
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-[#E5A93B]">Side-by-Side Comparison</p>
          <h1 className="headline-balance font-display mt-1 text-3xl font-semibold tracking-tight text-[#F3F1EC] md:text-4xl">
            Movie Face-Off
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A39F97]">
            Compare audience ratings, runtime, cultural origins, Language Bridge availability, and
            cast side by side before deciding what to screen tonight.
          </p>
        </div>

        <button
          type="button"
          onClick={swapMovies}
          className="inline-flex h-10 items-center gap-2 self-start rounded-lg border border-white/[0.12] bg-[#111318] px-4 text-xs font-medium text-[#F3F1EC] transition-colors hover:border-[#E5A93B] hover:text-[#E5A93B] whitespace-nowrap shrink-0"
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          Swap Films
        </button>
      </div>

      {/* Selectors + Posters */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {[
          { side: 'Contender A', movie: left, value: left.id, onChange: onChangeLeft },
          { side: 'Contender B', movie: right, value: right.id, onChange: onChangeRight },
        ].map((slot) => (
          <div
            key={slot.side}
            className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111318]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
              <span className="text-xs font-medium text-[#9C9890]">{slot.side}</span>
              <select
                aria-label={`Select ${slot.side}`}
                value={slot.value}
                onChange={(e) => slot.onChange(Number(e.target.value))}
                className="h-9 max-w-[260px] rounded-lg border border-white/[0.12] bg-[#08090B] px-3 text-xs text-[#F3F1EC] focus:border-[#E5A93B] focus:outline-none"
              >
                {movies.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.releaseYear})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5">
              <div className="sm:col-span-2">
                <PosterArtwork
                  posterKey={slot.movie.posterKey}
                  title={slot.movie.title}
                  director={slot.movie.director}
                  releaseYear={slot.movie.releaseYear}
                  industry={slot.movie.industry}
                  language={slot.movie.language}
                  className="aspect-[4/3] h-full w-full"
                />
              </div>
              <div className="flex flex-col justify-between p-5 sm:col-span-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#9C9890]">{slot.movie.industry}</span>
                    <span className="font-mono-tabular inline-flex items-center gap-1 text-sm font-semibold text-[#E5A93B]">
                      <Star className="h-4 w-4 fill-[#E5A93B]" aria-hidden="true" />
                      {slot.movie.avgRating.toFixed(1)}
                    </span>
                  </div>
                  <h2 className="font-display mt-1 text-xl font-semibold text-[#F3F1EC]">
                    {slot.movie.title}
                  </h2>
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[#A39F97]">
                    {slot.movie.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectMovie(slot.movie)}
                  className="mt-4 self-start text-xs font-medium text-[#E5A93B] hover:underline"
                >
                  Open Full Details
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Structured Comparison Table */}
      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111318]">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] bg-[#14171D] text-xs text-[#9C9890]">
              <th className="px-5 py-3.5 font-medium">Attribute</th>
              <th className="px-5 py-3.5 font-semibold text-[#F3F1EC]">{left.title}</th>
              <th className="px-5 py-3.5 font-semibold text-[#F3F1EC]">{right.title}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {rows.map((row) => (
              <tr key={row.label} className="hover:bg-white/[0.02]">
                <td className="px-5 py-3.5 text-xs font-medium text-[#9C9890]">{row.label}</td>
                <td
                  className={`px-5 py-3.5 text-xs ${
                    row.highlight === 'left'
                      ? 'font-mono-tabular font-semibold text-[#E5A93B]'
                      : 'text-[#E6E2D8]'
                  }`}
                >
                  {row.linkLeft ? (
                    <a
                      href={row.linkLeft}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono-tabular text-[#E5A93B] hover:underline"
                    >
                      {row.leftVal} ↗
                    </a>
                  ) : (
                    row.leftVal
                  )}
                </td>
                <td
                  className={`px-5 py-3.5 text-xs ${
                    row.highlight === 'right'
                      ? 'font-mono-tabular font-semibold text-[#E5A93B]'
                      : 'text-[#E6E2D8]'
                  }`}
                >
                  {row.linkRight ? (
                    <a
                      href={row.linkRight}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono-tabular text-[#E5A93B] hover:underline"
                    >
                      {row.rightVal} ↗
                    </a>
                  ) : (
                    row.rightVal
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
