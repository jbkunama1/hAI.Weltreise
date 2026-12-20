import { pathToFileURL } from 'node:url';
import { CITIES } from '../../shared/engine';
import { createDataStore, type DataStore } from './index';
import { SEED_CITY_META, SEED_QUESTIONS } from './seedData';

export interface SeedResult {
  factsInserted: number;
  factsTotal: number;
  questionsInserted: number;
  questionsTotal: number;
}

export function seedDatabase(store: DataStore): SeedResult {
  let factsInserted = 0;
  for (const city of CITIES) {
    const meta = SEED_CITY_META[city.id] ?? {
      quelle_url: '',
      stand_datum: '2025-01-01',
      volatil: 0,
    };
    const inserted = store.cityFacts.upsertSeed({
      city_id: city.id,
      fact: city.fact,
      landmark: city.landmark,
      quelle_url: meta.quelle_url,
      stand_datum: meta.stand_datum,
      volatil: meta.volatil,
      aktiv: 1,
      geprueft: 0,
    });
    if (inserted) factsInserted += 1;
  }

  let questionsInserted = 0;
  for (const q of SEED_QUESTIONS) {
    const inserted = store.questions.insertSeed(q);
    if (inserted) questionsInserted += 1;
  }

  store.setMeta('seed_version', '1');
  store.setMeta('last_seeded_at', new Date().toISOString());

  return {
    factsInserted,
    factsTotal: store.cityFacts.listAll().length,
    questionsInserted,
    questionsTotal: store.questions.listAll().length,
  };
}

export function ensureSeeded(store: DataStore): void {
  if (!store.getMeta('seed_version')) {
    seedDatabase(store);
  }
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const store = createDataStore();
  try {
    const result = seedDatabase(store);
    console.log(
      `Seed abgeschlossen (${store.driver}${store.dbPath ? ` · ${store.dbPath}` : ''}): ` +
        `${result.factsInserted} neue Fakten (gesamt ${result.factsTotal}), ` +
        `${result.questionsInserted} neue Fragen (gesamt ${result.questionsTotal}).`
    );
  } finally {
    store.close();
  }
}
