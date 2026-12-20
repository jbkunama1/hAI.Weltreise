import React from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  Monitor,
  Play,
  SkipForward,
  Smartphone,
} from 'lucide-react';
import { I18N } from '../i18n';
import type { TutorialStepId } from '../utils/probeGame';

interface TutorialOverlayProps {
  step: TutorialStepId;
  onNext: () => void;
  onSkip: () => void;
  onFinishFreePlay: () => void;
  onPlayWithFriends: () => void;
  onJoinGame: () => void;
}

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({
  step,
  onNext,
  onSkip,
  onFinishFreePlay,
  onPlayWithFriends,
  onJoinGame,
}) => {
  if (step === 'DONE') return null;

  if (step === 'SUMMARY') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={I18N.tutorial.endSummaryTitle}
        className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      >
        <div className="animate-card-pop w-full max-w-lg rounded-2xl border border-[#e0a82e]/60 bg-[#122230] p-6 text-[#faf6ed] shadow-2xl sm:p-7">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#2e7d5b]/25 text-[#6fcf97]">
            <Award className="h-6 w-6" />
          </div>
          <h2
            className="mt-4 text-2xl font-semibold text-[#faf6ed]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {I18N.tutorial.endSummaryTitle}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#cfe0ec]">
            {I18N.tutorial.endSummarySubtitle}
          </p>

          <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={onPlayWithFriends}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#e0a82e] px-4 py-3 text-sm font-bold text-[#111820] hover:bg-[#eab847] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
            >
              <Monitor className="h-4 w-4" />
              {I18N.tutorial.playWithFriends}
            </button>
            <button
              type="button"
              onClick={onJoinGame}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#3d576e] bg-[#162736] px-4 py-3 text-sm font-semibold text-[#faf6ed] hover:border-[#e0a82e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
            >
              <Smartphone className="h-4 w-4 text-[#7eb2ff]" />
              {I18N.tutorial.joinGame}
            </button>
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={onFinishFreePlay}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[#b9cad8] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {I18N.tutorial.finishTutorialButton}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const stepMeta =
    I18N.tutorial.steps.find((s) => s.step === step) ?? I18N.tutorial.steps[0];
  const needsBoardAction = step === 2 || step === 3;

  return (
    <aside
      aria-live="polite"
      aria-label={`${I18N.tutorial.badge}: ${stepMeta.title}`}
      className="pointer-events-auto fixed bottom-4 left-4 z-30 w-[min(92vw,420px)] rounded-2xl border border-[#e0a82e]/70 bg-[#101e2b]/95 p-4 text-[#faf6ed] shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#f5c249]">
          <Compass className="h-3.5 w-3.5" />
          {I18N.tutorial.badge}
        </span>
        <div className="flex items-center gap-1">
          {I18N.tutorial.steps.map((s) => (
            <span
              key={s.step}
              className={`h-1.5 rounded-full transition-all ${
                s.step === step
                  ? 'w-5 bg-[#e0a82e]'
                  : s.step < step
                  ? 'w-2 bg-[#6fcf97]'
                  : 'w-2 bg-[#2d4357]'
              }`}
            />
          ))}
        </div>
      </div>

      <h3
        className="mt-2 text-base font-semibold text-[#faf6ed]"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {stepMeta.title}
      </h3>
      <p className="mt-1 text-xs leading-relaxed text-[#dce6ef]">{stepMeta.body}</p>

      <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-[#162736] px-2.5 py-1.5 text-xs font-medium text-[#ffd87a]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#e0a82e]" />
        <span>{stepMeta.actionHint}</span>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onSkip}
          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#b5c6d4] hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
        >
          <SkipForward className="h-3.5 w-3.5" />
          {I18N.tutorial.skipButton}
        </button>

        {!needsBoardAction && (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#e0a82e] px-3.5 py-1.5 text-xs font-bold text-[#111820] hover:bg-[#eab847] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
          >
            {step === 6 ? I18N.help.understood : I18N.tutorial.nextButton}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </aside>
  );
};
