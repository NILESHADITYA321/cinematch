import React, { useState } from 'react';
import { Film } from 'lucide-react';

interface PosterArtworkProps {
  posterKey: string;
  title: string;
  director: string;
  releaseYear: number;
  industry: string;
  language: string;
  className?: string;
}

const PALETTES: Record<string, { bg: string; accent: string; sub: string }> = {
  'typographic:hollywood-teal': { bg: 'from-[#0D1F26] via-[#0B141A] to-[#08090B]', accent: 'text-[#67C3D0]', sub: 'border-[#67C3D0]/20' },
  'typographic:western-ochre': { bg: 'from-[#2A1B10] via-[#17110C] to-[#08090B]', accent: 'text-[#E5A93B]', sub: 'border-[#E5A93B]/20' },
  'typographic:hallyuwood-crimson': { bg: 'from-[#281014] via-[#150C0E] to-[#08090B]', accent: 'text-[#E86A78]', sub: 'border-[#E86A78]/20' },
  'typographic:hallyuwood-indigo': { bg: 'from-[#13192D] via-[#0C101C] to-[#08090B]', accent: 'text-[#8EA4E8]', sub: 'border-[#8EA4E8]/20' },
  'typographic:horror-charcoal': { bg: 'from-[#1A1D21] via-[#101215] to-[#08090B]', accent: 'text-[#C8CDD6]', sub: 'border-white/15' },
  'typographic:bollywood-amber': { bg: 'from-[#2B1F0E] via-[#18130B] to-[#08090B]', accent: 'text-[#F0B852]', sub: 'border-[#F0B852]/20' },
  'typographic:bollywood-slate': { bg: 'from-[#1B2028] via-[#111419] to-[#08090B]', accent: 'text-[#D6C5A9]', sub: 'border-white/15' },
  'typographic:comedy-gold': { bg: 'from-[#29210F] via-[#17130B] to-[#08090B]', accent: 'text-[#F2C36B]', sub: 'border-[#F2C36B]/20' },
  'typographic:nollywood-bronze': { bg: 'from-[#261B12] via-[#15100C] to-[#08090B]', accent: 'text-[#DDA15E]', sub: 'border-[#DDA15E]/20' },
  'typographic:lollywood-rose': { bg: 'from-[#28161E] via-[#160E12] to-[#08090B]', accent: 'text-[#E598A8]', sub: 'border-[#E598A8]/20' },
  'typographic:lollywood-iron': { bg: 'from-[#1D1C1B] via-[#121110] to-[#08090B]', accent: 'text-[#D99B52]', sub: 'border-[#D99B52]/20' },
  'typographic:dhallywood-emerald': { bg: 'from-[#0F241D] via-[#0B1612] to-[#08090B]', accent: 'text-[#6CC4A1]', sub: 'border-[#6CC4A1]/20' },
  'typographic:ghollywood-gold': { bg: 'from-[#291F0D] via-[#16120B] to-[#08090B]', accent: 'text-[#E5A93B]', sub: 'border-[#E5A93B]/20' },
  'typographic:tollywood-crimson': { bg: 'from-[#2C1311] via-[#180C0B] to-[#08090B]', accent: 'text-[#EB7A67]', sub: 'border-[#EB7A67]/20' },
  'typographic:tollywood-ochre': { bg: 'from-[#241C14] via-[#14100C] to-[#08090B]', accent: 'text-[#E0B370]', sub: 'border-[#E0B370]/20' },
  'typographic:bengali-ink': { bg: 'from-[#161C24] via-[#0E1218] to-[#08090B]', accent: 'text-[#A6B8CC]', sub: 'border-white/15' },
  'typographic:kollywood-slate': { bg: 'from-[#1C1E24] via-[#111216] to-[#08090B]', accent: 'text-[#D9A756]', sub: 'border-[#D9A756]/20' },
  'typographic:kollywood-warm': { bg: 'from-[#261D17] via-[#15110E] to-[#08090B]', accent: 'text-[#E3A87C]', sub: 'border-[#E3A87C]/20' },
  'typographic:mollywood-lagoon': { bg: 'from-[#0F2321] via-[#0B1514] to-[#08090B]', accent: 'text-[#72C4B8]', sub: 'border-[#72C4B8]/20' },
  'typographic:mollywood-noir': { bg: 'from-[#17191E] via-[#0E1013] to-[#08090B]', accent: 'text-[#B5C0D0]', sub: 'border-white/15' },
  'typographic:sandalwood-cobalt': { bg: 'from-[#131C2E] via-[#0C111C] to-[#08090B]', accent: 'text-[#7AA2F7]', sub: 'border-[#7AA2F7]/20' },
  'typographic:sandalwood-ember': { bg: 'from-[#2B160E] via-[#170D0A] to-[#08090B]', accent: 'text-[#ED8B5A]', sub: 'border-[#ED8B5A]/20' },
  'typographic:pollywood-saffron': { bg: 'from-[#29200E] via-[#16120B] to-[#08090B]', accent: 'text-[#EBB554]', sub: 'border-[#EBB554]/20' },
  'typographic:bhojiwood-terracotta': { bg: 'from-[#281814] via-[#150E0C] to-[#08090B]', accent: 'text-[#DF8A6B]', sub: 'border-[#DF8A6B]/20' },
  'typographic:auteur-indigo': { bg: 'from-[#17182B] via-[#0E0F1A] to-[#08090B]', accent: 'text-[#9BA8E8]', sub: 'border-[#9BA8E8]/20' },
  'typographic:doc-granite': { bg: 'from-[#1C1F22] via-[#111315] to-[#08090B]', accent: 'text-[#C8D1DA]', sub: 'border-white/15' },
  'typographic:iran-stone': { bg: 'from-[#211E1A] via-[#131210] to-[#08090B]', accent: 'text-[#D4C3A8]', sub: 'border-white/15' },
};

export const PosterArtwork: React.FC<PosterArtworkProps> = ({
  posterKey,
  title,
  director,
  releaseYear,
  industry,
  language,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const isImageAsset = posterKey.startsWith('/src/assets/images/') && !imgFailed;

  if (isImageAsset) {
    return (
      <div className={`relative overflow-hidden bg-[#111318] ${className}`}>
        <img
          src={posterKey}
          alt={`${title} (${releaseYear}) — ${industry} still`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08090B]/85 via-black/20 to-transparent" />
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 text-[11px] text-[#E6E2D8]/85">
          <span className="truncate font-medium">{industry}</span>
          <span className="font-mono-tabular shrink-0">{releaseYear}</span>
        </div>
      </div>
    );
  }

  const palette = PALETTES[posterKey] ?? {
    bg: 'from-[#181B22] via-[#101217] to-[#08090B]',
    accent: 'text-[#E5A93B]',
    sub: 'border-white/15',
  };

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden bg-gradient-to-br ${palette.bg} p-4 ${className}`}
    >
      {/* Subtle geometric cinema framing lines */}
      <div className={`pointer-events-none absolute inset-2.5 border ${palette.sub}`} />
      <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] tracking-wide text-[#A6A29A]">
        <span className="truncate">{industry}</span>
        <span className="font-mono-tabular shrink-0">{releaseYear}</span>
      </div>

      <div className="relative z-10 my-auto py-3">
        <Film className={`mb-2 h-4 w-4 opacity-70 ${palette.accent}`} aria-hidden="true" />
        <p className={`font-display text-lg font-semibold leading-snug tracking-tight ${palette.accent}`}>
          {title}
        </p>
      </div>

      <div className="relative z-10 flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px] text-[#9E9A92]">
        <span className="truncate">Dir. {director}</span>
        <span className="shrink-0">{language}</span>
      </div>
    </div>
  );
};
