import { CITY_TRIVIA_QUESTIONS } from '../../shared/triviaData';
import type { QuestionSeedInput } from './types';

export const SEED_CITY_META: Record<
  string,
  { quelle_url: string; stand_datum: string; volatil: number }
> = {
  // Städte mit zeitabhängigen/statistischen Kennzahlen (volatil = 1, teilweise älter als 12 Monate zur Admin-Prüfung)
  tokio: {
    quelle_url: 'https://de.wikipedia.org/wiki/Tokio',
    stand_datum: '2024-03-01',
    volatil: 1,
  },
  paris: {
    quelle_url: 'https://de.wikipedia.org/wiki/Paris',
    stand_datum: '2024-02-15',
    volatil: 1,
  },
  newyork: {
    quelle_url: 'https://de.wikipedia.org/wiki/New_York_City',
    stand_datum: '2024-04-10',
    volatil: 1,
  },
  singapur: {
    quelle_url: 'https://de.wikipedia.org/wiki/Singapur',
    stand_datum: '2024-05-01',
    volatil: 1,
  },
  dubai: {
    quelle_url: 'https://de.wikipedia.org/wiki/Dubai',
    stand_datum: '2024-06-01',
    volatil: 1,
  },
};

export const SEED_QUESTIONS: QuestionSeedInput[] = CITY_TRIVIA_QUESTIONS;
