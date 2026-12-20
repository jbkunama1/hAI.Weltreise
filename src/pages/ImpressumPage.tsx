import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, Scale } from 'lucide-react';
import { GAME_NAME } from '../../shared/engine';

export const ImpressumPage: React.FC = () => {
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
            <Scale className="h-7 w-7 text-[#e0a82e]" />
            <h1
              className="text-3xl font-semibold text-[#faf6ed]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Impressum
            </h1>
          </div>

          <div className="rounded-xl border border-[#e0a82e]/50 bg-[#1a2937] p-4 text-sm text-[#ffe39c]">
            <strong>Hinweis für den Betrieb (Platzhalter):</strong> Bitte ersetze vor dem
            öffentlichen Start alle mit{' '}
            <span className="font-mono text-white">[BITTE AUSFÜLLEN]</span> markierten Angaben mit
            deinen tatsächlichen Kontaktdaten gemäß § 5 DDG.
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-[#cfdbe5]">
            <h2 className="text-lg font-semibold text-[#faf6ed]">Angaben gemäß § 5 DDG</h2>
            <p>
              <span className="font-mono text-[#ffd87a]">
                [BITTE AUSFÜLLEN: Vor- und Nachname oder Unternehmensbezeichnung / Rechtsform]
              </span>
              <br />
              <span className="font-mono text-[#ffd87a]">
                [BITTE AUSFÜLLEN: Straße und Hausnummer (ladungsfähige Anschrift, kein Postfach)]
              </span>
              <br />
              <span className="font-mono text-[#ffd87a]">
                [BITTE AUSFÜLLEN: Postleitzahl und Ort, Land]
              </span>
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[#cfdbe5]">
            <h2 className="text-lg font-semibold text-[#faf6ed]">Kontakt</h2>
            <p>
              E-Mail:{' '}
              <span className="font-mono text-[#ffd87a]">
                [BITTE AUSFÜLLEN: kontakt@deine-domain.de]
              </span>
              <br />
              Telefon / weiterer direkter Kontaktweg:{' '}
              <span className="font-mono text-[#ffd87a]">
                [BITTE AUSFÜLLEN: Telefonnummer oder Kontaktformular-URL]
              </span>
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[#cfdbe5]">
            <h2 className="text-lg font-semibold text-[#faf6ed]">
              Registereintrag &amp; Umsatzsteuer (falls zutreffend)
            </h2>
            <p>
              <span className="font-mono text-[#ffd87a]">
                [BITTE AUSFÜLLEN ODER ENTFERNEN: Handelsregister, Registernummer,
                Umsatzsteuer-Identifikationsnummer gemäß § 27a UStG — bei rein privatem/nicht-gewerblichem Betrieb streichen]
              </span>
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[#cfdbe5]">
            <h2 className="text-lg font-semibold text-[#faf6ed]">
              Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV
            </h2>
            <p>
              <span className="font-mono text-[#ffd87a]">
                [BITTE AUSFÜLLEN: Name und Anschrift der verantwortlichen Person]
              </span>
            </p>
          </section>

          <section className="space-y-2 border-t border-[#253748] pt-5 text-sm leading-relaxed text-[#9fb2c2]">
            <h2 className="text-base font-semibold text-[#faf6ed]">Urheberrecht &amp; Markenhinweis</h2>
            <p>
              Diese Webanwendung ist ein eigenständiges interaktives Online-Reisespiel auf Basis
              öffentlicher Geodaten (Natural Earth / World Atlas). Es besteht keine Verbindung zu
              Drittanbietern oder Verlagen.
            </p>
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#253748] pt-5 text-sm">
            <Link
              to="/datenschutz"
              className="text-[#e0a82e] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] rounded"
            >
              Zur Datenschutzerklärung →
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
