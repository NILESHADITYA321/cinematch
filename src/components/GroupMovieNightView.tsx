import React, { useEffect, useMemo, useState } from 'react';
import { ThumbsDown, ThumbsUp, UserPlus, Users } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { MovieDTO } from '../lib/recommender';

export interface GroupSession {
  id: number;
  groupName: string;
  inviteCode: string;
  members: Array<{ userId: number; name: string }>;
  voteScoreByMovie: Record<string, number>;
  myVotesByMovie: Record<string, number>;
  memberPrefs: Array<{
    preferredGenres: string[];
    preferredIndustries: string[];
    preferredLanguages: string[];
  }>;
}

interface GroupMovieNightViewProps {
  movies: MovieDTO[];
  isSignedIn: boolean;
  onSignIn: () => void;
  onSelectMovie: (movie: MovieDTO) => void;
}

export const GroupMovieNightView: React.FC<GroupMovieNightViewProps> = ({
  movies,
  isSignedIn,
  onSignIn,
  onSelectMovie,
}) => {
  const [groups, setGroups] = useState<GroupSession[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<number | null>(null);
  const [groupName, setGroupName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadGroups = async () => {
    if (!isSignedIn) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/groups');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load groups.');
      const list = Array.isArray(data.groups) ? (data.groups as GroupSession[]) : [];
      setGroups(list);
      if (list.length > 0 && !activeGroupId) {
        setActiveGroupId(list[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load groups.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isSignedIn) {
      loadGroups();
    } else {
      setGroups([]);
      setActiveGroupId(null);
    }
  }, [isSignedIn]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) ?? groups[0] ?? null,
    [groups, activeGroupId],
  );

  // Compute Group Consensus Ranking combining member preferences + group votes
  const rankedMovies = useMemo(() => {
    if (!activeGroup) return [];
    const genreCounts = new Map<string, number>();
    const industryCounts = new Map<string, number>();

    activeGroup.memberPrefs.forEach((p) => {
      p.preferredGenres.forEach((g) => genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1));
      p.preferredIndustries.forEach((i) =>
        industryCounts.set(i, (industryCounts.get(i) ?? 0) + 1),
      );
    });

    const memberCount = Math.max(1, activeGroup.members.length);

    return movies
      .map((m) => {
        const voteScore = Number(activeGroup.voteScoreByMovie[String(m.id)] ?? 0);
        const myVote = Number(activeGroup.myVotesByMovie[String(m.id)] ?? 0);
        const sharedGenreHits = m.genres.reduce(
          (sum, g) => sum + (genreCounts.get(g) ?? 0),
          0,
        );
        const sharedIndustryHits = industryCounts.get(m.industry) ?? 0;
        const consensusScore =
          voteScore * 20 +
          Math.round(((sharedGenreHits + sharedIndustryHits) / memberCount) * 15) +
          m.avgRating * 5;

        return {
          movie: m,
          voteScore,
          myVote,
          consensusScore: Math.round(consensusScore),
        };
      })
      .sort((a, b) => b.consensusScore - a.consensusScore);
  }, [activeGroup, movies]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setError(null);
    try {
      const res = await authFetch('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ groupName: groupName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create group.');
      setGroupName('');
      await loadGroups();
      if (data.group?.id) setActiveGroupId(data.group.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create group.');
    }
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setError(null);
    try {
      const res = await authFetch('/api/groups/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: inviteCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to join group.');
      setInviteCode('');
      await loadGroups();
      if (data.group?.id) setActiveGroupId(data.group.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join group.');
    }
  };

  const handleVote = async (movieId: number, vote: 1 | -1) => {
    if (!activeGroup) return;
    setError(null);
    try {
      const res = await authFetch(`/api/groups/${activeGroup.id}/vote`, {
        method: 'POST',
        body: JSON.stringify({ movieId, vote }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit vote.');
      await loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit vote.');
    }
  };

  if (!isSignedIn) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#111318] p-10 text-center">
        <Users className="mx-auto h-8 w-8 text-[#E5A93B]" aria-hidden="true" />
        <h1 className="headline-balance font-display mt-4 text-3xl font-semibold text-[#F3F1EC]">
          Group Movie Night
        </h1>
        <p className="mx-auto mt-2 max-w-lg text-sm text-[#A39F97]">
          Create a shared room with an invite code, merge everyone&rsquo;s genre and industry
          preferences, and vote together on tonight&rsquo;s film. Sign in with Google to persist
          your group rooms and votes.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-[#E5A93B] px-6 text-sm font-semibold text-[#08090B] transition-colors hover:bg-[#F0BE5C]"
        >
          Sign In to Start a Group
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="border-b border-white/[0.08] pb-6">
        <p className="text-xs font-medium text-[#E5A93B]">Collaborative Watch Planning</p>
        <h1 className="headline-balance font-display mt-1 text-3xl font-semibold tracking-tight text-[#F3F1EC] md:text-4xl">
          Group Movie Night
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#A39F97]">
          Create a room or join with an invite code. CineMatch blends all members&rsquo; taste
          profiles and live votes to rank the best shared picks.
        </p>
      </div>

      {/* Create or Join */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <form
          onSubmit={handleCreateGroup}
          className="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#111318] p-5 sm:flex-row"
        >
          <input
            type="text"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Room name (e.g. Friday Thriller Club)"
            className="h-10 flex-1 rounded-lg border border-white/[0.12] bg-[#08090B] px-3 text-xs text-[#F3F1EC] placeholder-[#78746C] focus:border-[#E5A93B] focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#E5A93B] px-4 text-xs font-semibold text-[#08090B] hover:bg-[#F0BE5C] whitespace-nowrap shrink-0"
          >
            Create Group
          </button>
        </form>

        <form
          onSubmit={handleJoinGroup}
          className="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#111318] p-5 sm:flex-row"
        >
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            placeholder="Enter invite code (e.g. CM-8X2K9)"
            className="h-10 flex-1 rounded-lg border border-white/[0.12] bg-[#08090B] px-3 text-xs uppercase text-[#F3F1EC] placeholder-[#78746C] focus:border-[#E5A93B] focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#161920] px-4 text-xs font-semibold text-[#F3F1EC] hover:border-[#E5A93B] hover:text-[#E5A93B] whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Join Room
          </button>
        </form>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-950/25 p-4 text-xs text-red-200">
          {error}
        </div>
      )}

      {loading && groups.length === 0 ? (
        <p className="text-sm text-[#9C9890]">Loading your movie night groups...</p>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111318] p-8 text-center">
          <p className="text-sm text-[#C7C2B8]">
            You haven&rsquo;t joined any movie night groups yet. Create one above to get an invite
            code you can share with friends.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Group Tabs */}
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveGroupId(g.id)}
                className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeGroup?.id === g.id
                    ? 'bg-[#E5A93B] text-[#08090B]'
                    : 'border border-white/[0.08] bg-[#111318] text-[#C7C2B8] hover:border-white/20'
                }`}
              >
                {g.groupName}
              </button>
            ))}
          </div>

          {activeGroup && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#111318] px-5 py-4 text-xs">
                <div className="space-y-1">
                  <p className="font-semibold text-[#F3F1EC]">{activeGroup.groupName}</p>
                  <p className="text-[#9C9890]">
                    Members: {activeGroup.members.map((m) => m.name).join(', ')}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[#9C9890]">Share Invite Code: </span>
                  <span className="font-mono-tabular font-semibold text-[#E5A93B]">
                    {activeGroup.inviteCode}
                  </span>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111318]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-[#14171D] text-[#9C9890]">
                      <th className="px-4 py-3 font-medium">Film</th>
                      <th className="hidden px-4 py-3 font-medium sm:table-cell">Industry &amp; Genres</th>
                      <th className="px-4 py-3 text-right font-medium">Consensus</th>
                      <th className="px-4 py-3 text-right font-medium">Votes</th>
                      <th className="px-4 py-3 text-right font-medium">Your Vote</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {rankedMovies.slice(0, 12).map((row) => (
                      <tr key={row.movie.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => onSelectMovie(row.movie)}
                            className="text-left font-medium text-[#F3F1EC] hover:text-[#E5A93B]"
                          >
                            {row.movie.title}{' '}
                            <span className="font-mono-tabular text-[#8D8981]">
                              ({row.movie.releaseYear})
                            </span>
                          </button>
                        </td>
                        <td className="hidden px-4 py-3 text-[#9C9890] sm:table-cell">
                          {row.movie.industry} · {row.movie.genres.slice(0, 2).join(', ')}
                        </td>
                        <td className="font-mono-tabular px-4 py-3 text-right font-semibold text-[#E5A93B]">
                          {row.consensusScore}
                        </td>
                        <td className="font-mono-tabular px-4 py-3 text-right text-[#E6E2D8]">
                          {row.voteScore > 0 ? `+${row.voteScore}` : row.voteScore}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleVote(row.movie.id, 1)}
                              aria-label={`Upvote ${row.movie.title}`}
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                                row.myVote === 1
                                  ? 'border-[#E5A93B] bg-[#E5A93B]/20 text-[#E5A93B]'
                                  : 'border-white/[0.08] text-[#9C9890] hover:border-white/25 hover:text-[#F3F1EC]'
                              }`}
                            >
                              <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVote(row.movie.id, -1)}
                              aria-label={`Pass ${row.movie.title}`}
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                                row.myVote === -1
                                  ? 'border-red-400 bg-red-500/15 text-red-300'
                                  : 'border-white/[0.08] text-[#9C9890] hover:border-white/25 hover:text-[#F3F1EC]'
                              }`}
                            >
                              <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
