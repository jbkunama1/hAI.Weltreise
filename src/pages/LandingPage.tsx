import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowRight, Check, Compass, Copy, Monitor, Play, Smartphone, Users, Volume2, VolumeX } from 'lucide-react';
import { GAME_NAME } from '../../shared/engine';
import { buildPlayJoinUrl } from '../../shared/multiplayer';
import { HelpButton, HelpModal } from '../components/HelpModal';
import { IntroOverlay, hasSeenIntro } from '../components/IntroOverlay';
import { GAME_ASSETS } from '../data/assets';
import { useSoundMute } from '../utils/audio';
import { usePublicBaseUrl } from '../utils/publicUrl';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [showIntro, setShowIntro] = useState(() => !hasSeenIntro());
  const [showRules, setShowRules] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const publicBaseUrl = usePublicBaseUrl();
  const [muted, toggleMute] = useSoundMute();

  const cleanedCode = useMemo(
    () => joinCode.trim().toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '').slice(0, 4),
    [joinCode]
  );

  const joinUrl = useMemo(
    () => buildPlayJoinUrl(publicBaseUrl, cleanedCode),
    [publicBaseUrl, cleanedCode]
  );

  const handleCopyJoinUrl = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard API may be blocked in non-HTTPS contexts
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cleanedCode.length === 4) {
      navigate(`/play?code=${cleanedCode}`);
    } else {
      navigate('/play');
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#0c1721] text-[#f2ede2]">
      <div className="fixed inset-0 z-0">
        {!heroImgFailed && (
          <img
            src={GAME_ASSETS.heroCompass}
            alt={`${GAME_NAME} Spielplan mit Kompass und Spielfiguren`}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="h-full w-full object-cover object-center opacity-45"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-br from-[#0b1620]/92 via-[#0d1c29]/82 to-[#0b1620]/96" />
      </div>

      <header className="relative z-10 mx-auto flex max-w-[1160px] items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <Compass className="h-6 w-6 text-[#e0a82e]" />
          <span
            className="text-xl font-semibold tracking-tight text-[#f7f2e7]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {GAME_NAME}
          </span>
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Ton einschalten' : 'Ton stummschalten'}
            aria-pressed={muted}
            title={muted ? 'Ton einschalten' : 'Ton stummschalten'}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-2.5 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer ${
              muted
                ? 'border-[#304558] text-[#9fb2c2] hover:border-[#4b6a84] hover:text-white'
                : 'border-[#e0a82e]/50 bg-[#e0a82e]/10 text-[#f5c249] hover:border-[#e0a82e]'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span className="hidden sm:inline">{muted ? 'Stumm' : 'Ton'}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="min-h-[44px] px-2 text-sm font-medium text-[#b5c6d4] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] rounded-lg transition-colors cursor-pointer"
          >
            Admin
          </button>
          <HelpButton onClick={() => setShowRules(true)} />
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1160px] px-6 pb-16 pt-8 lg:pt-14">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[#e0a82e]">
            Globales Brettspiel · 2 bis 6 Spieler · Beamer & Smartphone
          </p>
          <h1
            className="mt-3 text-balance font-semibold leading-[1.06] tracking-tight text-[#faf6ed]"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(2.4rem, 4.8vw, 4.2rem)',
            }}
          >
            Eine Reise um die ganze Welt
          </h1>
          <p className="mt-4 max-w-[54ch] text-base leading-relaxed text-[#c6d3de]">
            Spielt gemeinsam auf dem großen Bildschirm mit euren eigenen Smartphones — jede Person
            sieht nur ihre geheimen Zielkarten — oder klassisch lokal an einem Gerät.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/local?probe=1')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#e0a82e] px-5 py-3 text-sm font-bold text-[#111820] shadow-lg hover:bg-[#eab847] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" />
              Probespielen
            </button>
            <button
              type="button"
              onClick={() => setShowRules(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#3d576e] bg-[#122230]/85 px-4 py-3 text-sm font-semibold text-[#faf6ed] hover:border-[#e0a82e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
            >
              Regeln ansehen
            </button>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
          {/* Beamer / Host */}
          <button
            type="button"
            onClick={() => navigate('/host')}
            className="group flex flex-col justify-between rounded-2xl border border-[#e0a82e]/50 bg-[#122230]/92 p-6 text-left shadow-xl backdrop-blur-md transition-all hover:border-[#e0a82e] hover:bg-[#172b3c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer"
          >
            <div>
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#e0a82e]/15 text-[#f5c249]">
                <Monitor className="h-6 w-6" />
              </div>
              <h2
                className="mt-4 text-2xl font-semibold text-[#faf6ed]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Spiel erstellen (Beamer)
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#b9cad8]">
                Eröffne eine Lobby mit Raumcode und QR-Code. Zeigt die Weltkarte groß, ohne geheime
                Zielkarten aufzudecken.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#f5c249]">
              Raum öffnen
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>

          {/* Beitrreten (Smartphone) */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#324a60] bg-[#122230]/92 p-6 shadow-xl backdrop-blur-md">
            <div>
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#3b82f6]/15 text-[#7eb2ff]">
                <Smartphone className="h-6 w-6" />
              </div>
              <h2
                className="mt-4 text-2xl font-semibold text-[#faf6ed]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Beitreten
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#b9cad8]">
                Steige per Smartphone mit dem 4-stelligen Raumcode in eine laufende Lobby ein.
              </p>
            </div>
            <form onSubmit={handleJoinSubmit} className="mt-5 flex items-center gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) =>
                  setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 4))
                }
                placeholder="CODE"
                maxLength={4}
                aria-label="Raumcode eingeben"
                className="min-h-[44px] w-28 rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2.5 text-center font-mono text-base font-semibold tracking-widest text-[#faf6ed] placeholder-[#5e7386] focus:border-[#e0a82e] focus:outline-none"
              />
              <button
                type="submit"
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#e0a82e] px-4 py-2.5 text-sm font-semibold text-[#111820] hover:bg-[#eab847] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer whitespace-nowrap"
              >
                Beitreten
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-5 flex items-center gap-4 border-t border-[#24374a] pt-4">
              <div className="shrink-0 rounded-xl bg-white p-2 shadow">
                <QRCodeSVG
                  value={joinUrl}
                  size={88}
                  level="M"
                  includeMargin={false}
                  aria-label="QR-Code zum Smartphone-Beitritt"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[#e0a82e]">
                  Direkt per Handy scannen
                </div>
                <div className="mt-1 break-all font-mono text-xs leading-snug text-[#c6d3de]">
                  {joinUrl}
                </div>
                <button
                  type="button"
                  onClick={handleCopyJoinUrl}
                  className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#344d63] bg-[#0b1620] px-2.5 py-1 text-xs font-medium text-[#d8e3ec] hover:border-[#e0a82e] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#6fcf97]" />
                      Kopiert
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      URL kopieren
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Lokal spielen */}
          <button
            type="button"
            onClick={() => navigate('/local')}
            className="group flex flex-col justify-between rounded-2xl border border-[#324a60] bg-[#122230]/92 p-6 text-left shadow-xl backdrop-blur-md transition-all hover:border-[#6fcf97]/70 hover:bg-[#172b3c] cursor-pointer"
          >
            <div>
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#2e7d5b]/20 text-[#6fcf97]">
                <Users className="h-6 w-6" />
              </div>
              <h2
                className="mt-4 text-2xl font-semibold text-[#faf6ed]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Lokal spielen
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#b9cad8]">
                Der bekannte Hot-Seat- und KI-Modus auf einem einzelnen Gerät — sofort spielbar ohne
                Serverraum.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#6fcf97]">
              Lokal starten
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        </div>
      </main>

      <footer className="relative z-10 mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-4 border-t border-[#223547] px-6 py-6 text-xs text-[#9fb2c2]">
        <span>Keine Tracking-Cookies — nur technisch nötiger lokaler Speicher.</span>
        <nav aria-label="Rechtliche Hinweise" className="flex items-center gap-5">
          <Link
            to="/impressum"
            className="hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] rounded px-1 py-0.5 transition-colors"
          >
            Impressum
          </Link>
          <Link
            to="/datenschutz"
            className="hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] rounded px-1 py-0.5 transition-colors"
          >
            Datenschutz
          </Link>
        </nav>
      </footer>

      {showIntro && <IntroOverlay onFinish={() => setShowIntro(false)} />}
      {showRules && <HelpModal onClose={() => setShowRules(false)} />}
    </div>
  );
};
