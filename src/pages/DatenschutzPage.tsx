import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, ShieldCheck } from 'lucide-react';
import { GAME_NAME } from '../../shared/engine';

export const DatenschutzPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#0c1721] px-5 py-8 text-[#f2ede2]">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between border-b border-[#253748] pb-5">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#324a60] px-4 py-2 text-sm font-medium text-[#d8e3ec] hover:border-[#e0a82e] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Zurück zur Startseite
          </Link>
          <div className="flex items-center gap-2 text-[#e0a82e]">
            <Compass className="h-5 w-5" />
            <span className="font-semibold text-[#faf6ed]" style={{ fontFamily: 'var(--font-display)' }}>
              {GAME_NAME}
            </span>
          </div>
        </header>

        <main className="mt-8 rounded-2xl border border-[#2f4558] bg-[#122230] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-7 w-7 text-[#6fcf97]" />
            <h1
              className="text-3xl font-semibold text-[#faf6ed]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Datenschutzerklärung
            </h1>
          </div>

          <div className="rounded-xl border border-[#e0a82e]/50 bg-[#1a2937] p-4 text-sm text-[#ffe39c]">
            <strong>Hinweis für den Betrieb (Platzhalter):</strong> Diese Anwendung setzt{' '}
            <strong>keine Tracking-, Analyse- oder Werbe-Cookies</strong>. Bitte ergänze alle mit{' '}
            <span className="font-mono text-white">[BITTE AUSFÜLLEN]</span> markierten Abschnitte
            entsprechend deinem konkreten Server- und DNS-Setup (z. B. Hosting-Anbieter, Plesk,
            Cloudflare).
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-[#cfdbe5]">
            <h2 className="text-lg font-semibold text-[#faf6ed]">1. Verantwortlicher</h2>
            <p>
              Verantwortlicher im Sinne der Datenschutz-Grundverordnung (DSGVO):
              <br />
              <span className="font-mono text-[#ffd87a]">
                [BITTE AUSFÜLLEN: Name / Firma, Anschrift, E-Mail-Adresse]
              </span>
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[#cfdbe5]">
            <h2 className="text-lg font-semibold text-[#faf6ed]">
              2. Hosting, Server-Logfiles &amp; Proxy/CDN
            </h2>
            <p>
              Beim Aufruf der Website verarbeitet der Webserver bzw. vorgeschaltete Proxy-Dienst
              technisch erforderliche Verbindungsdaten (IP-Adresse, Zeitpunkt des Zugriffs,
              aufgerufener Pfad, User-Agent), um die Auslieferung und Stabilität sowie die Abwehr von
              Missbrauch (Rate-Limiting) zu gewährleisten (Art. 6 Abs. 1 lit. f DSGVO).
            </p>
            <p>
              <span className="font-mono text-[#ffd87a]">
                [BITTE AUSFÜLLEN: Name und Standort deines Hosting-Anbieters (z. B. Hetzner/Netcup in
                Deutschland, Plesk-Server) sowie Speicherdauer der Nginx-Zugriffslogs (z. B. 7 Tage)]
              </span>
            </p>
            <p>
              <span className="font-mono text-[#ffd87a]">
                [FALLS CLOUDFLARE GENUTZT WIRD: Hinweis auf Cloudflare (Cloudflare, Inc.) als
                vorgeschaltetes CDN/DDoS-Schutz-Netzwerk inkl. Verweis auf EU-Standardvertragsklauseln
                / Data Privacy Framework]
              </span>
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[#cfdbe5]">
            <h2 className="text-lg font-semibold text-[#faf6ed]">
              3. Keine Tracking-Cookies — nur technisch nötiger lokaler Speicher
            </h2>
            <p>
              {GAME_NAME} setzt <strong>keine Cookies zu Analyse-, Marketing- oder Tracking-Zwecken</strong>.
              Für den Spielfortschritt und den automatischen Wiedereinstieg nach einem Neuladen der
              Seite nutzt die Anwendung ausschließlich technisch notwendigen Browser-Speicher
              (§ 25 Abs. 2 Nr. 2 TDDDG):
            </p>
            <div className="mt-2 overflow-x-auto rounded-xl border border-[#253748] bg-[#0d1924] p-3">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#253748] text-[#9fb2c2]">
                    <th className="py-2 pr-3">Speicherschlüssel</th>
                    <th className="py-2 pr-3">Typ</th>
                    <th className="py-2">Zweck</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1d2e3d] text-[#dce6ef]">
                  <tr>
                    <td className="py-2 pr-3 font-mono">globetrotter_mp_host_v1</td>
                    <td className="py-2 pr-3">localStorage</td>
                    <td className="py-2">Host-Sitzungstoken für Reconnect im Beamer-Raum</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-mono">globetrotter_mp_player_v1</td>
                    <td className="py-2 pr-3">localStorage</td>
                    <td className="py-2">Spieler-Sitzungstoken für Reconnect nach Reload</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-mono">globetrotter_mp_player_tab_v1</td>
                    <td className="py-2 pr-3">sessionStorage</td>
                    <td className="py-2">Tab-bezogene Spielerzuordnung</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-mono">globetrotter_saved_game_v1</td>
                    <td className="py-2 pr-3">localStorage</td>
                    <td className="py-2">Lokaler Spielstand im Einzelgerät-Modus</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-mono">globetrotter_intro_seen_v1</td>
                    <td className="py-2 pr-3">localStorage</td>
                    <td className="py-2">Merkt, ob das Titel-Intro bereits abgespielt wurde</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-mono">globetrotter_play_hints_v1</td>
                    <td className="py-2 pr-3">localStorage</td>
                    <td className="py-2">Merkt geschlossene Erste-Hilfe-Hinweise am Handy</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[#cfdbe5]">
            <h2 className="text-lg font-semibold text-[#faf6ed]">
              4. Spieldaten, Highscores &amp; anonyme Quizstatistik
            </h2>
            <p>
              Laufende Mehrspieler-Partien werden ausschließlich flüchtig im Arbeitsspeicher des
              Servers gehalten und spätestens nach 30 Minuten Inaktivität automatisch gelöscht.
              Frei gewählte Spielernamen (max. 16 Zeichen) sowie Punktestände abgeschlossener
              Online-Partien können in der lokalen Datenbank für die Bestenliste gespeichert werden.
              Quiz-Antworten werden rein anonymisiert ohne Bezug zu Personen oder IP-Adressen
              statistisch erfasst.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[#cfdbe5]">
            <h2 className="text-lg font-semibold text-[#faf6ed]">5. Schriftarten (Google Fonts)</h2>
            <p>
              <span className="font-mono text-[#ffd87a]">
                [HINWEIS: Aktuell lädt index.html Webfonts von fonts.googleapis.com / fonts.gstatic.com.
                Für einen vollständig extern-freien DSGVO-Betrieb kannst du die Schriftarten selbst
                hosten oder auf Systemschriften umstellen — andernfalls hier auf Google Ireland Limited
                hinweisen.]
              </span>
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[#cfdbe5]">
            <h2 className="text-lg font-semibold text-[#faf6ed]">6. Betroffenenrechte</h2>
            <p>
              Du hast nach der DSGVO das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung
              der Verarbeitung sowie ein Beschwerderecht bei einer Datenschutz-Aufsichtsbehörde.
              Wende dich dazu an die oben genannte Kontaktadresse.
            </p>
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#253748] pt-5 text-sm">
            <Link
              to="/impressum"
              className="text-[#e0a82e] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] rounded"
            >
              Zum Impressum →
            </Link>
            <Link
              to="/"
              className="text-[#b9cad8] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] rounded"
            >
              Zum Spiel
            </Link>
          </footer>
        </main>
      </div>
    </div>
  );
};
