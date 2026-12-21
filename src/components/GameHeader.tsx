import React from 'react';
import { Eye, EyeOff, Home, ScrollText, Volume2, VolumeX } from 'lucide-react';
import { CITY_BY_ID, GAME_NAME, Player } from '../../shared/engine';
import { HelpButton } from './HelpModal';

interface GameHeaderProps {
  roundNumber: number;
  currentPlayer: Player;
  localTargetHints: boolean;
  muted: boolean;
  onToggleTargetHints: () => void;
  onOpenLog: () => void;
  onOpenRules: () => void;
  onToggleMute: () => void;
  onBackToMenu: () => void;
}

export const GameHeader: React.FC<GameHeaderProps> = ({
  roundNumber,
  currentPlayer,
  localTargetHints,
  muted,
  onToggleTargetHints,
  onOpenLog,
  onOpenRules,
  onToggleMute,
  onBackToMenu,
}) => (
  <header className="flex h-14 shrink-0 items-center justify-between gap-6 border-b border-[#223445] bg-[#0e1b26] px-4 sm:px-5">
    <button
      type="button"
      onClick={onBackToMenu}
      className="text-lg font-semibold tracking-tight text-[#faf6ed] hover:text-[#e0a82e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
      style={{ fontFamily: 'var(--font-display)' }}
    >
      {GAME_NAME}
    </button>

    <div className="hidden md:flex items-center gap-2.5 text-xs text-[#a9bccb] tabular-nums whitespace-nowrap">
      <span>Runde {roundNumber}</span>
      <span aria-hidden="true">·</span>
      <span className="flex items-center gap-1.5 font-medium text-[#faf6ed]">
        <span
          className="inline-block h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: currentPlayer.colorHex }}
        />
        {currentPlayer.name}
      </span>
      <span aria-hidden="true">·</span>
      <span>Standort: {CITY_BY_ID[currentPlayer.currentCityId].name}</span>
    </div>

    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={onToggleTargetHints}
        title={localTargetHints ? 'Zielmarkierungen ausblenden' : 'Zielmarkierungen einblenden'}
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#c6d4e0] hover:bg-white/10 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
      >
        {localTargetHints ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
        <span className="hidden sm:inline">Ziele</span>
      </button>
      <button
        type="button"
        onClick={onOpenLog}
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#c6d4e0] hover:bg-white/10 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
      >
        <ScrollText className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Logbuch</span>
      </button>
      <HelpButton size="sm" onClick={onOpenRules} />
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={muted ? 'Ton einschalten (Taste M)' : 'Ton stummschalten (Taste M)'}
        aria-pressed={muted}
        title={muted ? 'Ton einschalten (M)' : 'Ton stummschalten (M)'}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
          muted
            ? 'text-[#9fb2c2] hover:bg-white/10 hover:text-white'
            : 'bg-white/5 text-[#f5c249] hover:bg-white/10'
        }`}
      >
        {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        <span className="hidden sm:inline">{muted ? 'Stumm' : 'Ton'}</span>
      </button>
      <button
        type="button"
        onClick={onBackToMenu}
        aria-label="Zurück zum Menü"
        title="Menü"
        className="rounded-lg p-1.5 text-[#c6d4e0] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
      >
        <Home className="h-4 w-4" />
      </button>
    </div>
  </header>
);
