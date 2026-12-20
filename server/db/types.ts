export type AnswerOption = 'A' | 'B' | 'C';
export type QuizDifficulty = 1 | 2 | 3;

export interface CityFactRecord {
  city_id: string;
  fact: string;
  landmark: string;
  quelle_url: string;
  stand_datum: string; // ISO-Datum YYYY-MM-DD
  volatil: number; // 0 | 1
  aktiv: number; // 0 | 1
  geprueft: number; // 0 | 1
}

export interface CityFactPatch {
  fact?: string;
  landmark?: string;
  quelle_url?: string;
  stand_datum?: string;
  volatil?: number;
  aktiv?: number;
  geprueft?: number;
}

export interface QuestionRecord {
  id: number;
  city_id: string;
  frage: string;
  antwort_a: string;
  antwort_b: string;
  antwort_c: string;
  richtig: AnswerOption;
  funfact: string;
  quelle: string;
  stand_datum: string;
  schwierigkeit: QuizDifficulty;
  aktiv: number; // 0 | 1
  pruefen_hinweis: string | null;
}

export interface QuestionSeedInput {
  city_id: string;
  frage: string;
  antwort_a: string;
  antwort_b: string;
  antwort_c: string;
  richtig: AnswerOption;
  funfact: string;
  quelle: string;
  stand_datum: string;
  schwierigkeit: QuizDifficulty;
  aktiv: number;
  pruefen_hinweis: string | null;
}

export interface QuestionPatch {
  frage?: string;
  antwort_a?: string;
  antwort_b?: string;
  antwort_c?: string;
  richtig?: AnswerOption;
  funfact?: string;
  quelle?: string;
  stand_datum?: string;
  schwierigkeit?: QuizDifficulty;
  aktiv?: number;
  pruefen_hinweis?: string | null;
}

export interface PartieRecord {
  id: string;
  room_code: string;
  player_count: number;
  rounds: number;
  winner_name: string;
  quiz_enabled: number; // 0 | 1
  quiz_level: string | null;
  created_at: string;
}

export interface HighscoreInput {
  player_name: string;
  score: number;
  quiz_bonus: number;
  visited_count: number;
  returned_home: number;
  rank: number;
}

export interface HighscoreRecord extends HighscoreInput {
  id: number;
  partie_id: string;
  room_code: string;
  quiz_enabled: number;
  created_at: string;
}

export interface AntwortLogInput {
  frage_id: number;
  city_id: string;
  richtig_beantwortet: boolean;
  dauer_ms: number | null;
}

export interface QuestionStatsRow {
  frage_id: number;
  city_id: string;
  frage: string;
  schwierigkeit: QuizDifficulty;
  aktiv: number;
  total_answers: number;
  wrong_answers: number;
  error_rate: number; // 0..100 Prozent
}

export interface AdminStatsSummary {
  total_games: number;
  total_answers: number;
  overall_error_rate: number;
  unverified_facts: number;
  review_questions: number;
  outdated_facts: number;
}

export interface CityFactRepo {
  listAll(): CityFactRecord[];
  getByCityId(cityId: string): CityFactRecord | null;
  upsertSeed(fact: CityFactRecord): boolean; // true wenn neu eingefügt
  update(cityId: string, patch: CityFactPatch): CityFactRecord | null;
  listOutdated(referenceIsoDate?: string): CityFactRecord[];
}

export interface QuestionRepo {
  listAll(): QuestionRecord[];
  listByCityId(cityId: string): QuestionRecord[];
  getById(id: number): QuestionRecord | null;
  listActiveForCityAndLevel(cityId: string, maxDifficulty: QuizDifficulty): QuestionRecord[];
  listActiveByMaxDifficulty(maxDifficulty: QuizDifficulty): QuestionRecord[];
  insertSeed(input: QuestionSeedInput): boolean; // true wenn neu eingefügt
  update(id: number, patch: QuestionPatch): QuestionRecord | null;
  listFlaggedForReview(): QuestionRecord[];
}

export interface HighscoreRepo {
  recordMatch(partie: PartieRecord, scores: HighscoreInput[]): void;
  topHighscores(limit?: number): HighscoreRecord[];
  listParties(limit?: number): PartieRecord[];
}

export interface StatsRepo {
  logAnswer(entry: AntwortLogInput): void;
  getQuestionErrorRates(): QuestionStatsRow[];
  getSummary(referenceIsoDate?: string): AdminStatsSummary;
}

export interface DataStore {
  readonly driver: 'sqlite' | 'memory';
  readonly dbPath: string | null;
  readonly cityFacts: CityFactRepo;
  readonly questions: QuestionRepo;
  readonly highscores: HighscoreRepo;
  readonly stats: StatsRepo;
  getMeta(key: string): string | null;
  setMeta(key: string, value: string): void;
  close(): void;
}

export function isDateOlderThanMonths(isoDate: string, months: number, referenceIso?: string): boolean {
  const ref = referenceIso ? new Date(referenceIso) : new Date();
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime()) || Number.isNaN(ref.getTime())) return false;
  const cutoff = new Date(ref.getTime());
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  return parsed < cutoff;
}
