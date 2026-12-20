import React from 'react';
import { X } from 'lucide-react';
import { LogEntry } from '../../shared/engine';

interface LogDrawerProps {
  logs: LogEntry[];
  onClose: () => void;
}

export const LogDrawer: React.FC<LogDrawerProps> = ({ logs, onClose }) => (
  <div
    className="fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-[2px]"
    onClick={onClose}
  >
    <div
      className="flex h-full w-full max-w-sm flex-col border-l border-[#2d4256] bg-[#101e2b] shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-[#223445] px-5 py-4">
        <h3
          className="text-lg font-semibold text-[#faf6ed]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Reiseprotokoll
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Schließen"
          className="rounded-lg p-1.5 text-[#9eb1c0] hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="atlas-scroll flex-1 overflow-y-auto px-5 py-3 space-y-2.5">
        {logs.map((entry) => (
          <div key={entry.id} className="border-b border-[#1c2c3b] pb-2.5 text-xs leading-relaxed">
            <div className="flex items-center justify-between gap-2 text-[#9eb1c0]">
              <span className="flex items-center gap-1.5 font-semibold text-[#f2ede2]">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: entry.playerColor }}
                />
                {entry.playerName}
              </span>
              <span className="font-mono text-[10px] tabular-nums">Runde {entry.turn}</span>
            </div>
            <p className="mt-0.5 text-[#c8d5e0]">{entry.text}</p>
          </div>
        ))}
      </div>
    </div>
  </div>
);
