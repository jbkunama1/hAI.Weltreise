import React, { useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { GameHeader } from '../components/GameHeader';
import {
  CityInspectModal,
  GameOverModal,
  HandoffOverlay,
} from '../components/GameModals';
import { HelpModal } from '../components/HelpModal';
import { LogDrawer } from '../components/LogDrawer';
import { SidebarDeck } from '../components/SidebarDeck';
import { TitleScreen } from '../components/TitleScreen';
import { TutorialOverlay } from '../components/TutorialOverlay';
import { WorldBoard } from '../components/WorldBoard';
import { useGameController } from '../hooks/useGameController';

export const LocalGamePage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const g = useGameController();
  const probeAutoStartedRef = useRef(false);

  useEffect(() => {
    if (probeAutoStartedRef.current) return;
    if (searchParams.get('probe') === '1') {
      probeAutoStartedRef.current = true;
      g.handleStartProbe();
      setSearchParams({}, { replace: true });
    }
  }, [g, searchParams, setSearchParams]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.toLowerCase() === 'm') {
        g.toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [g.toggleMute]);

  if (g.phase === 'TITLE_MENU' || !g.gameState || !g.currentPlayer) {
    const savedSummary = g.savedSnapshot
      ? `Runde ${g.savedSnapshot.roundNumber} · ${g.savedSnapshot.players.length} Reisende`
      : undefined;

    return (
      <div className="relative">
        <Link
          to="/"
          className="fixed bottom-4 left-4 z-40 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#344d63] bg-[#0e1c28]/90 px-3 py-2 text-xs font-medium text-[#d8e2ea] shadow-lg backdrop-blur-sm hover:border-[#e0a82e] hover:text-white transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Startseite
        </Link>
        <TitleScreen
          hasSavedGame={Boolean(g.savedSnapshot && !g.savedSnapshot.winnerId)}
          savedSummary={savedSummary}
          onStartGame={g.handleStartGame}
          onResumeGame={g.handleResumeGame}
          onStartProbe={g.handleStartProbe}
          onOpenRules={() => g.setShowRules(true)}
        />
        {g.showRules && <HelpModal onClose={() => g.setShowRules(false)} />}
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0c1721] text-[#f2ede2]">
      <GameHeader
        roundNumber={g.gameState.roundNumber}
        currentPlayer={g.currentPlayer}
        localTargetHints={g.localTargetHints}
        muted={g.muted}
        onToggleTargetHints={() => g.setLocalTargetHints((v) => !v)}
        onOpenLog={() => g.setShowLogDrawer(true)}
        onOpenRules={() => g.setShowRules(true)}
        onToggleMute={g.toggleMute}
        onBackToMenu={g.handleBackToMenu}
      />

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-[340px] flex-1 p-2.5 sm:p-3.5">
          <WorldBoard
            players={g.gameState.players}
            currentPlayer={g.currentPlayer}
            targetCityIds={g.currentPlayer.targetCityIds}
            reachableMoves={g.isHumanTurn ? g.reachableMoves : []}
            isFlightMode={g.gameState.turnStep === 'FLIGHT_SELECT'}
            isActionBlitzbesuchMode={
              g.isHumanTurn && g.gameState.turnStep === 'ACTION_BLITZBESUCH'
            }
            isActionEinladungMode={g.isHumanTurn && g.gameState.turnStep === 'ACTION_EINLADUNG'}
            showTargetHints={!g.currentPlayer.isBot && g.localTargetHints}
            focusedCityId={g.focusedCityId}
            onSelectDestination={g.handleSelectDestination}
            onSelectPlayerTarget={g.handleSelectPlayerTarget}
            onCityInspect={g.handleInspectCity}
            onSelfCityTap={g.handleSelfCityTap}
          />

          {g.statusBanner && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute left-1/2 top-6 z-30 -translate-x-1/2 rounded-lg border border-[#e0a82e]/60 bg-[#101e2b]/95 px-4 py-2 text-xs font-medium text-[#ffe39c] shadow-xl backdrop-blur-sm"
            >
              {g.statusBanner}
            </div>
          )}
        </div>

        <SidebarDeck
          players={g.gameState.players}
          currentPlayer={g.currentPlayer}
          standings={g.standings}
          turnStep={g.gameState.turnStep}
          diceValue={g.gameState.diceValue}
          rolling={g.rolling}
          isHumanTurn={g.isHumanTurn}
          distanceFromCurrent={g.distanceFromCurrent}
          sidebarTab={g.sidebarTab}
          onTabChange={g.setSidebarTab}
          onRollDice={g.handleRollDice}
          onToggleFlight={g.handleToggleFlight}
          onPlayActionCard={g.handlePlayActionCard}
          onSelectPlayerTarget={g.handleSelectPlayerTarget}
          onCancelSubMode={g.handleCancelSubMode}
          onSwapCityCard={g.handleSwapCityCard}
          onFocusMap={g.setFocusedCityId}
          onInspectCity={g.handleInspectCity}
        />
      </div>

      {g.isProbeMode && g.phase === 'PLAYING' && (
        <TutorialOverlay
          step={g.tutorialStep}
          onNext={g.advanceTutorial}
          onSkip={g.skipTutorial}
          onFinishFreePlay={g.finishTutorialSummary}
          onPlayWithFriends={() => navigate('/host')}
          onJoinGame={() => navigate('/play')}
        />
      )}

      {g.showLogDrawer && (
        <LogDrawer logs={g.gameState.logs} onClose={() => g.setShowLogDrawer(false)} />
      )}

      {g.showRules && <HelpModal onClose={() => g.setShowRules(false)} />}

      {g.inspectedCity && (
        <CityInspectModal
          city={g.inspectedCity}
          event={g.discoveredEvent}
          trivia={g.activeTrivia}
          onAnswerTrivia={g.handleAnswerLocalTrivia}
          onClose={g.handleCloseInspectModal}
        />
      )}

      {g.phase === 'HANDOFF' && (
        <HandoffOverlay nextPlayer={g.currentPlayer} onReveal={g.handleRevealHandoff} />
      )}

      {g.phase === 'GAME_OVER' && (
        <GameOverModal
          standings={g.standings}
          winnerId={g.gameState.winnerId}
          finisherId={g.gameState.finisherId}
          rounds={g.gameState.roundNumber}
          isProbe={g.isProbeMode}
          onPlayAgain={g.handlePlayAgain}
          onBackToMenu={g.handleBackToMenu}
          onPlayWithFriends={() => navigate('/host')}
          onJoinGame={() => navigate('/play')}
        />
      )}
    </div>
  );
};
