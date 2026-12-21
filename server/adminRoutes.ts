import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import { normalizePublicBaseUrl } from '../shared/multiplayer';
import type { CityFactPatch, DataStore, QuestionPatch } from './db';
import {
  cityFactPatchSchema,
  getClientIpFromHeaders,
  isValidIsoDate,
  questionPatchSchema,
} from './security';

export interface AdminRouterOptions {
  getAdminToken?: () => string | undefined;
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function createApiRouter(store: DataStore, options?: AdminRouterOptions) {
  const router = express.Router();
  const getExpectedToken = options?.getAdminToken ?? (() => process.env.ADMIN_TOKEN);

  // In-Memory-Rate-Limiter gegen Token-Brute-Force
  const failedAttempts = new Map<string, { count: number; resetAt: number }>();
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [ip, bucket] of failedAttempts.entries()) {
      if (bucket.resetAt <= now) {
        failedAttempts.delete(ip);
      }
    }
    if (failedAttempts.size > 10000) {
      failedAttempts.clear();
    }
  }, 5 * 60 * 1000);
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    const expected = getExpectedToken()?.trim();
    if (!expected) {
      res.status(503).json({
        error: 'ADMIN_TOKEN ist auf dem Server nicht konfiguriert.',
      });
      return;
    }

    if (failedAttempts.size > 10000) {
      failedAttempts.clear();
    }
    const ip = getClientIpFromHeaders(req.headers as Record<string, string | string[] | undefined>, req.ip) || 'unknown';
    const now = Date.now();
    const bucket = failedAttempts.get(ip);
    if (bucket && bucket.resetAt > now && bucket.count >= 25) {
      res.status(429).json({
        error: 'Zu viele fehlgeschlagene Anmeldeversuche. Bitte später erneut versuchen.',
      });
      return;
    }

    const authHeader = req.headers.authorization;
    const match = typeof authHeader === 'string' ? /^Bearer\s+(.+)$/i.exec(authHeader) : null;
    const provided = match?.[1]?.trim();

    if (
      !provided ||
      !crypto.timingSafeEqual(sha256Digest(provided), sha256Digest(expected))
    ) {
      const nextBucket =
        bucket && bucket.resetAt > now
          ? { count: bucket.count + 1, resetAt: bucket.resetAt }
          : { count: 1, resetAt: now + 10 * 60 * 1000 };
      failedAttempts.set(ip, nextBucket);
      res.status(401).json({ error: 'Ungültiger oder fehlender Admin-Token.' });
      return;
    }

    failedAttempts.delete(ip);
    next();
  };

  // Öffentliche Laufzeit-Konfiguration (z. B. konfigurierbare Beitritts-URL für QR-Codes)
  router.get('/config', (_req, res) => {
    const publicUrl = normalizePublicBaseUrl(process.env.PUBLIC_URL || process.env.APP_URL);
    res.json({ publicUrl });
  });

  // Öffentliche Hall of Fame (Highscores ohne sensible Daten)
  router.get('/highscores', (_req, res) => {
    res.json({
      highscores: store.highscores.topHighscores(20),
    });
  });

  // Geschützte Admin-Endpunkte
  router.get('/admin/overview', requireAdmin, (req, res) => {
    const rawRef = typeof req.query.refDate === 'string' ? req.query.refDate.trim() : '';
    const refDate = rawRef && isValidIsoDate(rawRef) ? rawRef : undefined;

    res.json({
      driver: store.driver,
      dbPath: store.dbPath,
      summary: store.stats.getSummary(refDate),
      facts: store.cityFacts.listAll(),
      questions: store.questions.listAll(),
      reviewQuestions: store.questions.listFlaggedForReview(),
      outdatedFacts: store.cityFacts.listOutdated(refDate),
      questionStats: store.stats.getQuestionErrorRates(),
      highscores: store.highscores.topHighscores(50),
      parties: store.highscores.listParties(30),
    });
  });

  router.patch('/admin/facts/:cityId', requireAdmin, (req, res) => {
    const cityId = String(req.params.cityId || '').trim();
    const existing = store.cityFacts.getByCityId(cityId);
    if (!existing) {
      res.status(404).json({ error: 'Stadt nicht gefunden.' });
      return;
    }

    const parsed = cityFactPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({ error: firstIssue?.message || 'Ungültiger Anfragekörper.' });
      return;
    }

    const patch: CityFactPatch = parsed.data;
    const updated = store.cityFacts.update(cityId, patch);
    res.json({ fact: updated });
  });

  router.patch('/admin/questions/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Ungültige Fragen-ID.' });
      return;
    }
    const existing = store.questions.getById(id);
    if (!existing) {
      res.status(404).json({ error: 'Frage nicht gefunden.' });
      return;
    }

    const parsed = questionPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({ error: firstIssue?.message || 'Ungültiger Anfragekörper.' });
      return;
    }

    const patch: QuestionPatch = parsed.data;
    const updated = store.questions.update(id, patch);
    res.json({ question: updated });
  });

  return router;
}
