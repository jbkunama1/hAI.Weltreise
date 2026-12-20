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

export function createMemoryDataStore(): DataStore {
  const factsMap = new Map<string, CityFactRecord>();
  const questionList: QuestionRecord[] = [];
  const partiesMap = new Map<string, PartieRecord>();
  const highscoreList: HighscoreRecord[] = [];
  const answerLogs: Array<AntwortLogInput & { id: number; created_at: string }> = [];
  const metaMap = new Map<string, string>();

  let nextQuestionId = 1;
  let nextHighscoreId = 1;
  let nextAnswerLogId = 1;

  const cityFacts: CityFactRepo = {
    listAll: () =>
      Array.from(factsMap.values())
        .map((f) => ({ ...f }))
        .sort((a, b) => a.city_id.localeCompare(b.city_id)),
    getByCityId: (cityId) => {
      const found = factsMap.get(cityId);
      return found ? { ...found } : null;
    },
    upsertSeed: (fact) => {
      if (factsMap.has(fact.city_id)) return false;
      factsMap.set(fact.city_id, { ...fact });
      return true;
    },
    update: (cityId, patch: CityFactPatch) => {
      const existing = factsMap.get(cityId);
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
      factsMap.set(cityId, next);
      return { ...next };
    },
    listOutdated: (referenceIsoDate?: string) =>
      cityFacts
        .listAll()
        .filter((f) => f.volatil === 1 && isDateOlderThanMonths(f.stand_datum, 12, referenceIsoDate)),
  };

  const questions: QuestionRepo = {
    listAll: () =>
      questionList
        .map((q) => ({ ...q }))
        .sort((a, b) => a.city_id.localeCompare(b.city_id) || a.schwierigkeit - b.schwierigkeit || a.id - b.id),
    listByCityId: (cityId) =>
      questionList
        .filter((q) => q.city_id === cityId)
        .map((q) => ({ ...q }))
        .sort((a, b) => a.schwierigkeit - b.schwierigkeit || a.id - b.id),
    getById: (id) => {
      const found = questionList.find((q) => q.id === id);
      return found ? { ...found } : null;
    },
    listActiveForCityAndLevel: (cityId, maxDifficulty: QuizDifficulty) =>
      questionList
        .filter((q) => q.city_id === cityId && q.aktiv === 1 && q.schwierigkeit <= maxDifficulty)
        .map((q) => ({ ...q })),
    listActiveByMaxDifficulty: (maxDifficulty: QuizDifficulty) =>
      questionList
        .filter((q) => q.aktiv === 1 && q.schwierigkeit <= maxDifficulty)
        .map((q) => ({ ...q })),
    insertSeed: (input: QuestionSeedInput) => {
      const dup = questionList.some(
        (q) => q.city_id === input.city_id && q.frage === input.frage
      );
      if (dup) return false;
      questionList.push({
        id: nextQuestionId++,
        ...input,
      });
      return true;
    },
    update: (id, patch: QuestionPatch) => {
      const idx = questionList.findIndex((q) => q.id === id);
      if (idx === -1) return null;
      const existing = questionList[idx];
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
      questionList[idx] = next;
      return { ...next };
    },
    listFlaggedForReview: () =>
      questionList
        .filter((q) => q.aktiv === 0 || Boolean(q.pruefen_hinweis && q.pruefen_hinweis.trim()))
        .map((q) => ({ ...q })),
  };

  const highscores: HighscoreRepo = {
    recordMatch: (partie: PartieRecord, scores: HighscoreInput[]) => {
      if (!partiesMap.has(partie.id)) {
        partiesMap.set(partie.id, { ...partie });
      }
      for (const s of scores) {
        highscoreList.push({
          id: nextHighscoreId++,
          partie_id: partie.id,
          room_code: partie.room_code,
          quiz_enabled: partie.quiz_enabled,
          created_at: partie.created_at,
          ...s,
        });
      }
    },
    topHighscores: (limit = 25) =>
      [...highscoreList]
        .sort(
          (a, b) =>
            b.score - a.score ||
            b.returned_home - a.returned_home ||
            b.visited_count - a.visited_count ||
            b.created_at.localeCompare(a.created_at)
        )
        .slice(0, limit),
    listParties: (limit = 30) =>
      Array.from(partiesMap.values())
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, limit),
  };

  const stats: StatsRepo = {
    logAnswer: (entry: AntwortLogInput) => {
      answerLogs.push({
        id: nextAnswerLogId++,
        ...entry,
        created_at: new Date().toISOString(),
      });
    },
    getQuestionErrorRates: (): QuestionStatsRow[] => {
      const counts = new Map<number, { total: number; wrong: number }>();
      for (const log of answerLogs) {
        const curr = counts.get(log.frage_id) ?? { total: 0, wrong: 0 };
        curr.total += 1;
        if (!log.richtig_beantwortet) curr.wrong += 1;
        counts.set(log.frage_id, curr);
      }
      return questionList
        .map((q) => {
          const agg = counts.get(q.id) ?? { total: 0, wrong: 0 };
          return {
            frage_id: q.id,
            city_id: q.city_id,
            frage: q.frage,
            schwierigkeit: q.schwierigkeit,
            aktiv: q.aktiv,
            total_answers: agg.total,
            wrong_answers: agg.wrong,
            error_rate: agg.total > 0 ? Math.round((agg.wrong / agg.total) * 1000) / 10 : 0,
          };
        })
        .sort((a, b) => b.wrong_answers - a.wrong_answers || b.total_answers - a.total_answers || a.frage_id - b.frage_id);
    },
    getSummary: (referenceIsoDate?: string): AdminStatsSummary => {
      const total = answerLogs.length;
      const wrong = answerLogs.filter((l) => !l.richtig_beantwortet).length;
      return {
        total_games: partiesMap.size,
        total_answers: total,
        overall_error_rate: total > 0 ? Math.round((wrong / total) * 1000) / 10 : 0,
        unverified_facts: cityFacts.listAll().filter((f) => f.geprueft === 0).length,
        review_questions: questions.listFlaggedForReview().length,
        outdated_facts: cityFacts.listOutdated(referenceIsoDate).length,
      };
    },
  };

  return {
    driver: 'memory',
    dbPath: null,
    cityFacts,
    questions,
    highscores,
    stats,
    getMeta: (key) => metaMap.get(key) ?? null,
    setMeta: (key, value) => {
      metaMap.set(key, value);
    },
    close: () => {},
  };
}
