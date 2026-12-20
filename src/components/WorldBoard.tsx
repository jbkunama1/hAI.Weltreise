import React, { useCallback, useMemo, useRef, useState } from 'react';
import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import * as topojson from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import { Minus, Plus, RotateCcw, Crosshair } from 'lucide-react';
import { REGION_META } from '../data/assets';
import {
  AIR_ROUTES,
  CITIES,
  CITY_BY_ID,
  City,
  GRID_COLS,
  GRID_ROWS,
  MoveOption,
  ROUTES,
} from '../../shared/engine';

export interface BoardPlayerView {
  id: string;
  name: string;
  colorHex: string;
  colorGlyph: string;
  currentCityId: string;
  homeCityId: string;
  allTargetsCompleted: boolean;
  targetCityIds?: string[];
}

const MAP_W = 1200;
const MAP_H = 620;
const PAD_LEFT = 30;
const PAD_TOP = 26;
const PAD_RIGHT = 24;
const PAD_BOTTOM = 24;
const INNER_W = MAP_W - PAD_LEFT - PAD_RIGHT;
const INNER_H = MAP_H - PAD_TOP - PAD_BOTTOM;

const COL_STEP = INNER_W / GRID_COLS.length;
const ROW_STEP = INNER_H / GRID_ROWS.length;

interface PrecomputedRoute {
  key: string;
  from: string;
  to: string;
  isSea?: boolean;
  paths: string[];
}

function buildEdgePath(
  cityCoords: Record<string, [number, number]>,
  fromId: string,
  toId: string,
  curved = false,
  isDateline = false
): string[] {
  const [x1, y1] = cityCoords[fromId];
  const [x2, y2] = cityCoords[toId];

  if (isDateline || Math.abs(x2 - x1) > INNER_W * 0.6) {
    const leftPt = x1 < x2 ? [x1, y1] : [x2, y2];
    const rightPt = x1 < x2 ? [x2, y2] : [x1, y1];
    const midY = (leftPt[1] + rightPt[1]) / 2;
    return [
      `M ${leftPt[0]} ${leftPt[1]} Q ${(leftPt[0] + PAD_LEFT) / 2} ${midY - 12} ${PAD_LEFT} ${midY}`,
      `M ${rightPt[0]} ${rightPt[1]} Q ${(rightPt[0] + PAD_LEFT + INNER_W) / 2} ${midY - 12} ${PAD_LEFT + INNER_W} ${midY}`,
    ];
  }

  if (!curved) {
    return [`M ${x1} ${y1} L ${x2} ${y2}`];
  }

  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const lift = Math.min(54, dist * 0.19);
  const cx = mx - (dy / (dist || 1)) * lift * 0.25;
  const cy = my - lift;
  return [`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`];
}

// Statische Hintergrund-Ebene: Kontinente, Gradnetz, Planquadrate, Kompass und Land/See-Routen.
// Wird per React.memo komplett vor Re-Renders bei Figurenbewegung oder Hover geschützt.
const StaticAtlasLayer = React.memo<{
  landPaths: Array<{ id: string; d: string }>;
  graticulePath: string;
  landSeaRoutes: PrecomputedRoute[];
  zoomSqrt: number;
}>(({ landPaths, graticulePath, landSeaRoutes, zoomSqrt }) => (
  <>
    {/* Subtle ocean graticule */}
    <path
      d={graticulePath}
      fill="none"
      stroke="rgba(190, 214, 232, 0.1)"
      strokeWidth="0.6"
    />

    {/* Atlas reference planquadrat hairline grid */}
    <g stroke="rgba(224, 168, 46, 0.08)" strokeWidth="0.7" strokeDasharray="3 5">
      {GRID_COLS.slice(1).map((_, idx) => (
        <line
          key={`gc_${idx}`}
          x1={PAD_LEFT + COL_STEP * (idx + 1)}
          y1={PAD_TOP}
          x2={PAD_LEFT + COL_STEP * (idx + 1)}
          y2={PAD_TOP + INNER_H}
        />
      ))}
      {GRID_ROWS.slice(1).map((_, idx) => (
        <line
          key={`gr_${idx}`}
          x1={PAD_LEFT}
          y1={PAD_TOP + ROW_STEP * (idx + 1)}
          x2={PAD_LEFT + INNER_W}
          y2={PAD_TOP + ROW_STEP * (idx + 1)}
        />
      ))}
    </g>

    {/* Real-world Natural Earth Continents & Country Borders */}
    <g filter="url(#landShadow)">
      {landPaths.map((country) => (
        <path
          key={country.id}
          d={country.d}
          fill="#ede5d4"
          stroke="#c5b79c"
          strokeWidth={0.55 / zoomSqrt}
          strokeLinejoin="round"
        />
      ))}
    </g>

    {/* Vintage Compass Rose in South Pacific */}
    <g transform="translate(115, 480)" opacity="0.45">
      <circle cx="0" cy="0" r="24" fill="none" stroke="#cfdce6" strokeWidth="0.9" />
      <circle cx="0" cy="0" r="18" fill="none" stroke="#cfdce6" strokeWidth="0.5" strokeDasharray="2 2" />
      <polygon points="0,-28 4,-4 0,0 -4,-4" fill="#e0a82e" />
      <polygon points="0,28 4,4 0,0 -4,4" fill="#cfdce6" />
      <polygon points="28,0 4,4 0,0 4,-4" fill="#cfdce6" />
      <polygon points="-28,0 -4,4 0,0 -4,-4" fill="#cfdce6" />
      <text x="0" y="-33" textAnchor="middle" fill="#e0a82e" fontSize="9" fontFamily="var(--font-mono)" fontWeight="600">
        N
      </text>
    </g>

    {/* Land & Sea Routes */}
    <g pointerEvents="none">
      {landSeaRoutes.map((route) =>
        route.paths.map((d, i) => (
          <path
            key={`${route.key}_${i}`}
            d={d}
            fill="none"
            stroke={route.isSea ? 'rgba(246, 239, 224, 0.42)' : 'rgba(138, 49, 43, 0.62)'}
            strokeWidth={(route.isSea ? 1.15 : 1.35) / zoomSqrt}
            strokeDasharray={route.isSea ? '3 3' : undefined}
            strokeLinecap="round"
          />
        ))
      )}
    </g>
  </>
));

const AirRoutesLayer = React.memo<{
  airRoutes: PrecomputedRoute[];
  isFlightMode: boolean;
  currentCityId: string;
  zoomSqrt: number;
}>(({ airRoutes, isFlightMode, currentCityId, zoomSqrt }) => (
  <g pointerEvents="none">
    {airRoutes.map((route) => {
      const isActiveFromHere =
        isFlightMode && (route.from === currentCityId || route.to === currentCityId);
      return route.paths.map((d, i) => (
        <path
          key={`${route.key}_${i}`}
          d={d}
          fill="none"
          stroke={isActiveFromHere ? '#f5c249' : '#e0a82e'}
          strokeWidth={(isActiveFromHere ? 2.4 : 0.95) / zoomSqrt}
          strokeOpacity={isActiveFromHere ? 0.95 : isFlightMode ? 0.14 : 0.36}
          strokeDasharray={isActiveFromHere ? '6 4' : '4 4'}
        />
      ));
    })}
  </g>
));

interface CityNodeProps {
  city: City;
  cx: number;
  cy: number;
  zoom: number;
  beamerMode: boolean;
  isReachable: boolean;
  isFlightMode: boolean;
  isMyTarget: boolean;
  isMyHomeGoal: boolean;
  isFocused: boolean;
  isHovered: boolean;
  hasSelectableOpponent: boolean;
  onMouseEnter: (cityId: string) => void;
  onMouseLeave: (cityId: string) => void;
  onClick: (cityId: string, e: React.MouseEvent<SVGGElement>) => void;
}

const CityNode = React.memo<CityNodeProps>(
  ({
    city,
    cx,
    cy,
    zoom,
    beamerMode,
    isReachable,
    isFlightMode,
    isMyTarget,
    isMyHomeGoal,
    isFocused,
    isHovered,
    hasSelectableOpponent,
    onMouseEnter,
    onMouseLeave,
    onClick,
  }) => {
    const region = REGION_META[city.region];
    const radius = city.isAirport ? 5.6 : 4.4;
    const [dx, dy] = city.labelOffset ?? [0, -9];
    const zoomSqrt = Math.sqrt(zoom);

    return (
      <g
        transform={`translate(${cx}, ${cy})`}
        className="cursor-pointer"
        onMouseEnter={() => onMouseEnter(city.id)}
        onMouseLeave={() => onMouseLeave(city.id)}
        onClick={(e) => onClick(city.id, e)}
      >
        {/* Generous invisible hit area for effortless touch/mouse targeting */}
        <circle cx="0" cy="0" r={12 / zoomSqrt} fill="transparent" />

        {/* Target / Home pulse ring */}
        {(isMyTarget || isMyHomeGoal || isFocused) && (
          <circle
            cx="0"
            cy="0"
            r={isMyHomeGoal ? 12 : 10.5}
            fill="none"
            stroke={isMyHomeGoal ? '#ffd166' : region.hex}
            strokeWidth={2 / zoomSqrt}
            className="animate-target-ring"
          />
        )}

        {/* Reachable move halo */}
        {isReachable && (
          <circle
            cx="0"
            cy="0"
            r={isFlightMode ? 10.5 : 9.2}
            fill={isFlightMode ? 'rgba(224, 168, 46, 0.34)' : 'rgba(255, 209, 102, 0.34)'}
            stroke={isFlightMode ? '#f5c249' : '#ffd166'}
            strokeWidth={1.8 / zoomSqrt}
          />
        )}

        {/* Action target opponent halo */}
        {hasSelectableOpponent && (
          <circle
            cx="0"
            cy="0"
            r="12"
            fill="rgba(168, 85, 247, 0.28)"
            stroke="#d8b4fe"
            strokeWidth={2 / zoomSqrt}
            className="animate-target-ring"
          />
        )}

        {/* City Base Dot */}
        <circle
          cx="0"
          cy="0"
          r={(isHovered || isReachable ? radius + 1.1 : radius) / Math.pow(zoom, 0.25)}
          fill={region.hex}
          stroke={isMyTarget || isMyHomeGoal ? '#ffd166' : '#fffdf7'}
          strokeWidth={(isMyTarget || isMyHomeGoal ? 2.1 : 1.4) / Math.pow(zoom, 0.35)}
        />

        {/* Airport inner white dot */}
        {city.isAirport && (
          <circle cx="0" cy="0" r={1.7 / Math.pow(zoom, 0.25)} fill="#fffdf7" />
        )}

        {/* City Name Label */}
        <text
          x={dx / Math.pow(zoom, 0.15)}
          y={dy / Math.pow(zoom, 0.15)}
          textAnchor={city.labelAnchor ?? 'middle'}
          fontSize={
            (beamerMode
              ? isReachable || isHovered
                ? 12.2
                : 10.2
              : isMyTarget || isMyHomeGoal || isReachable || isHovered
              ? 9.8
              : 8.1) / Math.pow(zoom, 0.32)
          }
          fontWeight={beamerMode || isMyTarget || isMyHomeGoal || isReachable || isHovered ? 700 : 600}
          fontFamily="var(--font-sans)"
          fill={isMyTarget || isMyHomeGoal || isReachable ? '#fff7e2' : '#f2ede2'}
          stroke="#0d1e2d"
          strokeWidth={(beamerMode ? 3.2 : 2.8) / Math.pow(zoom, 0.32)}
          paintOrder="stroke fill"
          pointerEvents="none"
        >
          {city.name}
        </text>
      </g>
    );
  }
);

const AtlasFrameGridLabels = React.memo(() => (
  <g fontFamily="var(--font-mono)" fontSize="10.5" fill="#9fb2c2" fontWeight="500">
    {GRID_COLS.map((col, idx) => (
      <React.Fragment key={col}>
        <text x={PAD_LEFT + COL_STEP * idx + COL_STEP / 2} y="16" textAnchor="middle">
          {col}
        </text>
        <text x={PAD_LEFT + COL_STEP * idx + COL_STEP / 2} y={MAP_H - 9} textAnchor="middle">
          {col}
        </text>
      </React.Fragment>
    ))}
    {GRID_ROWS.map((row, idx) => (
      <React.Fragment key={row}>
        <text x="15" y={PAD_TOP + ROW_STEP * idx + ROW_STEP / 2 + 4} textAnchor="middle">
          {row}
        </text>
        <text
          x={MAP_W - 12}
          y={PAD_TOP + ROW_STEP * idx + ROW_STEP / 2 + 4}
          textAnchor="middle"
        >
          {row}
        </text>
      </React.Fragment>
    ))}
  </g>
));

interface WorldBoardProps {
  players: BoardPlayerView[];
  currentPlayer: BoardPlayerView;
  targetCityIds?: string[];
  reachableMoves: MoveOption[];
  isFlightMode: boolean;
  isActionBlitzbesuchMode: boolean;
  isActionEinladungMode: boolean;
  showTargetHints: boolean;
  focusedCityId: string | null;
  beamerMode?: boolean;
  compactMobile?: boolean;
  onSelectDestination: (move: MoveOption) => void;
  onSelectPlayerTarget: (playerId: string) => void;
  onCityInspect: (city: City) => void;
  onSelfCityTap?: () => void;
}

export const WorldBoard: React.FC<WorldBoardProps> = React.memo(({
  players,
  currentPlayer,
  targetCityIds,
  reachableMoves,
  isFlightMode,
  isActionBlitzbesuchMode,
  isActionEinladungMode,
  showTargetHints,
  focusedCityId,
  beamerMode = false,
  compactMobile = false,
  onSelectDestination,
  onSelectPlayerTarget,
  onCityInspect,
  onSelfCityTap,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredCityId, setHoveredCityId] = useState<string | null>(null);
  const [showAirRoutes, setShowAirRoutes] = useState(true);

  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Build Natural Earth projection, TopoJSON countries, and all static routes once
  const { landPaths, graticulePath, cityCoords, landSeaRoutes, airRoutes } = useMemo(() => {
    const topo = worldAtlas as unknown as Topology<{ countries: GeometryCollection }>;
    const countries = topojson.feature(topo, topo.objects.countries);

    const proj = geoNaturalEarth1()
      .scale(216)
      .translate([PAD_LEFT + INNER_W / 2, PAD_TOP + INNER_H / 2 + 12]);

    const pathGen = geoPath(proj);
    const paths = countries.features.map((f, idx) => ({
      id: String((f as { id?: string | number }).id ?? idx),
      d: pathGen(f) ?? '',
    }));

    const coords: Record<string, [number, number]> = {};
    for (const c of CITIES) {
      const p = proj([c.lon, c.lat]);
      coords[c.id] = p ? [p[0], p[1]] : [0, 0];
    }

    const staticLandSea: PrecomputedRoute[] = ROUTES.map((route) => ({
      key: `rt_${route.from}_${route.to}`,
      from: route.from,
      to: route.to,
      isSea: route.isSea,
      paths: buildEdgePath(coords, route.from, route.to, false, route.isDateline),
    }));

    const staticAir: PrecomputedRoute[] = AIR_ROUTES.map((route) => ({
      key: `air_${route.from}_${route.to}`,
      from: route.from,
      to: route.to,
      paths: buildEdgePath(coords, route.from, route.to, true, route.isDateline),
    }));

    return {
      landPaths: paths,
      graticulePath: pathGen(geoGraticule10()) ?? '',
      cityCoords: coords,
      landSeaRoutes: staticLandSea,
      airRoutes: staticAir,
    };
  }, []);

  const reachableByCity = useMemo(() => {
    const m = new Map<string, MoveOption>();
    for (const opt of reachableMoves) m.set(opt.cityId, opt);
    return m;
  }, [reachableMoves]);

  const effectiveTargets = targetCityIds ?? currentPlayer.targetCityIds ?? [];
  const targetSet = useMemo(() => new Set(effectiveTargets), [effectiveTargets]);

  const playersByCity = useMemo(() => {
    const map: Record<string, BoardPlayerView[]> = {};
    for (const p of players) {
      if (!map[p.currentCityId]) map[p.currentCityId] = [];
      map[p.currentCityId].push(p);
    }
    return map;
  }, [players]);

  const selectableOpponentIds = useMemo(() => {
    if (!isActionBlitzbesuchMode && !isActionEinladungMode) return new Set<string>();
    return new Set(players.filter((p) => p.id !== currentPlayer.id).map((p) => p.id));
  }, [isActionBlitzbesuchMode, isActionEinladungMode, players, currentPlayer.id]);

  const hoveredMove = hoveredCityId ? reachableByCity.get(hoveredCityId) : undefined;
  const hoveredCity = hoveredCityId ? CITY_BY_ID[hoveredCityId] : null;

  const clampPan = (nx: number, ny: number, z: number) => {
    const maxX = ((z - 1) * MAP_W) / 2;
    const maxY = ((z - 1) * MAP_H) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((prev) => {
      const next = Math.max(1, Math.min(3.2, Number((prev + delta).toFixed(2))));
      setPan((p) => clampPan(p.x, p.y, next));
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || zoom <= 1) return;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragStartRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = MAP_W / rect.width;
    const scaleY = MAP_H / rect.height;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 4) {
      dragStartRef.current.moved = true;
      setIsDragging(true);
    }
    const nextPan = clampPan(
      dragStartRef.current.panX + dx * scaleX,
      dragStartRef.current.panY + dy * scaleY,
      zoom
    );
    setPan(nextPan);
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
    setIsDragging(false);
  };

  const zoomIn = () => {
    setZoom((prev) => {
      const next = Math.min(3.2, Number((prev + 0.4).toFixed(2)));
      setPan((p) => clampPan(p.x, p.y, next));
      return next;
    });
  };

  const zoomOut = () => {
    setZoom((prev) => {
      const next = Math.max(1, Number((prev - 0.4).toFixed(2)));
      setPan((p) => clampPan(p.x, p.y, next));
      return next;
    });
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  React.useEffect(() => {
    if (!focusedCityId || !cityCoords[focusedCityId]) return;
    const [cx, cy] = cityCoords[focusedCityId];
    const targetZoom = 1.9;
    const desiredPanX = (MAP_W / 2 - cx) * targetZoom;
    const desiredPanY = (MAP_H / 2 - cy) * targetZoom;
    setZoom(targetZoom);
    setPan(clampPan(desiredPanX, desiredPanY, targetZoom));
  }, [focusedCityId, cityCoords]);

  const handleCityMouseEnter = useCallback((cityId: string) => {
    setHoveredCityId(cityId);
  }, []);

  const handleCityMouseLeave = useCallback((cityId: string) => {
    setHoveredCityId((prev) => (prev === cityId ? null : prev));
  }, []);

  const handleCityClick = useCallback(
    (cityId: string, e: React.MouseEvent<SVGGElement>) => {
      e.stopPropagation();
      if (dragStartRef.current?.moved) return;
      const occupants = playersByCity[cityId] ?? [];
      const selectableOpponent = occupants.find((p) => selectableOpponentIds.has(p.id));
      const moveOpt = reachableByCity.get(cityId);

      if (selectableOpponent) {
        onSelectPlayerTarget(selectableOpponent.id);
      } else if (moveOpt) {
        onSelectDestination(moveOpt);
      } else if (
        !isFlightMode &&
        reachableMoves.length > 0 &&
        cityId === currentPlayer.currentCityId &&
        onSelfCityTap
      ) {
        onSelfCityTap();
      } else {
        const city = CITY_BY_ID[cityId];
        if (city) onCityInspect(city);
      }
    },
    [
      currentPlayer.currentCityId,
      isFlightMode,
      onCityInspect,
      onSelectDestination,
      onSelectPlayerTarget,
      onSelfCityTap,
      playersByCity,
      reachableByCity,
      reachableMoves.length,
      selectableOpponentIds,
    ]
  );

  // Quantize zoomSqrt smoothly for stroke widths in memoized layers
  const zoomSqrt = Math.sqrt(zoom);
  const mapTransform = `translate(${MAP_W / 2 + pan.x}, ${MAP_H / 2 + pan.y}) scale(${zoom}) translate(${-MAP_W / 2}, ${-MAP_H / 2})`;

  const activeTooltipPos = useMemo(() => {
    if (!hoveredCity) return null;
    const [sx, sy] = cityCoords[hoveredCity.id];
    const tx = (sx - MAP_W / 2) * zoom + MAP_W / 2 + pan.x;
    const ty = (sy - MAP_H / 2) * zoom + MAP_H / 2 + pan.y;
    const leftPct = Math.max(12, Math.min(88, (tx / MAP_W) * 100));
    const topPct = Math.max(14, Math.min(85, ((ty - 24) / MAP_H) * 100));
    return { leftPct, topPct };
  }, [hoveredCity, cityCoords, zoom, pan]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-[#2a3f52] bg-[#0c1d2c] shadow-2xl select-none">
      {/* Main Interactive SVG World Atlas */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${MAP_W} ${MAP_H}`}
        className={`h-full w-full block ${zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        <defs>
          <radialGradient id="oceanGlow" cx="50%" cy="48%" r="65%">
            <stop offset="0%" stopColor="#1b4360" />
            <stop offset="68%" stopColor="#102b40" />
            <stop offset="100%" stopColor="#0a1c2b" />
          </radialGradient>
          <filter id="landShadow" x="-5%" y="-5%" width="110%" height="110%">
            <feDropShadow dx="0" dy="1.4" stdDeviation="1.4" floodColor="#06121d" floodOpacity="0.45" />
          </filter>
          <filter id="pawnShadow" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="2" stdDeviation="1.8" floodColor="#040b12" floodOpacity="0.7" />
          </filter>
          <clipPath id="atlasFrameClip">
            <rect x={PAD_LEFT} y={PAD_TOP} width={INNER_W} height={INNER_H} rx="6" />
          </clipPath>
        </defs>

        {/* Outer wooden-brass atlas frame background */}
        <rect x="0" y="0" width={MAP_W} height={MAP_H} fill="#0c1823" />

        {/* Atlas Planquadrat Frame Labels (A–H, 1–5) */}
        <AtlasFrameGridLabels />

        {/* Clipped Zoomable Map Area */}
        <g clipPath="url(#atlasFrameClip)">
          <rect x={PAD_LEFT} y={PAD_TOP} width={INNER_W} height={INNER_H} fill="url(#oceanGlow)" />

          <g transform={mapTransform}>
            {/* Memoized Static Map & Land/Sea Routes (never re-renders on pawn moves!) */}
            <StaticAtlasLayer
              landPaths={landPaths}
              graticulePath={graticulePath}
              landSeaRoutes={landSeaRoutes}
              zoomSqrt={zoomSqrt}
            />

            {/* Air Routes Layer */}
            {(showAirRoutes || isFlightMode) && (
              <AirRoutesLayer
                airRoutes={airRoutes}
                isFlightMode={isFlightMode}
                currentCityId={currentPlayer.currentCityId}
                zoomSqrt={zoomSqrt}
              />
            )}

            {/* Hovered Move Path Preview */}
            {hoveredMove && hoveredMove.path.length >= 2 && (
              <g pointerEvents="none">
                {hoveredMove.path.slice(0, -1).map((cid, idx) => {
                  const nextId = hoveredMove.path[idx + 1];
                  const paths = buildEdgePath(cityCoords, cid, nextId, Boolean(hoveredMove.viaFlight));
                  return paths.map((d, pi) => (
                    <path
                      key={`hp_${cid}_${nextId}_${pi}`}
                      d={d}
                      fill="none"
                      stroke="#ffd166"
                      strokeWidth={3.4 / zoomSqrt}
                      strokeLinecap="round"
                      strokeOpacity={0.95}
                    />
                  ));
                })}
              </g>
            )}

            {/* Home Flags for Every Player (Heimatfähnchen) */}
            <g pointerEvents="none">
              {players.map((p, idx) => {
                const [hx, hy] = cityCoords[p.homeCityId];
                const isMine = p.id === currentPlayer.id;
                const flagOffset = -11 - (idx % 2) * 3;
                return (
                  <g key={`flag_${p.id}`} transform={`translate(${hx + flagOffset}, ${hy})`}>
                    <line x1="0" y1="0" x2="0" y2="-15" stroke="#18222d" strokeWidth="1.8" />
                    <polygon
                      points="0,-15 11,-11 0,-7"
                      fill={p.colorHex}
                      stroke={isMine && p.allTargetsCompleted ? '#ffd166' : '#fffdf7'}
                      strokeWidth={isMine && p.allTargetsCompleted ? 1.4 : 0.7}
                    />
                  </g>
                );
              })}
            </g>

            {/* Cities Layer */}
            {CITIES.map((city) => {
              const [cx, cy] = cityCoords[city.id];
              const occupants = playersByCity[city.id] ?? [];
              const hasSelectableOpponent = occupants.some((p) => selectableOpponentIds.has(p.id));
              return (
                <CityNode
                  key={city.id}
                  city={city}
                  cx={cx}
                  cy={cy}
                  zoom={zoom}
                  beamerMode={beamerMode}
                  isReachable={reachableByCity.has(city.id)}
                  isFlightMode={isFlightMode}
                  isMyTarget={showTargetHints && targetSet.has(city.id)}
                  isMyHomeGoal={
                    showTargetHints &&
                    currentPlayer.allTargetsCompleted &&
                    city.id === currentPlayer.homeCityId
                  }
                  isFocused={focusedCityId === city.id}
                  isHovered={hoveredCityId === city.id}
                  hasSelectableOpponent={hasSelectableOpponent}
                  onMouseEnter={handleCityMouseEnter}
                  onMouseLeave={handleCityMouseLeave}
                  onClick={handleCityClick}
                />
              );
            })}

            {/* Player Wooden Pawns Layer (rendered on top of cities) */}
            {Object.entries(playersByCity).map(([cityId, cityPlayers]) => {
              const [bx, by] = cityCoords[cityId];
              return cityPlayers.map((p, idx) => {
                const count = cityPlayers.length;
                const spread = count > 1 ? 11 : 0;
                const ox = count > 1 ? (idx - (count - 1) / 2) * spread : 0;
                const oy = -3 + (count > 1 ? (idx % 2 === 0 ? -2 : 2) : 0);
                const isActive = p.id === currentPlayer.id;
                const isSelectable = selectableOpponentIds.has(p.id);

                return (
                  <g
                    key={`pawn_${p.id}`}
                    transform={`translate(${bx + ox}, ${by + oy})`}
                    filter="url(#pawnShadow)"
                    className={isSelectable ? 'cursor-pointer' : 'pointer-events-none'}
                    onClick={
                      isSelectable
                        ? (e) => {
                            e.stopPropagation();
                            onSelectPlayerTarget(p.id);
                          }
                        : undefined
                    }
                  >
                    {isActive && (
                      <circle
                        cx="0"
                        cy="-6"
                        r={12 / Math.pow(zoom, 0.25)}
                        fill="none"
                        stroke="#ffd166"
                        strokeWidth={1.8 / Math.pow(zoom, 0.25)}
                        strokeDasharray="3 2"
                      />
                    )}
                    {/* Wooden Pawn Silhouette */}
                    <path
                      d="M -6.5 2 L -4 -8 L 4 -8 L 6.5 2 Z"
                      fill={p.colorHex}
                      stroke="#fffdf7"
                      strokeWidth="1.2"
                      strokeLinejoin="round"
                    />
                    <circle
                      cx="0"
                      cy="-11"
                      r="5.2"
                      fill={p.colorHex}
                      stroke={isActive ? '#ffd166' : '#fffdf7'}
                      strokeWidth={isActive ? 1.8 : 1.2}
                    />
                    {/* Distinct shape glyph for color-blind accessibility */}
                    <text
                      x="0"
                      y="-8.2"
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="5.8"
                      fontWeight="700"
                    >
                      {p.colorGlyph}
                    </text>
                  </g>
                );
              });
            })}
          </g>
        </g>

        {/* Crisp inner atlas border */}
        <rect
          x={PAD_LEFT}
          y={PAD_TOP}
          width={INNER_W}
          height={INNER_H}
          rx="6"
          fill="none"
          stroke="rgba(207, 194, 166, 0.35)"
          strokeWidth="1.2"
          pointerEvents="none"
        />
      </svg>

      {/* Hover Tooltip */}
      {hoveredCity && activeTooltipPos && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-lg border border-[#3a5268] bg-[#101e2b]/95 px-3 py-2 text-xs text-[#f2ede2] shadow-xl backdrop-blur-sm max-w-[230px]"
          style={{
            left: `${activeTooltipPos.leftPct}%`,
            top: `${activeTooltipPos.topPct}%`,
          }}
        >
          <div className="flex items-center gap-1.5 font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
            <span
              className="inline-block h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: REGION_META[hoveredCity.region].hex }}
            />
            <span className="truncate">{hoveredCity.name}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-[#9eb1c0] tabular-nums">
            {hoveredCity.country} · Planquadrat <span className="font-mono text-[#e7dcc4]">{hoveredCity.grid}</span>
          </div>
          {hoveredCity.isAirport && (
            <div className="mt-0.5 text-[11px] text-[#e0a82e]">Internationaler Flughafen</div>
          )}
          {showTargetHints && targetSet.has(hoveredCity.id) && (
            <div className="mt-1 text-[11px] font-semibold text-[#ffd166]">
              Dein Pflichtreiseziel
            </div>
          )}
          {hoveredMove && (
            <div className="mt-1 text-[11px] font-semibold text-[#7ae5a8]">
              {hoveredMove.viaFlight
                ? 'Klicken: 1 Flugticket einlösen'
                : `Klicken: ${hoveredMove.steps} ${hoveredMove.steps === 1 ? 'Schritt' : 'Schritte'} ziehen`}
            </div>
          )}
        </div>
      )}

      {/* Map Toolbar (Top-right subtle overlay) */}
      <div className="absolute right-4 top-4 z-10 flex items-center gap-1.5 rounded-lg border border-[#30465a] bg-[#0e1c28]/90 p-1 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setShowAirRoutes((v) => !v)}
          className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer whitespace-nowrap ${
            showAirRoutes
              ? 'bg-[#e0a82e]/20 text-[#f5c249]'
              : 'text-[#9eb1c0] hover:text-white'
          }`}
        >
          Fluglinien
        </button>
        <div className="h-4 w-px bg-[#2b3f52]" />
        <button
          type="button"
          onClick={zoomOut}
          aria-label="Herauszoomen"
          className="p-1.5 text-[#c7d5e0] hover:text-white hover:bg-white/10 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="px-1 font-mono text-[11px] text-[#c7d5e0] tabular-nums w-10 text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={zoomIn}
          aria-label="Hineinzoomen"
          className="p-1.5 text-[#c7d5e0] hover:text-white hover:bg-white/10 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            const [cx, cy] = cityCoords[currentPlayer.currentCityId];
            const z = 1.9;
            setZoom(z);
            setPan(clampPan((MAP_W / 2 - cx) * z, (MAP_H / 2 - cy) * z, z));
          }}
          aria-label="Auf Spielfigur zentrieren"
          title="Auf Spielfigur zentrieren"
          className="p-1.5 text-[#c7d5e0] hover:text-white hover:bg-white/10 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
        >
          <Crosshair className="h-3.5 w-3.5" />
        </button>
        {zoom > 1 && (
          <button
            type="button"
            onClick={resetView}
            aria-label="Ansicht zurücksetzen"
            title="Weltansicht"
            className="p-1.5 text-[#c7d5e0] hover:text-white hover:bg-white/10 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Subtle Bottom-Left Map Legend */}
      {!compactMobile && (
        <div
          className={`pointer-events-none absolute bottom-3 left-4 z-10 hidden sm:flex items-center gap-3 rounded-lg bg-[#0d1c29]/85 px-3 py-1.5 text-[#c7d5e0] backdrop-blur-sm border border-[#2a3f52]/80 ${
            beamerMode ? 'text-base gap-5 px-4 py-2' : 'text-[11px]'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <span className={`${beamerMode ? 'h-3.5 w-3.5' : 'h-2.5 w-2.5'} rounded-full bg-[#c83e37]`} />
            Rot (Nord)
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`${beamerMode ? 'h-3.5 w-3.5' : 'h-2.5 w-2.5'} rounded-full bg-[#2e7d5b]`} />
            Grün (Mitte)
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`${beamerMode ? 'h-3.5 w-3.5' : 'h-2.5 w-2.5'} rounded-full bg-[#d97724]`} />
            Orange (Süd)
          </span>
          <span className="text-[#4a6277]" aria-hidden="true">|</span>
          <span className="flex items-center gap-1.5 text-[#f0d07a]">
            <span className="inline-block h-0.5 w-5 border-t-2 border-dashed border-[#e0a82e]" />
            Fluglinie
          </span>
        </div>
      )}
    </div>
  );
});
