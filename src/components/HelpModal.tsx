import React, { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { HelpTabId, I18N } from '../i18n';

interface HelpModalProps {
  onClose: () => void;
  initialTab?: HelpTabId;
  beamerMode?: boolean;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
}

export const HelpModal: React.FC<HelpModalProps> = ({
  onClose,
  initialTab = 'spielidee',
  beamerMode = false,
}) => {
  const [activeTab, setActiveTab] = useState<HelpTabId>(initialTab);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    if (dialog) {
      const focusables = getFocusableElements(dialog);
      focusables[0]?.focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialog) {
        const focusables = getFocusableElements(dialog);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialog.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !dialog.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [onClose]);

  const currentTab =
    I18N.help.tabs.find((t) => t.id === activeTab) ?? I18N.help.tabs[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className={`animate-card-pop flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-[#3d576e] bg-[#132230] text-[#faf6ed] shadow-2xl ${
          beamerMode ? 'max-w-4xl' : 'max-w-2xl'
        }`}
      >
        {/* Modal Header */}
        <div
          className={`flex items-start justify-between gap-4 border-b border-[#253748] bg-[#162736] ${
            beamerMode ? 'px-8 py-6' : 'px-5 py-4 sm:px-7'
          }`}
        >
          <div>
            <div
              className={`font-semibold text-[#f5c249] ${beamerMode ? 'text-lg' : 'text-xs'}`}
            >
              {I18N.help.badge}
            </div>
            <h2
              id={titleId}
              className={`mt-1 font-semibold text-[#faf6ed] ${
                beamerMode ? 'text-3xl' : 'text-2xl'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {I18N.help.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={I18N.help.close}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#dce6ef] hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
          >
            <X className={beamerMode ? 'h-7 w-7' : 'h-5 w-5'} />
          </button>
        </div>

        {/* Modal Tabs */}
        <div
          role="tablist"
          aria-label="Hilfe-Bereiche"
          className={`flex shrink-0 flex-wrap gap-1.5 border-b border-[#253748] bg-[#0e1b27] ${
            beamerMode ? 'px-8 py-3' : 'px-5 py-2.5 sm:px-7'
          }`}
        >
          {I18N.help.tabs.map((tab) => {
            const isSelected = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isSelected}
                id={`help-tab-${tab.id}`}
                aria-controls={`help-panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id as HelpTabId)}
                className={`min-h-[40px] rounded-xl font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] ${
                  beamerMode ? 'px-5 py-2 text-xl' : 'px-3.5 py-2 text-xs sm:text-sm'
                } ${
                  isSelected
                    ? 'bg-[#e0a82e] text-[#111820]'
                    : 'bg-[#152635] text-[#dce6ef] hover:bg-[#1d3448] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Panel Content */}
        <div
          role="tabpanel"
          id={`help-panel-${currentTab.id}`}
          aria-labelledby={`help-tab-${currentTab.id}`}
          className={`flex-1 overflow-y-auto atlas-scroll ${
            beamerMode ? 'px-8 py-6 space-y-5' : 'px-5 py-5 sm:px-7 space-y-4'
          }`}
        >
          <div>
            <h3
              className={`font-semibold text-[#faf6ed] ${
                beamerMode ? 'text-2xl' : 'text-lg'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {currentTab.heading}
            </h3>
            <p
              className={`mt-1.5 leading-relaxed text-[#dce6ef] ${
                beamerMode ? 'text-xl' : 'text-sm'
              }`}
            >
              {currentTab.intro}
            </p>
          </div>

          <div className="space-y-3">
            {currentTab.items.map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-[#2a3f52] bg-[#162736] p-4"
              >
                <div
                  className={`font-semibold text-[#ffd87a] ${
                    beamerMode ? 'text-xl' : 'text-sm'
                  }`}
                >
                  {item.title}
                </div>
                <p
                  className={`mt-1 leading-relaxed text-[#e6edf4] ${
                    beamerMode ? 'text-xl' : 'text-sm'
                  }`}
                >
                  {item.text}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Modal Footer */}
        <div
          className={`flex shrink-0 justify-end border-t border-[#253748] bg-[#101e2b] ${
            beamerMode ? 'px-8 py-5' : 'px-5 py-3.5 sm:px-7'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className={`min-h-[44px] rounded-xl bg-[#e0a82e] font-bold text-[#111820] hover:bg-[#eab847] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer ${
              beamerMode ? 'px-8 py-3 text-2xl' : 'px-6 py-2.5 text-sm'
            }`}
          >
            {I18N.help.understood}
          </button>
        </div>
      </div>
    </div>
  );
};

interface HelpButtonProps {
  onClick: () => void;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

export const HelpButton: React.FC<HelpButtonProps> = ({
  onClick,
  size = 'md',
  showLabel = true,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={I18N.help.buttonAriaLabel}
    title={I18N.help.buttonLabel}
    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#3d576e] bg-[#142535] font-semibold text-[#faf6ed] hover:border-[#e0a82e] hover:text-[#ffd87a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
      size === 'lg'
        ? 'min-h-[48px] px-5 py-2.5 text-2xl'
        : size === 'sm'
        ? 'min-h-[44px] min-w-[44px] px-2.5 py-2 text-xs'
        : 'min-h-[44px] px-3.5 py-2 text-sm'
    }`}
  >
    <HelpCircle className={size === 'lg' ? 'h-6 w-6 text-[#e0a82e]' : 'h-4 w-4 text-[#e0a82e]'} />
    {showLabel && <span>{I18N.help.buttonLabel}</span>}
  </button>
);
