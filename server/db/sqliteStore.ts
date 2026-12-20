import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  AdminStatsSummary,
  AntwortLogInput,
  CityFactPatch,
  CityFactRecord,
  CityFactRepo,
  DataStore,
  HighscoreInput,
  HighscoreRecord,
  HighscoreRepo,
  PartieRecord,
  QuestionPatch,
  QuestionRecord,
  QuestionRepo,
  QuestionSeedInput,
  QuestionStatsRow,
  QuizDifficulty,
  StatsRepo,
  isDateOlderThanMonths,
} from './types';

function createSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS city_fact (
      city_id TEXT PRIMARY KEY,
      fact TEXT NOT NULL,
      landmark TEXT NOT NULL,
      quelle_url TEXT NOT NULL DEFAULT '',
      stand_datum TEXT NOT NULL DEFAULT '2025-01-01',
      volatil INTEGER NOT NULL DEFAULT 0,
      aktiv INTEGER NOT NULL DEFAULT 1,
      geprueft INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS frage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      city_id TEXT NOT NULL,
      frage TEXT NOT NULL,
      antwort_a TEXT NOT NULL,
      antwort_b TEXT NOT NULL,
      antwort_c TEXT NOT NULL,
      richtig TEXT NOT NULL CHECK (richtig IN ('A', 'B', 'C')),
      funfact TEXT NOT NULL,
      quelle TEXT NOT NULL DEFAULT '',
      stand_datum TEXT NOT NULL DEFAULT '2025-01-01',
      schwierigkeit INTEGER NOT NULL CHECK (schwierigkeit IN (1, 2, 3)),
      aktiv INTEGER NOT NULL DEFAULT 1,
      pruefen_hinweis TEXT DEFAULT NULL,
      UNIQUE(city_id, frage)
    );

    CREATE INDEX IF NOT EXISTS idx_frage_city ON frage(city_id);

    CREATE TABLE IF NOT EXISTS partie (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      player_count INTEGER NOT NULL,
      rounds INTEGER NOT NULL,
      winner_name TEXT NOT NULL,
      quiz_enabled INTEGER NOT NULL DEFAULT 0,
      quiz_level TEXT DEFAULT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS highscore (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      partie_id TEXT NOT NULL,
      player_name TEXT NOT NULL,
      score INTEGER NOT NULL,
      quiz_bonus INTEGER NOT NULL DEFAULT 0,
      visited_count INTEGER NOT NULL,
      returned_home INTEGER NOT NULL DEFAULT 0,
      rank INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (partie_id) REFERENCES partie(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_highscore_score ON highscore(score DESC, created_at DESC);

    CREATE TABLE IF NOT EXISTS antwort_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      frage_id INTEGER NOT NULL,
      city_id TEXT NOT NULL,
      richtig_beantwortet INTEGER NOT NULL CHECK (richtig_beantwortet IN (0, 1)),
      dauer_ms INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_antwort_log_frage ON antwort_log(frage_id);
  `);
}

export function createSqliteDataStore(dbPath: string): DataStore {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  createSchema(db);

  // Prepared statements
  const stmtListFacts = db.prepare('SELECT * FROM city_fact ORDER BY city_id ASC');
  const stmtGetFact = db.prepare('SELECT * FROM city_fact WHERE city_id = ?');
  const stmtInsertFactSeed = db.prepare(`
    INSERT OR IGNORE INTO city_fact (
      city_id, fact, landmark, quelle_url, stand_datum, volatil, aktiv, geprueft
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtUpdateFact = db.prepare(`
    UPDATE city_fact
    SET fact = ?, landmark = ?, quelle_url = ?, stand_datum = ?, volatil = ?, aktiv = ?, geprueft = ?
    WHERE city_id = ?
  `);

  const stmtListQuestions = db.prepare('SELECT * FROM frage ORDER BY city_id ASC, schwierigkeit ASC, id ASC');
  const stmtListQuestionsByCity = db.prepare(
    'SELECT * FROM frage WHERE city_id = ? ORDER BY schwierigkeit ASC, id ASC'
  );
  const stmtGetQuestion = db.prepare('SELECT * FROM frage WHERE id = ?');
  const stmtListActiveCityLevel = db.prepare(
    'SELECT * FROM frage WHERE city_id = ? AND aktiv = 1 AND schwierigkeit <= ? ORDER BY id ASC'
  );
  const stmtListActiveLevel = db.prepare(
    'SELECT * FROM frage WHERE aktiv = 1 AND schwierigkeit <= ? ORDER BY id ASC'
  );
  const stmtInsertQuestionSeed = db.prepare(`
    INSERT OR IGNORE INTO frage (
      city_id, frage, antwort_a, antwort_b, antwort_c, richtig, funfact, quelle, stand_datum, schwierigkeit, aktiv, pruefen_hinweis
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtUpdateQuestion = db.prepare(`
    UPDATE frage
    SET frage = ?, antwort_a = ?, antwort_b = ?, antwort_c = ?, richtig = ?, funfact = ?,
        quelle = ?, stand_datum = ?, schwierigkeit = ?, aktiv = ?, pruefen_hinweis = ?
    WHERE id = ?
  `);
  const stmtListReviewQuestions = db.prepare(`
    SELECT * FROM frage
    WHERE aktiv = 0 OR (pruefen_hinweis IS NOT NULL AND TRIM(pruefen_hinweis) != '')
    ORDER BY id ASC
  `);

  const stmtInsertPartie = db.prepare(`
    INSERT OR IGNORE INTO partie (
      id, room_code, player_count, rounds, winner_name, quiz_enabled, quiz_level, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtInsertHighscore = db.prepare(`
    INSERT INTO highscore (
      partie_id, player_name, score, quiz_bonus, visited_count, returned_home, rank, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtTopHighscores = db.prepare(`
    SELECT h.*, p.room_code, p.quiz_enabled
    FROM highscore h
    JOIN partie p ON p.id = h.partie_id
    ORDER BY h.score DESC, h.returned_home DESC, h.visited_count DESC, h.created_at DESC
    LIMIT ?
  `);
  const stmtListParties = db.prepare('SELECT * FROM partie ORDER BY created_at DESC LIMIT ?');

  const stmtInsertAnswerLog = db.prepare(`
    INSERT INTO antwort_log (frage_id, city_id, richtig_beantwortet, dauer_ms, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const stmtQuestionStats = db.prepare(`
    SELECT
      f.id AS frage_id,
      f.city_id,
      f.frage,
      f.schwierigkeit,
      f.aktiv,
      COUNT(a.id) AS total_answers,
      COALESCE(SUM(CASE WHEN a.richtig_beantwortet = 0 THEN 1 ELSE 0 END), 0) AS wrong_answers
    FROM frage f
    LEFT JOIN antwort_log a ON a.frage_id = f.id
    GROUP BY f.id
    ORDER BY wrong_answers DESC, total_answers DESC, f.id ASC
  `);
  const stmtCountParties = db.prepare('SELECT COUNT(*) AS cnt FROM partie');
  const stmtAnswerAgg = db.prepare(`
    SELECT
      COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN richtig_beantwortet = 0 THEN 1 ELSE 0 END), 0) AS wrong
    FROM antwort_log
  `);
  const stmtCountUnverifiedFacts = db.prepare('SELECT COUNT(*) AS cnt FROM city_fact WHERE geprueft = 0');
  const stmtCountReviewQuestions = db.prepare(`
    SELECT COUNT(*) AS cnt FROM frage
    WHERE aktiv = 0 OR (pruefen_hinweis IS NOT NULL AND TRIM(pruefen_hinweis) != '')
  `);

  const stmtGetMeta = db.prepare('SELECT value FROM meta WHERE key = ?');
  const stmtSetMeta = db.prepare(
    'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );

  const cityFacts: CityFactRepo = {
    listAll: () => stmtListFacts.all() as CityFactRecord[],
    getByCityId: (cityId) => (stmtGetFact.get(cityId) as CityFactRecord | undefined) ?? null,
    upsertSeed: (fact) => {
      const info = stmtInsertFactSeed.run(
        fact.city_id,
        fact.fact,
        fact.landmark,
        fact.quelle_url,
        fact.stand_datum,
        fact.volatil,
        fact.aktiv,
        fact.geprueft
      );
      return info.changes > 0;
    },
    update: (cityId, patch: CityFactPatch) => {
      const existing = cityFacts.getByCityId(cityId);
      if (!existing) return null;
      const next: CityFactRecord = {
        ...existing,
        fact: patch.fact ?? existing.fact,
        landmark: patch.landmark ?? existing.landmark,
        quelle_url: patch.quelle_url ?? existing.quelle_url,
        stand_datum: patch.stand_datum ?? existing.stand_datum,
        volatil: patch.volatil !== undefined ? (patch.volatil ? 1 : 0) : existing.volatil,
        aktiv: patch.aktiv !== undefined ? (patch.aktiv ? 1 : 0) : existing.aktiv,
        geprueft: patch.geprueft !== undefined ? (patch.geprueft ? 1 : 0) : existing.geprueft,
      };
      stmtUpdateFact.run(
        next.fact,
        next.landmark,
        next.quelle_url,
        next.stand_datum,
        next.volatil,
        next.aktiv,
        next.geprueft,
        cityId
      );
      return next;
    },
    listOutdated: (referenceIsoDate?: string) => {
      const all = cityFacts.listAll();
      return all.filter((f) => f.volatil === 1 && isDateOlderThanMonths(f.stand_datum, 12, referenceIsoDate));
    },
  };

  const questions: QuestionRepo = {
    listAll: () => stmtListQuestions.all() as QuestionRecord[],
    listByCityId: (cityId) => stmtListQuestionsByCity.all(cityId) as QuestionRecord[],
    getById: (id) => (stmtGetQuestion.get(id) as QuestionRecord | undefined) ?? null,
    listActiveForCityAndLevel: (cityId, maxDifficulty: QuizDifficulty) =>
      stmtListActiveCityLevel.all(cityId, maxDifficulty) as QuestionRecord[],
    listActiveByMaxDifficulty: (maxDifficulty: QuizDifficulty) =>
      stmtListActiveLevel.all(maxDifficulty) as QuestionRecord[],
    insertSeed: (input: QuestionSeedInput) => {
      const info = stmtInsertQuestionSeed.run(
        input.city_id,
        input.frage,
        input.antwort_a,
        input.antwort_b,
        input.antwort_c,
        input.richtig,
        input.funfact,
        input.quelle,
        input.stand_datum,
        input.schwierigkeit,
        input.aktiv,
        input.pruefen_hinweis
      );
      return info.changes > 0;
    },
    update: (id: number, patch: QuestionPatch) => {
      const existing = questions.getById(id);
      if (!existing) return null;
      const next: QuestionRecord = {
        ...existing,
        frage: patch.frage ?? existing.frage,
        antwort_a: patch.antwort_a ?? existing.antwort_a,
        antwort_b: patch.antwort_b ?? existing.antwort_b,
        antwort_c: patch.antwort_c ?? existing.antwort_c,
        richtig: patch.richtig ?? existing.richtig,
        funfact: patch.funfact ?? existing.funfact,
        quelle: patch.quelle ?? existing.quelle,
        stand_datum: patch.stand_datum ?? existing.stand_datum,
        schwierigkeit: patch.schwierigkeit ?? existing.schwierigkeit,
        aktiv: patch.aktiv !== undefined ? (patch.aktiv ? 1 : 0) : existing.aktiv,
        pruefen_hinweis:
          patch.pruefen_hinweis !== undefined ? patch.pruefen_hinweis : existing.pruefen_hinweis,
      };
      stmtUpdateQuestion.run(
        next.frage,
        next.antwort_a,
        next.antwort_b,
        next.antwort_c,
        next.richtig,
        next.funfact,
        next.quelle,
        next.stand_datum,
        next.schwierigkeit,
        next.aktiv,
        next.pruefen_hinweis,
        id
      );
      return next;
    },
    listFlaggedForReview: () => stmtListReviewQuestions.all() as QuestionRecord[],
  };

  const insertMatchTx = db.transaction((partie: PartieRecord, scores: HighscoreInput[]) => {
    stmtInsertPartie.run(
      partie.id,
      partie.room_code,
      partie.player_count,
      partie.rounds,
      partie.winner_name,
      partie.quiz_enabled,
      partie.quiz_level,
      partie.created_at
    );
    for (const s of scores) {
      stmtInsertHighscore.run(
        partie.id,
        s.player_name,
        s.score,
        s.quiz_bonus,
        s.visited_count,
        s.returned_home,
        s.rank,
        partie.created_at
      );
    }
  });

  const highscores: HighscoreRepo = {
    recordMatch: (partie, scores) => insertMatchTx(partie, scores),
    topHighscores: (limit = 25) => stmtTopHighscores.all(limit) as HighscoreRecord[],
    listParties: (limit = 30) => stmtListParties.all(limit) as PartieRecord[],
  };

  const stats: StatsRepo = {
    logAnswer: (entry: AntwortLogInput) => {
      stmtInsertAnswerLog.run(
        entry.frage_id,
        entry.city_id,
        entry.richtig_beantwortet ? 1 : 0,
        entry.dauer_ms ?? null,
        new Date().toISOString()
      );
    },
    getQuestionErrorRates: () => {
      const rows = stmtQuestionStats.all() as Array<{
        frage_id: number;
        city_id: string;
        frage: string;
        schwierigkeit: QuizDifficulty;
        aktiv: number;
        total_answers: number;
        wrong_answers: number;
      }>;
      return rows.map((r) => ({
        ...r,
        error_rate:
          r.total_answers > 0 ? Math.round((r.wrong_answers / r.total_answers) * 1000) / 10 : 0,
      }));
    },
    getSummary: (referenceIsoDate?: string): AdminStatsSummary => {
      const partiesRow = stmtCountParties.get() as { cnt: number };
      const ansRow = stmtAnswerAgg.get() as { total: number; wrong: number };
      const unverifiedRow = stmtCountUnverifiedFacts.get() as { cnt: number };
      const reviewRow = stmtCountReviewQuestions.get() as { cnt: number };
      const outdatedCount = cityFacts.listOutdated(referenceIsoDate).length;
      return {
        total_games: partiesRow.cnt,
        total_answers: ansRow.total,
        overall_error_rate:
          ansRow.total > 0 ? Math.round((ansRow.wrong / ansRow.total) * 1000) / 10 : 0,
        unverified_facts: unverifiedRow.cnt,
        review_questions: reviewRow.cnt,
        outdated_facts: outdatedCount,
      };
    },
  };

  return {
    driver: 'sqlite',
    dbPath,
    cityFacts,
    questions,
    highscores,
    stats,
    getMeta: (key) => {
      const row = stmtGetMeta.get(key) as { value: string } | undefined;
      return row ? row.value : null;
    },
    setMeta: (key, value) => {
      stmtSetMeta.run(key, value);
    },
    close: () => {
      db.close();
    },
  };
}
