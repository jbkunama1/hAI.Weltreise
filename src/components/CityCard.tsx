import React, { useState } from 'react';
import { BookOpen, MapPin, Plane, RotateCcw } from 'lucide-react';
import { GAME_ASSETS, REGION_META } from '../data/assets';
import { City } from '../../shared/engine';

interface CityCardProps {
  city: City;
  factOverride?: string;
  landmarkOverride?: string;
  distance?: number;
  isHome?: boolean;
  isVisited?: boolean;
  isSwapSelectable?: boolean;
  compact?: boolean;
  onFocusMap?: (cityId: string) => void;
  onSelectSwap?: (cityId: string) => void;
}

export const CityCard: React.FC<CityCardProps> = ({
  city,
  factOverride,
  landmarkOverride,
  distance,
  isHome = false,
  isVisited = false,
  isSwapSelectable = false,
  compact = false,
  onFocusMap,
  onSelectSwap,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const region = REGION_META[city.region];
  const imgSrc = GAME_ASSETS.regions[city.region];
  const displayFact = factOverride?.trim() ? factOverride : city.fact;
  const displayLandmark = landmarkOverride?.trim() ? landmarkOverride : city.landmark;

  const handlePrimaryClick = () => {
    if (isSwapSelectable && onSelectSwap) {
      onSelectSwap(city.id);
    } else if (onFocusMap) {
      onFocusMap(city.id);
    }
  };

  if (compact) {
    return (
      <div
        onClick={handlePrimaryClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlePrimaryClick();
          }
        }}
        className={`group relative flex flex-col overflow-hidden rounded-lg border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a82e] ${
          isSwapSelectable
            ? 'border-[#e0a82e] bg-[#2a2515] hover:bg-[#352f19] ring-1 ring-[#e0a82e]/60'
            : isVisited
            ? 'border-[#2e7d5b]/40 bg-[#122620]/70 opacity-70'
            : isHome
            ? 'border-[#e0a82e]/70 bg-[#1c2934] hover:border-[#e0a82e]'
            : 'border-[#2c3f50] bg-[#16232f] hover:border-[#536c82] hover:bg-[#1c2d3b]'
        }`}
      >
        {/* Top thin region color stripe */}
        <div className="h-1 w-full shrink-0" style={{ backgroundColor: region.hex }} />

        <div className="flex items-start justify-between gap-2 px-3 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className="font-semibold text-[13px] leading-tight text-[#f6f1e6] truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {city.name}
              </span>
              {city.isAirport && (
                <Plane className="h-3 w-3 shrink-0 text-[#e0a82e]" aria-label="Flughafen" />
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#9eb1c0] tabular-nums">
              <span className="truncate">{city.country}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#d8ccb2]">{city.grid}</span>
            </div>
          </div>

          <div className="shrink-0 text-right">
            {isSwapSelectable ? (
              <span className="text-[11px] font-semibold text-[#e0a82e] whitespace-nowrap">
                Tauschen
              </span>
            ) : isHome ? (
              <span className="text-[11px] font-semibold text-[#e0a82e] whitespace-nowrap">
                Start/Ziel
              </span>
            ) : isVisited ? (
              <span className="text-[11px] font-medium text-[#6fcf97] whitespace-nowrap">
                Besucht
              </span>
            ) : distance !== undefined ? (
              <span className="font-mono text-[11px] text-[#c7d5e0] tabular-nums whitespace-nowrap">
                {distance} {distance === 1 ? 'Zug' : 'Züge'}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative flex flex-col overflow-hidden rounded-xl border border-[#cfc2a6]/35 bg-[#faf7f0] text-[#1b242c] shadow-xl"
      style={{ minHeight: '292px' }}
    >
      {/* Top color bar */}
      <div
        className="flex items-center justify-between px-4 py-2 text-[11px] font-semibold text-white"
        style={{ backgroundColor: region.hex }}
      >
        <span className="whitespace-nowrap">
          {region.label} · {region.subtitle}
        </span>
        <span className="font-mono tabular-nums whitespace-nowrap">Planquadrat {city.grid}</span>
      </div>

      {!flipped ? (
        <>
          <div
            className="relative h-40 w-full overflow-hidden"
            style={{ background: region.fallbackGradient }}
          >
            {!imgFailed && (
              <img
                src={imgSrc}
                alt={`${city.name}, ${city.country}`}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#121c24]/80 via-[#121c24]/20 to-transparent" />
            <div className="absolute bottom-3 left-4 right-4 text-white">
              <div className="text-[11px] text-[#f0e5cc] flex items-center gap-1.5">
                <MapPin className="h-3 w-3 shrink-0" />
                <span>
                  {city.country} · {city.continent}
                </span>
              </div>
              <h3
                className="mt-0.5 text-2xl font-semibold leading-tight tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {city.name}
              </h3>
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between p-4">
            <div>
              <div className="text-xs text-[#596875] flex items-center justify-between gap-2">
                <span>Wahrzeichen: {displayLandmark}</span>
                {city.isAirport && (
                  <span className="inline-flex items-center gap-1 font-medium text-[#9f6f0c] whitespace-nowrap">
                    <Plane className="h-3.5 w-3.5" />
                    Flughafen
                  </span>
                )}
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#2c3844]">{displayFact}</p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[#e5dfd2] pt-3">
              <span className="font-mono text-xs text-[#697886] tabular-nums">
                {city.lat >= 0 ? `${city.lat.toFixed(1)}° N` : `${Math.abs(city.lat).toFixed(1)}° S`}
                {' · '}
                {city.lon >= 0 ? `${city.lon.toFixed(1)}° O` : `${Math.abs(city.lon).toFixed(1)}° W`}
              </span>
              <button
                type="button"
                onClick={() => setFlipped(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1b242c] hover:text-[#9f6f0c] transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Reisenotiz
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col justify-between bg-[#f4efe4] p-5">
          <div>
            <div className="text-xs font-medium text-[#6e6452]">
              Reiseführer · {city.continent}
            </div>
            <h3
              className="mt-1 text-2xl font-semibold text-[#1b242c]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {city.name}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#2e3842]">{displayFact}</p>
            <div className="mt-4 space-y-1.5 border-t border-[#ddd4c0] pt-3 text-xs text-[#4b5763]">
              <div className="flex justify-between gap-4">
                <span>Land</span>
                <span className="font-semibold text-[#1b242c]">{city.country}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span>Region</span>
                <span className="font-semibold text-[#1b242c]">
                  {region.label} ({region.subtitle})
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span>Planquadrat</span>
                <span className="font-mono font-semibold text-[#1b242c] tabular-nums">
                  {city.grid}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span>Verkehrsanbindung</span>
                <span className="font-semibold text-[#1b242c]">
                  {city.isAirport ? 'Land-, See- & Flugknoten' : 'Land- & Seerouten'}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setFlipped(false)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1b242c] hover:text-[#9f6f0c] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Postkarte
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
