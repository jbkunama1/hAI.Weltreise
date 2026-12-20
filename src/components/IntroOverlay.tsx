import React, { useEffect, useMemo, useRef, useState } from 'react';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import * as topojson from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import { ArrowRight, Compass, X } from 'lucide-react';
import { CITY_BY_ID, GAME_NAME } from '../../shared/engine';
import { GAME_ASSETS } from '../data/assets';
import { I18N } from '../i18n';

export const INTRO_STORAGE_KEY = 'globetrotter_intro_seen_v1';
export const INTRO_DURATION_MS = 10_000;

export const INTRO_ROUTE_CITY_IDS = [
  'london',
  'kairo',
  'nairobi',
  'delhi',
  'tokio',
  'sydney',
  'rio',
  'newyork',
] as const;

export function hasSeenIntro(): boolean {
  try {
    return window.localStorage.getItem(INTRO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen(): void {
  try {
    window.localStorage.setItem(INTRO_STORAGE_KEY, '1');
  } catch {
    // Ignore storage restriction
  }
}

interface IntroOverlayProps {
  onFinish: () => void;
}

const SVG_W = 1120;
const SVG_H = 540;

export const IntroOverlay: React.FC<IntroOverlayProps> = ({ onFinish }) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const skipBtnRef = useRef<HTMLButtonElement | null>(null);
  const finishedRef = useRef(false);

  const finishOnce = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    markIntroSeen();
    onFinish();
  };

  useEffect(() => {
    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    if (mq?.matches) {
      setReducedMotion(true);
    }

    skipBtnRef.current?.focus();

    const start = Date.now();
    const tick = window.setInterval(() => {
      const next = Date.now() - start;
      setElapsedMs(next);
      if (next >= INTRO_DURATION_MS) {
        window.clearInterval(tick);
        finishOnce();
      }
    }, 100);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishOnce();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearInterval(tick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const { landPaths, routeSegments, points } = useMemo(() => {
    const topo = worldAtlas as unknown as Topology<{ countries: GeometryCollection }>;
    const countries = topojson.feature(topo, topo.objects.countries);

    const proj = geoNaturalEarth1()
      .scale(205)
      .translate([SVG_W / 2, SVG_H / 2 + 12]);
    const pathGen = geoPath(proj);

    const paths = countries.features.map((f, idx) => ({
      id: String((f as { id?: string | number }).id ?? idx),
      d: pathGen(f) ?? '',
    }));

    const pts = INTRO_ROUTE_CITY_IDS.flatMap((cid) => {
      const city = CITY_BY_ID[cid];
      if (!city) return [];
      const xy = proj([city.lon, city.lat]) ?? [SVG_W / 2, SVG_H / 2];
      return [
        {
          id: cid,
          name: city.name,
          x: xy[0],
          y: xy[1],
        },
      ];
    });

    const segments: string[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 - Math.min(60, Math.hypot(b.x - a.x, b.y - a.y) * 0.2);
      segments.push(`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`);
    }

    return {
      landPaths: paths,
      routeSegments: segments,
      points: pts,
    };
  }, []);

  const progressPct = reducedMotion
    ? 100
    : Math.min(100, Math.round((elapsedMs / INTRO_DURATION_MS) * 100));
  const remainingSec = Math.max(0, Math.ceil((INTRO_DURATION_MS - elapsedMs) / 1000));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={I18N.intro.ariaLabel}
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#0a1621] text-[#f4f0e8]"
    >
      {/* Hero-Bild-Hintergrund mit kontrolliertem Scrim */}
      <div className="absolute inset-0 z-0">
        {!heroImgFailed && (
          <img
            src={GAME_ASSETS.heroCompass}
            alt={`${GAME_NAME} Hintergrundbild mit Weltkarte und Kompass`}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="h-full w-full object-cover object-center opacity-35"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#091520]/90 via-[#0d1f30]/82 to-[#091520]/96" />
      </div>

      {/* SVG-Weltkarte mit animierter Flugroute & aufleuchtenden Städten */}
      <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center p-4 sm:p-10">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="h-full max-h-[82vh] w-full max-w-[1160px] opacity-85"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="introCityHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffd87a" stopOpacity="0.95" />
              <stop offset="60%" stopColor="#e0a82e" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#e0a82e" stopOpacity="0" />
            </radialGradient>
          </defs>

          <g>
            {landPaths.map((p) => (
              <path
                key={p.id}
                d={p.d}
                fill="rgba(239, 232, 216, 0.14)"
                stroke="rgba(207, 194, 166, 0.35)"
                strokeWidth="0.7"
              />
            ))}
          </g>

          {/* Flugroute über die Kontinente */}
          <path
            d={routeSegments.join(' ')}
            fill="none"
            stroke="#f5c249"
            strokeWidth="2.8"
            strokeLinecap="round"
            className={reducedMotion ? '' : 'animate-intro-route'}
          />

          {/* Aufleuchtende Städte entlang der Route */}
          {points.map((pt, idx) => (
            <g
              key={pt.id}
              transform={`translate(${pt.x}, ${pt.y})`}
              className={reducedMotion ? '' : 'animate-intro-city'}
              style={reducedMotion ? undefined : { animationDelay: `${idx * 0.9}s` }}
            >
              <circle cx="0" cy="0" r="16" fill="url(#introCityHalo)" />
              <circle cx="0" cy="0" r="4.5" fill="#ffd87a" stroke="#0c1721" strokeWidth="1.5" />
              <text
                x="0"
                y="-11"
                textAnchor="middle"
                fill="#faf6ed"
                fontSize="11"
                fontWeight="600"
                fontFamily="var(--font-sans)"
                stroke="#091520"
                strokeWidth="3"
                paintOrder="stroke fill"
              >
                {pt.name}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Kopfzeile mit Überspringen */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1160px] items-center justify-between px-6 pt-6">
        <span className="font-mono text-xs text-[#dce6ef] tabular-nums">
          {reducedMotion ? 'Intro' : `${remainingSec}s`}
        </span>
        <button
          ref={skipBtnRef}
          type="button"
          onClick={finishOnce}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#496782] bg-[#0e1c28]/90 px-4 py-2 text-sm font-semibold text-[#faf6ed] hover:border-[#e0a82e] hover:bg-[#172c3d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
          {I18N.intro.skip}
        </button>
      </div>

      {/* Zentrales Logo & Claim */}
      <div className="relative z-10 mx-auto flex max-w-2xl flex-col items-center px-6 text-center">
        <div
          className={`flex flex-col items-center rounded-2xl border border-[#e0a82e]/45 bg-[#0c1a27]/85 px-8 py-8 shadow-2xl backdrop-blur-md ${
            reducedMotion ? '' : 'animate-intro-logo'
          }`}
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e0a82e] text-[#111820] shadow-lg">
            <Compass className="h-8 w-8" />
          </div>
          <p className="mt-4 text-xs font-semibold text-[#ffd87a]">{I18N.intro.kicker}</p>
          <h1
            className="mt-2 text-4xl font-semibold tracking-tight text-[#faf6ed] sm:text-6xl"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {I18N.intro.title}
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-[#dce6ef] sm:text-base">
            {I18N.intro.subtitle}
          </p>
          <button
            type="button"
            onClick={finishOnce}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#e0a82e] px-6 py-3 text-sm font-bold text-[#111820] hover:bg-[#eab847] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
          >
            {I18N.intro.enter}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Fußbereich mit Routen-Caption & 10s-Fortschritt */}
      <div className="relative z-10 mx-auto w-full max-w-[1160px] px-6 pb-6">
        <div className="text-center text-xs text-[#dce6ef]">{I18N.intro.routeCaption}</div>
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1a2c3d]">
          <div
            className="h-full bg-[#e0a82e] transition-all duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
};
