import React, { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Database,
  ExternalLink,
  HelpCircle,
  Home,
  Lock,
  LogOut,
  MapPin,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { CITY_BY_ID, GAME_NAME } from '../../shared/engine';
import type {
  AdminStatsSummary,
  AnswerOption,
  CityFactRecord,
  HighscoreRecord,
  PartieRecord,
  QuestionRecord,
  QuestionStatsRow,
  QuizDifficulty,
} from '../../server/db/types';

interface AdminOverviewResponse {
  driver: 'sqlite' | 'memory';
  dbPath: string | null;
  summary: AdminStatsSummary;
  facts: CityFactRecord[];
  questions: QuestionRecord[];
  reviewQuestions: QuestionRecord[];
  outdatedFacts: CityFactRecord[];
  questionStats: QuestionStatsRow[];
  highscores: HighscoreRecord[];
  parties: PartieRecord[];
}

type AdminTab = 'facts' | 'questions' | 'review' | 'outdated' | 'stats';

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

export const AdminPage: React.FC = () => {
  const navigate = useNavigate();
  // Token wird ausschließlich im Arbeitsspeicher gehalten (niemals in localStorage/sessionStorage).
  const [tokenInput, setTokenInput] = useState('');
  const [activeToken, setActiveToken] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [tab, setTab] = useState<AdminTab>('review');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusBanner, setStatusBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const [editingFactId, setEditingFactId] = useState<string | null>(null);
  const [factDraft, setFactDraft] = useState<Partial<CityFactRecord>>({});

  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);
  const [questionDraft, setQuestionDraft] = useState<Partial<QuestionRecord>>({});

  const fetchOverview = useCallback(async (token: string) => {
    setLoading(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(body?.error || `Fehler (${res.status})`);
        if (res.status === 401 || res.status === 503) {
          setActiveToken(null);
          setOverview(null);
        }
        return false;
      }
      setOverview(body as AdminOverviewResponse);
      setActiveToken(token);
      return true;
    } catch {
      setAuthError('Netzwerkfehler beim Laden der Admin-Daten.');
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) {
      setAuthError('Bitte Admin-Token eingeben.');
      return;
    }
    const ok = await fetchOverview(cleaned);
    if (ok) {
      setTokenInput('');
    }
  };

  const handleLogout = () => {
    setActiveToken(null);
    setOverview(null);
    setEditingFactId(null);
    setEditingQuestionId(null);
    setStatusBanner(null);
  };

  const saveFactPatch = async (cityId: string, patch: Partial<CityFactRecord>) => {
    if (!activeToken) return;
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/admin/facts/${encodeURIComponent(cityId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(patch),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusBanner({ ok: false, text: body?.error || 'Speichern fehlgeschlagen.' });
        return;
      }
      setStatusBanner({
        ok: true,
        text: `Fakt zu ${CITY_BY_ID[cityId]?.name ?? cityId} gespeichert.`,
      });
      setEditingFactId(null);
      await fetchOverview(activeToken);
    } catch {
      setStatusBanner({ ok: false, text: 'Netzwerkfehler beim Speichern.' });
    }
  };

  const saveQuestionPatch = async (id: number, patch: Partial<QuestionRecord>) => {
    if (!activeToken) return;
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/admin/questions/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(patch),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusBanner({ ok: false, text: body?.error || 'Speichern fehlgeschlagen.' });
        return;
      }
      setStatusBanner({ ok: true, text: `Frage #${id} gespeichert.` });
      setEditingQuestionId(null);
      await fetchOverview(activeToken);
    } catch {
      setStatusBanner({ ok: false, text: 'Netzwerkfehler beim Speichern.' });
    }
  };

  const queryLower = searchQuery.trim().toLowerCase();

  const filteredFacts = useMemo(() => {
    if (!overview) return [];
    if (!queryLower) return overview.facts;
    return overview.facts.filter((f) => {
      const cityName = CITY_BY_ID[f.city_id]?.name.toLowerCase() ?? '';
      return (
        f.city_id.toLowerCase().includes(queryLower) ||
        cityName.includes(queryLower) ||
        f.fact.toLowerCase().includes(queryLower) ||
        f.landmark.toLowerCase().includes(queryLower)
      );
    });
  }, [overview, queryLower]);

  const filteredQuestions = useMemo(() => {
    if (!overview) return [];
    if (!queryLower) return overview.questions;
    return overview.questions.filter((q) => {
      const cityName = CITY_BY_ID[q.city_id]?.name.toLowerCase() ?? '';
      return (
        q.city_id.toLowerCase().includes(queryLower) ||
        cityName.includes(queryLower) ||
        q.frage.toLowerCase().includes(queryLower) ||
        (q.pruefen_hinweis?.toLowerCase().includes(queryLower) ?? false)
      );
    });
  }, [overview, queryLower]);

  const unverifiedFacts = useMemo(
    () => overview?.facts.filter((f) => f.geprueft === 0) ?? [],
    [overview]
  );

  // LOGIN SCREEN
  if (!activeToken || !overview) {
    return (
      <div className="min-h-screen bg-[#0c1721] px-6 py-10 text-[#f2ede2] flex flex-col justify-center">
        <div className="mx-auto w-full max-w-md rounded-2xl border border-[#2f4558] bg-[#122230] p-6 shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#253748] pb-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-6 w-6 text-[#e0a82e]" />
              <h1
                className="text-2xl font-semibold text-[#faf6ed]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {GAME_NAME} Admin
              </h1>
            </div>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 text-xs text-[#b9cad8] hover:text-white cursor-pointer"
            >
              <Home className="h-4 w-4" />
              Startseite
            </button>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-[#b9cad8]">
            Melde dich mit dem serverseitig konfigurierten{' '}
            <code className="rounded bg-[#0b1620] px-1.5 py-0.5 font-mono text-xs text-[#ffd87a]">
              ADMIN_TOKEN
            </code>{' '}
            an, um Städtefakten, Quizfragen, Prüf-Listen und Statistiken zu verwalten.
          </p>

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#9fb2c2]">Admin-Token</label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6e8496]" />
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="ADMIN_TOKEN eingeben…"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-[#344d63] bg-[#0b1620] py-3 pl-10 pr-4 font-mono text-sm text-[#faf6ed] placeholder-[#52677a] focus:border-[#e0a82e] focus:outline-none"
                />
              </div>
            </div>

            {authError && (
              <div className="rounded-xl border border-[#c83e37]/60 bg-[#c83e37]/15 px-3.5 py-2.5 text-sm text-[#ffb4b0]">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#e0a82e] px-5 py-3 text-sm font-bold text-[#111820] hover:bg-[#eab847] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {loading ? 'Prüfe Token…' : 'Admin-Bereich öffnen'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0c1721] text-[#f2ede2] pb-16">
      <header className="border-b border-[#253748] bg-[#101e2b] px-6 py-4">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-6 w-6 text-[#e0a82e]" />
            <div>
              <h1
                className="text-xl font-semibold text-[#faf6ed]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {GAME_NAME} · Redaktions- & Admin-Konsole
              </h1>
              <div className="flex items-center gap-2 text-xs text-[#9fb2c2]">
                <Database className="h-3.5 w-3.5" />
                <span>
                  Treiber: <strong className="text-[#faf6ed]">{overview.driver}</strong>
                  {overview.dbPath ? ` (${overview.dbPath})` : ''}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => fetchOverview(activeToken)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#324a60] bg-[#152635] px-3.5 py-2 text-xs font-medium text-[#d8e3ec] hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Aktualisieren
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#324a60] px-3.5 py-2 text-xs text-[#d8e3ec] hover:text-white cursor-pointer"
            >
              <Home className="h-3.5 w-3.5" />
              Spiel
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#c83e37]/50 bg-[#c83e37]/15 px-3.5 py-2 text-xs font-medium text-[#ffb4b0] hover:bg-[#c83e37]/25 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Abmelden
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-6 pt-6">
        {/* Summary Bar */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Städtefakten', value: overview.facts.length, accent: 'text-[#faf6ed]' },
            { label: 'Quizfragen', value: overview.questions.length, accent: 'text-[#faf6ed]' },
            {
              label: 'PRÜFEN (Fragen)',
              value: overview.summary.review_questions,
              accent: overview.summary.review_questions > 0 ? 'text-[#ffd87a]' : 'text-[#6fcf97]',
            },
            {
              label: 'Veraltet (>12M)',
              value: overview.summary.outdated_facts,
              accent: overview.summary.outdated_facts > 0 ? 'text-[#ff9c96]' : 'text-[#6fcf97]',
            },
            { label: 'Partien', value: overview.summary.total_games, accent: 'text-[#7eb2ff]' },
            {
              label: 'Fehlerquote Quiz',
              value: `${overview.summary.overall_error_rate}%`,
              accent: 'text-[#e0a82e]',
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-[#293d50] bg-[#122230] px-4 py-3"
            >
              <div className="text-[11px] text-[#9fb2c2]">{stat.label}</div>
              <div className={`mt-1 font-mono text-2xl font-bold tabular-nums ${stat.accent}`}>
                {stat.value}
              </div>
            </div>
          ))}
        </section>

        {statusBanner && (
          <div
            className={`mt-4 flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${
              statusBanner.ok
                ? 'border-[#2e7d5b] bg-[#102920] text-[#b4efd0]'
                : 'border-[#c83e37]/70 bg-[#c83e37]/15 text-[#ffb4b0]'
            }`}
          >
            <span>{statusBanner.text}</span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-xs underline cursor-pointer"
            >
              Ausblenden
            </button>
          </div>
        )}

        {/* Navigation Tabs & Search */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#253748] pb-3">
          <div className="flex flex-wrap gap-2">
            {[
              {
                id: 'review' as const,
                label: `PRÜFEN (${overview.reviewQuestions.length + unverifiedFacts.length})`,
                icon: AlertTriangle,
              },
              {
                id: 'outdated' as const,
                label: `Veraltet (${overview.outdatedFacts.length})`,
                icon: Clock,
              },
              {
                id: 'facts' as const,
                label: `Fakten (${overview.facts.length})`,
                icon: MapPin,
              },
              {
                id: 'questions' as const,
                label: `Fragen (${overview.questions.length})`,
                icon: HelpCircle,
              },
              {
                id: 'stats' as const,
                label: 'Statistik & Highscores',
                icon: BarChart3,
              },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                  tab === id
                    ? 'bg-[#e0a82e] text-[#111820]'
                    : 'border border-[#2f4558] bg-[#122230] text-[#c4d3df] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          {(tab === 'facts' || tab === 'questions') && (
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#738a9c]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Stadt oder Text filtern…"
                className="w-full rounded-xl border border-[#344d63] bg-[#0b1620] py-2 pl-9 pr-3 text-sm text-[#faf6ed] placeholder-[#5e7386] focus:border-[#e0a82e] focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* TAB: PRÜFEN */}
        {tab === 'review' && (
          <div className="mt-6 space-y-6">
            <section className="rounded-2xl border border-[#2f4558] bg-[#122230] p-5">
              <h2 className="text-lg font-semibold text-[#ffd87a]">
                Fragen mit Markierung „PRÜFEN“ oder inaktiv ({overview.reviewQuestions.length})
              </h2>
              <p className="mt-1 text-xs text-[#9fb2c2]">
                Diese Fragen wurden beim Seed wegen möglicher zeitlicher Veränderung oder
                Unsicherheit deaktiviert (`aktiv = 0`) oder markiert. Nach redaktioneller Prüfung
                kannst du sie hier freischalten.
              </p>

              {overview.reviewQuestions.length === 0 ? (
                <div className="mt-4 rounded-xl bg-[#0e1b27] p-4 text-sm text-[#6fcf97]">
                  Keine offenen Quizfragen zur Prüfung vorhanden.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {overview.reviewQuestions.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-[#3a4d5f] bg-[#162736] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-[#e0a82e]">
                              #{q.id} · {CITY_BY_ID[q.city_id]?.name ?? q.city_id}
                            </span>
                            <span className="rounded bg-[#0b1620] px-2 py-0.5 text-[#9fb2c2]">
                              Stufe {q.schwierigkeit}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 font-semibold ${
                                q.aktiv === 1
                                  ? 'bg-[#2e7d5b]/25 text-[#6fcf97]'
                                  : 'bg-[#c83e37]/25 text-[#ff9c96]'
                              }`}
                            >
                              {q.aktiv === 1 ? 'Aktiv' : 'Inaktiv'}
                            </span>
                            {q.pruefen_hinweis && (
                              <span className="rounded bg-[#e0a82e]/20 px-2 py-0.5 text-[#ffd87a]">
                                {q.pruefen_hinweis}
                              </span>
                            )}
                          </div>
                          <div className="mt-2 font-semibold text-[#faf6ed]">{q.frage}</div>
                          <div className="mt-1 text-xs text-[#b9cad8]">
                            A: {q.antwort_a} | B: {q.antwort_b} | C: {q.antwort_c} ·{' '}
                            <strong className="text-[#6fcf97]">Richtig: {q.richtig}</strong>
                          </div>
                          <div className="mt-1 text-xs text-[#9fb2c2]">
                            Funfact: {q.funfact} ({q.quelle}, Stand {q.stand_datum})
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setTab('questions');
                              setEditingQuestionId(q.id);
                              setQuestionDraft({ ...q });
                            }}
                            className="rounded-lg border border-[#3a5368] px-3 py-1.5 text-xs font-medium text-[#d8e3ec] hover:text-white cursor-pointer"
                          >
                            Bearbeiten
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              saveQuestionPatch(q.id, {
                                aktiv: 1,
                                pruefen_hinweis: null,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#2e7d5b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#358f68] cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Prüfen & Aktivieren
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[#2f4558] bg-[#122230] p-5">
              <h2 className="text-lg font-semibold text-[#faf6ed]">
                Ungeprüfte Städtefakten ({unverifiedFacts.length})
              </h2>
              <p className="mt-1 text-xs text-[#9fb2c2]">
                Importierte Fakten starten mit <code className="font-mono">geprueft = 0</code>.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                {unverifiedFacts.slice(0, 20).map((f) => (
                  <div
                    key={f.city_id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-[#2a3f52] bg-[#162736] p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#faf6ed]">
                        {CITY_BY_ID[f.city_id]?.name ?? f.city_id}{' '}
                        <span className="font-mono text-xs text-[#9fb2c2]">({f.stand_datum})</span>
                      </div>
                      <p className="mt-1 text-xs text-[#b9cad8] line-clamp-2">{f.fact}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => saveFactPatch(f.city_id, { geprueft: 1 })}
                      className="shrink-0 rounded-lg bg-[#274057] px-3 py-1.5 text-xs font-semibold text-[#faf6ed] hover:bg-[#33526e] cursor-pointer"
                    >
                      Als geprüft markieren
                    </button>
                  </div>
                ))}
              </div>
              {unverifiedFacts.length > 20 && (
                <p className="mt-3 text-xs text-[#9fb2c2]">
                  Zeige 20 von {unverifiedFacts.length} ungeprüften Fakten — alle sind im Tab
                  „Fakten“ bearbeitbar.
                </p>
              )}
            </section>
          </div>
        )}

        {/* TAB: VERALTET (volatil=1 & >12 Monate) */}
        {tab === 'outdated' && (
          <div className="mt-6 rounded-2xl border border-[#2f4558] bg-[#122230] p-5">
            <h2 className="text-lg font-semibold text-[#ff9c96]">
              Veraltete Fakten (volatil = 1 und älter als 12 Monate)
            </h2>
            <p className="mt-1 text-xs text-[#9fb2c2]">
              Diese Städte haben zeitabhängige Angaben (z. B. Einwohnerzahlen oder Rekorde) mit
              einem Stand vor mehr als 12 Monaten.
            </p>
            {overview.outdatedFacts.length === 0 ? (
              <div className="mt-4 rounded-xl bg-[#0e1b27] p-4 text-sm text-[#6fcf97]">
                Alle volatilen Fakten sind aktuell (jünger als 12 Monate).
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {overview.outdatedFacts.map((f) => (
                  <div
                    key={f.city_id}
                    className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-[#c83e37]/40 bg-[#1a222b] p-4"
                  >
                    <div className="max-w-2xl">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#faf6ed]">
                          {CITY_BY_ID[f.city_id]?.name ?? f.city_id}
                        </span>
                        <span className="rounded bg-[#c83e37]/20 px-2 py-0.5 font-mono text-xs text-[#ff9c96]">
                          Stand: {f.stand_datum}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-[#d4dfe8]">{f.fact}</p>
                      <div className="mt-1 text-xs text-[#9fb2c2]">Wahrzeichen: {f.landmark}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTab('facts');
                          setEditingFactId(f.city_id);
                          setFactDraft({ ...f });
                        }}
                        className="rounded-lg border border-[#3a5368] px-3 py-1.5 text-xs font-medium text-[#d8e3ec] hover:text-white cursor-pointer"
                      >
                        Aktualisieren
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          saveFactPatch(f.city_id, {
                            stand_datum: new Date().toISOString().slice(0, 10),
                            geprueft: 1,
                          })
                        }
                        className="rounded-lg bg-[#e0a82e] px-3 py-1.5 text-xs font-bold text-[#111820] cursor-pointer"
                      >
                        Stand heute bestätigen
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: FAKTEN */}
        {tab === 'facts' && (
          <div className="mt-6 space-y-3">
            {filteredFacts.map((f) => {
              const isEditing = editingFactId === f.city_id;
              return (
                <div
                  key={f.city_id}
                  className="rounded-2xl border border-[#2f4558] bg-[#122230] p-4"
                >
                  {!isEditing ? (
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="max-w-3xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-semibold text-[#faf6ed]">
                            {CITY_BY_ID[f.city_id]?.name ?? f.city_id}
                          </span>
                          <span className="font-mono text-xs text-[#8ea3b5]">({f.city_id})</span>
                          <span className="rounded bg-[#0b1620] px-2 py-0.5 font-mono text-xs text-[#b9cad8]">
                            Stand {f.stand_datum}
                          </span>
                          {f.volatil === 1 && (
                            <span className="rounded bg-[#e0a82e]/20 px-2 py-0.5 text-xs text-[#ffd87a]">
                              volatil
                            </span>
                          )}
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-semibold ${
                              f.geprueft === 1
                                ? 'bg-[#2e7d5b]/25 text-[#6fcf97]'
                                : 'bg-[#273849] text-[#b9cad8]'
                            }`}
                          >
                            {f.geprueft === 1 ? 'Geprüft' : 'Ungeprüft'}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-semibold ${
                              f.aktiv === 1
                                ? 'bg-[#2e7d5b]/20 text-[#6fcf97]'
                                : 'bg-[#c83e37]/25 text-[#ff9c96]'
                            }`}
                          >
                            {f.aktiv === 1 ? 'Aktiv' : 'Inaktiv'}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-[#9fb2c2]">Wahrzeichen: {f.landmark}</div>
                        <p className="mt-1.5 text-sm text-[#e1eaf0]">{f.fact}</p>
                        {f.quelle_url && isSafeHttpUrl(f.quelle_url) && (
                          <a
                            href={f.quelle_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-flex items-center gap-1 text-xs text-[#7eb2ff] hover:underline"
                          >
                            Quelle öffnen
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            saveFactPatch(f.city_id, { aktiv: f.aktiv === 1 ? 0 : 1 })
                          }
                          className="rounded-lg border border-[#3a5368] px-3 py-1.5 text-xs text-[#d8e3ec] hover:text-white cursor-pointer"
                        >
                          {f.aktiv === 1 ? 'Deaktivieren' : 'Aktivieren'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            saveFactPatch(f.city_id, { geprueft: f.geprueft === 1 ? 0 : 1 })
                          }
                          className="rounded-lg border border-[#3a5368] px-3 py-1.5 text-xs text-[#d8e3ec] hover:text-white cursor-pointer"
                        >
                          {f.geprueft === 1 ? 'Prüfung zurücksetzen' : 'Als geprüft markieren'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFactId(f.city_id);
                            setFactDraft({ ...f });
                          }}
                          className="rounded-lg bg-[#274057] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#33526e] cursor-pointer"
                        >
                          Bearbeiten
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="font-semibold text-[#ffd87a]">
                        Bearbeite {CITY_BY_ID[f.city_id]?.name ?? f.city_id}
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div>
                          <label className="block text-xs text-[#9fb2c2]">Wahrzeichen</label>
                          <input
                            type="text"
                            value={factDraft.landmark ?? ''}
                            onChange={(e) =>
                              setFactDraft((d) => ({ ...d, landmark: e.target.value }))
                            }
                            className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 text-sm text-[#faf6ed]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#9fb2c2]">
                            Stand-Datum (YYYY-MM-DD)
                          </label>
                          <input
                            type="text"
                            value={factDraft.stand_datum ?? ''}
                            onChange={(e) =>
                              setFactDraft((d) => ({ ...d, stand_datum: e.target.value }))
                            }
                            className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 font-mono text-sm text-[#faf6ed]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-[#9fb2c2]">Faktentext</label>
                        <textarea
                          rows={2}
                          value={factDraft.fact ?? ''}
                          onChange={(e) => setFactDraft((d) => ({ ...d, fact: e.target.value }))}
                          className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 text-sm text-[#faf6ed]"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div>
                          <label className="block text-xs text-[#9fb2c2]">
                            Quellen-URL (https://...)
                          </label>
                          <input
                            type="url"
                            value={factDraft.quelle_url ?? ''}
                            onChange={(e) =>
                              setFactDraft((d) => ({ ...d, quelle_url: e.target.value }))
                            }
                            className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 text-sm text-[#faf6ed]"
                          />
                        </div>
                        <div className="flex items-end gap-4 pb-1 text-xs">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={factDraft.volatil === 1}
                              onChange={(e) =>
                                setFactDraft((d) => ({ ...d, volatil: e.target.checked ? 1 : 0 }))
                              }
                            />
                            Volatil
                          </label>
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={factDraft.aktiv === 1}
                              onChange={(e) =>
                                setFactDraft((d) => ({ ...d, aktiv: e.target.checked ? 1 : 0 }))
                              }
                            />
                            Aktiv
                          </label>
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={factDraft.geprueft === 1}
                              onChange={(e) =>
                                setFactDraft((d) => ({ ...d, geprueft: e.target.checked ? 1 : 0 }))
                              }
                            />
                            Geprüft
                          </label>
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingFactId(null)}
                          className="rounded-lg border border-[#3a5368] px-3.5 py-1.5 text-xs text-[#d8e3ec] cursor-pointer"
                        >
                          Abbrechen
                        </button>
                        <button
                          type="button"
                          onClick={() => saveFactPatch(f.city_id, factDraft)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#e0a82e] px-4 py-1.5 text-xs font-bold text-[#111820] cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          Speichern
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB: FRAGEN */}
        {tab === 'questions' && (
          <div className="mt-6 space-y-3">
            {filteredQuestions.map((q) => {
              const isEditing = editingQuestionId === q.id;
              return (
                <div
                  key={q.id}
                  className="rounded-2xl border border-[#2f4558] bg-[#122230] p-4"
                >
                  {!isEditing ? (
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="max-w-3xl">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-[#e0a82e]">
                            #{q.id} · {CITY_BY_ID[q.city_id]?.name ?? q.city_id}
                          </span>
                          <span className="rounded bg-[#0b1620] px-2 py-0.5 text-[#b9cad8]">
                            Stufe {q.schwierigkeit}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 font-semibold ${
                              q.aktiv === 1
                                ? 'bg-[#2e7d5b]/25 text-[#6fcf97]'
                                : 'bg-[#c83e37]/25 text-[#ff9c96]'
                            }`}
                          >
                            {q.aktiv === 1 ? 'Aktiv' : 'Inaktiv'}
                          </span>
                          {q.pruefen_hinweis && (
                            <span className="rounded bg-[#e0a82e]/20 px-2 py-0.5 text-[#ffd87a]">
                              {q.pruefen_hinweis}
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 text-sm font-semibold text-[#faf6ed]">{q.frage}</div>
                        <div className="mt-1 text-xs text-[#c4d3df]">
                          A: {q.antwort_a} · B: {q.antwort_b} · C: {q.antwort_c} (Richtig:{' '}
                          <strong className="text-[#6fcf97]">{q.richtig}</strong>)
                        </div>
                        <div className="mt-1 text-xs text-[#9fb2c2]">
                          {q.funfact} · Quelle: {q.quelle}, Stand {q.stand_datum}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            saveQuestionPatch(q.id, { aktiv: q.aktiv === 1 ? 0 : 1 })
                          }
                          className="rounded-lg border border-[#3a5368] px-3 py-1.5 text-xs text-[#d8e3ec] hover:text-white cursor-pointer"
                        >
                          {q.aktiv === 1 ? 'Deaktivieren' : 'Aktivieren'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingQuestionId(q.id);
                            setQuestionDraft({ ...q });
                          }}
                          className="rounded-lg bg-[#274057] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#33526e] cursor-pointer"
                        >
                          Bearbeiten
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="font-semibold text-[#ffd87a]">
                        Bearbeite Frage #{q.id} ({CITY_BY_ID[q.city_id]?.name ?? q.city_id})
                      </div>
                      <div>
                        <label className="block text-xs text-[#9fb2c2]">Frage</label>
                        <input
                          type="text"
                          value={questionDraft.frage ?? ''}
                          onChange={(e) =>
                            setQuestionDraft((d) => ({ ...d, frage: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 text-sm text-[#faf6ed]"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        {(['a', 'b', 'c'] as const).map((letter) => {
                          const field = `antwort_${letter}` as const;
                          return (
                            <div key={field}>
                              <label className="block text-xs text-[#9fb2c2]">
                                Antwort {letter.toUpperCase()}
                              </label>
                              <input
                                type="text"
                                value={questionDraft[field] ?? ''}
                                onChange={(e) =>
                                  setQuestionDraft((d) => ({ ...d, [field]: e.target.value }))
                                }
                                className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 text-sm text-[#faf6ed]"
                              />
                            </div>
                          );
                        })}
                      </div>
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        <div>
                          <label className="block text-xs text-[#9fb2c2]">Richtig</label>
                          <select
                            value={questionDraft.richtig ?? 'A'}
                            onChange={(e) =>
                              setQuestionDraft((d) => ({
                                ...d,
                                richtig: e.target.value as AnswerOption,
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 text-sm text-[#faf6ed]"
                          >
                            <option value="A">A</option>
                            <option value="B">B</option>
                            <option value="C">C</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-[#9fb2c2]">Schwierigkeit</label>
                          <select
                            value={questionDraft.schwierigkeit ?? 1}
                            onChange={(e) =>
                              setQuestionDraft((d) => ({
                                ...d,
                                schwierigkeit: Number(e.target.value) as QuizDifficulty,
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 text-sm text-[#faf6ed]"
                          >
                            <option value={1}>1 (Einsteiger)</option>
                            <option value={2}>2 (Kenner)</option>
                            <option value={3}>3 (Profi)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-[#9fb2c2]">Quelle</label>
                          <input
                            type="text"
                            value={questionDraft.quelle ?? ''}
                            onChange={(e) =>
                              setQuestionDraft((d) => ({ ...d, quelle: e.target.value }))
                            }
                            className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 text-sm text-[#faf6ed]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#9fb2c2]">Stand-Datum</label>
                          <input
                            type="text"
                            value={questionDraft.stand_datum ?? ''}
                            onChange={(e) =>
                              setQuestionDraft((d) => ({ ...d, stand_datum: e.target.value }))
                            }
                            className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 font-mono text-sm text-[#faf6ed]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-[#9fb2c2]">Funfact</label>
                        <input
                          type="text"
                          value={questionDraft.funfact ?? ''}
                          onChange={(e) =>
                            setQuestionDraft((d) => ({ ...d, funfact: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 text-sm text-[#faf6ed]"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div>
                          <label className="block text-xs text-[#9fb2c2]">
                            PRÜFEN-Hinweis (leer = entfernt)
                          </label>
                          <input
                            type="text"
                            value={questionDraft.pruefen_hinweis ?? ''}
                            onChange={(e) =>
                              setQuestionDraft((d) => ({
                                ...d,
                                pruefen_hinweis: e.target.value || null,
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-[#344d63] bg-[#0b1620] px-3 py-2 text-sm text-[#faf6ed]"
                          />
                        </div>
                        <div className="flex items-end pb-1">
                          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={questionDraft.aktiv === 1}
                              onChange={(e) =>
                                setQuestionDraft((d) => ({
                                  ...d,
                                  aktiv: e.target.checked ? 1 : 0,
                                }))
                              }
                            />
                            Frage aktiv im Spiel
                          </label>
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingQuestionId(null)}
                          className="rounded-lg border border-[#3a5368] px-3.5 py-1.5 text-xs text-[#d8e3ec] cursor-pointer"
                        >
                          Abbrechen
                        </button>
                        <button
                          type="button"
                          onClick={() => saveQuestionPatch(q.id, questionDraft)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#e0a82e] px-4 py-1.5 text-xs font-bold text-[#111820] cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          Speichern
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB: STATISTIK & HIGHSCORES */}
        {tab === 'stats' && (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-2xl border border-[#2f4558] bg-[#122230] p-5 lg:col-span-5">
              <div className="flex items-center gap-2 text-lg font-semibold text-[#faf6ed]">
                <Trophy className="h-5 w-5 text-[#e0a82e]" />
                Top Highscores
              </div>
              {overview.highscores.length === 0 ? (
                <p className="mt-4 text-sm text-[#9fb2c2]">
                  Noch keine abgeschlossenen Multiplayer-Partien gespeichert.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#253748] text-[#9fb2c2]">
                        <th className="py-2 pr-2">#</th>
                        <th className="py-2 pr-2">Spieler</th>
                        <th className="py-2 px-2 text-right">Punkte</th>
                        <th className="py-2 px-2 text-right">Quiz</th>
                        <th className="py-2 pl-2 text-right">Raum</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1f3040] tabular-nums">
                      {overview.highscores.map((h, i) => (
                        <tr key={h.id}>
                          <td className="py-2 pr-2 font-mono text-[#e0a82e]">{i + 1}</td>
                          <td className="py-2 pr-2 font-medium text-[#faf6ed]">{h.player_name}</td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-white">
                            {h.score}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-[#6fcf97]">
                            +{h.quiz_bonus}
                          </td>
                          <td className="py-2 pl-2 text-right font-mono text-[#9fb2c2]">
                            {h.room_code}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[#2f4558] bg-[#122230] p-5 lg:col-span-7">
              <div className="flex items-center gap-2 text-lg font-semibold text-[#faf6ed]">
                <BarChart3 className="h-5 w-5 text-[#7eb2ff]" />
                Fehlerquote pro Frage (anonyme Antwort-Logs)
              </div>
              <div className="mt-4 overflow-x-auto max-h-[540px] overflow-y-auto atlas-scroll">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#253748] text-[#9fb2c2]">
                      <th className="py-2 pr-2">ID</th>
                      <th className="py-2 pr-2">Stadt</th>
                      <th className="py-2 pr-2">Frage</th>
                      <th className="py-2 px-2 text-right">Antworten</th>
                      <th className="py-2 px-2 text-right">Falsch</th>
                      <th className="py-2 pl-2 text-right">Fehlerquote</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1f3040] tabular-nums">
                    {overview.questionStats.map((row) => (
                      <tr key={row.frage_id}>
                        <td className="py-2 pr-2 font-mono text-[#9fb2c2]">#{row.frage_id}</td>
                        <td className="py-2 pr-2 text-[#faf6ed]">
                          {CITY_BY_ID[row.city_id]?.name ?? row.city_id}
                        </td>
                        <td className="py-2 pr-2 text-[#c4d3df] max-w-[260px] truncate">
                          {row.frage}
                        </td>
                        <td className="py-2 px-2 text-right font-mono">{row.total_answers}</td>
                        <td className="py-2 px-2 text-right font-mono text-[#ef8a84]">
                          {row.wrong_answers}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono font-bold text-[#ffd87a]">
                          {row.error_rate}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
