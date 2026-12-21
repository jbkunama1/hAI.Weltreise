import { z } from 'zod';

export const MAX_ROOMS = 20;
export const MAX_PLAYER_NAME_LENGTH = 16;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const RESERVED_EXACT_NAMES = new Set([
  'admin',
  'administrator',
  'moderator',
  'mod',
  'system',
  'server',
  'support',
  'root',
  'bot',
  'host',
]);

// Eindeutige Schimpf-, Hass- und Missbrauchsbegriffe (DE & EN, normalisiert)
const BLOCKED_EXACT_WORDS = new Set([
  'arsch',
  'arschloch',
  'asshole',
  'bitch',
  'bastard',
  'cunt',
  'depp',
  'dick',
  'dummkopf',
  'fick',
  'ficken',
  'fotze',
  'fuck',
  'fucker',
  'fucking',
  'hitler',
  'hure',
  'hurensohn',
  'idiot',
  'kacke',
  'miststueck',
  'motherfucker',
  'nazi',
  'neger',
  'nigga',
  'nigger',
  'penis',
  'pimmel',
  'pisse',
  'porno',
  'schlampe',
  'scheisse',
  'schwanz',
  'schwuchtel',
  'shit',
  'slut',
  'spast',
  'spasti',
  'trottel',
  'vagina',
  'verpiss',
  'wichser',
  'whore',
  'wixxer',
]);

const BLOCKED_SUBSTRINGS = [
  'arschloch',
  'asshole',
  'ficken',
  'fotze',
  'hitler',
  'hurensohn',
  'motherfucker',
  'nigger',
  'nigga',
  'schlampe',
  'schwuchtel',
  'wichser',
  'wixxer',
  'fuck',
  'cunt',
  'nazi',
];

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeForBlocklist(value: string): string {
  return value
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's');
}

export function isBlockedPlayerName(name: string): boolean {
  const normalized = normalizeForBlocklist(name);
  const compact = normalized.replace(/[^a-z]/g, '');
  if (!compact) return false;

  if (RESERVED_EXACT_NAMES.has(compact)) {
    return true;
  }

  const tokens = normalized.split(/[^a-z]+/).filter(Boolean);
  for (const token of tokens) {
    if (BLOCKED_EXACT_WORDS.has(token)) {
      return true;
    }
  }

  for (const sub of BLOCKED_SUBSTRINGS) {
    if (compact.includes(sub)) {
      return true;
    }
  }

  return false;
}

export function validatePlayerName(
  raw: unknown
): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Bitte gib einen Spielernamen ein.' };
  }

  // Steuerzeichen und unsichtbare Formatierungszeichen entfernen, Leerzeichen normalisieren
  const stripped = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped) {
    return { ok: false, error: 'Bitte gib einen Spielernamen ein.' };
  }

  if (/[<>`\\]/.test(stripped)) {
    return {
      ok: false,
      error: 'Bitte verwende keine Sonderzeichen wie <, >, \\ oder ` im Namen.',
    };
  }

  if (stripped.length > MAX_PLAYER_NAME_LENGTH) {
    return {
      ok: false,
      error: `Der Spielername darf maximal ${MAX_PLAYER_NAME_LENGTH} Zeichen lang sein.`,
    };
  }

  if (isBlockedPlayerName(stripped)) {
    return {
      ok: false,
      error: 'Dieser Spielername ist nicht zulässig. Bitte wähle einen anderen Namen.',
    };
  }

  return { ok: true, name: stripped };
}

export function parseAllowedOrigins(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
}

export function isOriginAllowed(
  origin: string | undefined,
  hostHeader: string | undefined,
  allowedOriginEnv: string | undefined = process.env.ALLOWED_ORIGIN,
  appUrlEnv: string | undefined = process.env.APP_URL
): boolean {
  // Anfragen ohne Origin-Header (z. B. Healthchecks, CLI/Server-Calls) bleiben erlaubt
  if (!origin) return true;

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  const originExact = parsedOrigin.origin.toLowerCase();
  const originHost = parsedOrigin.host.toLowerCase();
  const originHostname = parsedOrigin.hostname.toLowerCase();

  const configured = parseAllowedOrigins(allowedOriginEnv);
  if (configured.length > 0) {
    for (const entry of configured) {
      if (entry === '*') return true;
      if (entry === originExact || entry === originHost || entry === originHostname) {
        return true;
      }
    }
    if (appUrlEnv) {
      try {
        const appOrigin = new URL(appUrlEnv).origin.toLowerCase();
        if (originExact === appOrigin) return true;
      } catch {
        // Ignore invalid APP_URL
      }
    }
    return false;
  }

  // Fallback ohne gesetzte ALLOWED_ORIGIN (z. B. lokaler Dev-Betrieb / Preview)
  if (hostHeader && originHost === hostHeader.toLowerCase()) return true;
  if (originHostname === 'localhost' || originHostname === '127.0.0.1') return true;
  if (originHostname.endsWith('.run.app')) return true;

  if (appUrlEnv) {
    try {
      const appHost = new URL(appUrlEnv).host.toLowerCase();
      if (originHost === appHost) return true;
    } catch {
      // Ignore invalid APP_URL
    }
  }

  return false;
}

export function isTrustProxyEnabled(trustProxyEnv: unknown = process.env.TRUST_PROXY): boolean {
  if (
    trustProxyEnv === undefined ||
    trustProxyEnv === null ||
    trustProxyEnv === '' ||
    trustProxyEnv === 'false' ||
    trustProxyEnv === '0'
  ) {
    return false;
  }
  return true;
}

export function getClientIpFromHeaders(
  headers: Record<string, string | string[] | undefined>,
  fallbackAddress?: string,
  trustProxy: unknown = process.env.TRUST_PROXY
): string {
  if (isTrustProxyEnabled(trustProxy)) {
    const cfIp = headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) {
      return cfIp.split(',')[0].trim();
    }
    const forwarded = headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    if (Array.isArray(forwarded) && forwarded.length > 0 && forwarded[0]) {
      return forwarded[0].split(',')[0].trim();
    }
  }
  return fallbackAddress || 'unknown';
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  consume(
    key: string,
    maxRequests: number,
    windowMs: number
  ): { allowed: boolean; retryAfterSec: number } {
    const now = this.now();
    const cutoff = now - windowMs;

    if (this.buckets.size > 1000) {
      for (const [k, timestamps] of this.buckets.entries()) {
        const active = timestamps.filter((t) => t > cutoff);
        if (active.length === 0) {
          this.buckets.delete(k);
        } else {
          this.buckets.set(k, active);
        }
      }
    }

    const existing = this.buckets.get(key) ?? [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      this.buckets.set(key, recent);
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      return { allowed: false, retryAfterSec };
    }

    recent.push(now);
    this.buckets.set(key, recent);
    return { allowed: true, retryAfterSec: 0 };
  }
}

// --- Zod-Validierungsschemas für Socket.IO & HTTP-Endpunkte ---

export const roomSettingsPatchSchema = z.object({
  cardsPerRegion: z.union([z.literal(2), z.literal(3)]).optional(),
  startingTickets: z.number().int().min(1).max(6).optional(),
  inactivityMode: z.enum(['bot', 'skip']).optional(),
  quizEnabled: z.boolean().optional(),
  quizLevel: z.enum(['einsteiger', 'kenner', 'profi']).optional(),
  demoMode: z.boolean().optional(),
});

export const roomCreateArgsSchema = roomSettingsPatchSchema.optional().nullable();

export const roomJoinSchema = z.object({
  code: z.string().trim().min(1).max(16),
  name: z.string().max(64).optional(),
  color: z.string().max(32).optional(),
  sessionToken: z.string().max(128).optional(),
});

export const addBotSchema = z.object({
  name: z.string().max(64).optional(),
  botDifficulty: z.enum(['leicht', 'mittel', 'taktisch']),
  color: z.string().max(32).optional(),
});

export const removePlayerSchema = z.object({
  slotId: z.string().trim().min(1).max(64),
});

export const quizAnswerSchema = z.object({
  quizId: z.string().trim().min(1).max(40),
  option: z.enum(['A', 'B', 'C']),
});

const idString = z.string().trim().min(1).max(40);

export const clientActionSchema = z.preprocess(
  (raw) => {
    if (!raw || typeof raw !== 'object') return raw;
    const obj = raw as Record<string, unknown>;
    const payload =
      obj.payload && typeof obj.payload === 'object'
        ? (obj.payload as Record<string, unknown>)
        : obj;
    return { ...payload, type: obj.type };
  },
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('ROLL') }),
    z.object({ type: z.literal('END_TURN') }),
    z.object({
      type: z.literal('MOVE'),
      path: z.array(idString).min(2).max(10),
    }),
    z.object({
      type: z.literal('FLY'),
      cityId: idString,
    }),
    z.object({
      type: z.literal('PLAY_BLITZBESUCH'),
      targetPlayerId: idString,
    }),
    z.object({
      type: z.literal('PLAY_EINLADUNG'),
      targetPlayerId: idString,
    }),
    z.object({
      type: z.literal('PLAY_ZIELWECHSEL'),
      cityId: idString,
    }),
  ])
);

export function isValidIsoDate(raw: string): boolean {
  if (!ISO_DATE_RE.test(raw)) return false;
  const parsed = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(raw);
}

function isValidHttpUrlOrEmpty(raw: string): boolean {
  if (raw === '') return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const binaryFlagSchema = z
  .union([z.literal(0), z.literal(1), z.boolean()])
  .transform((v): 0 | 1 => (v === 1 || v === true ? 1 : 0));

const isoDateFieldSchema = z
  .string()
  .trim()
  .refine((v) => isValidIsoDate(v), {
    message: 'Stand-Datum muss Format YYYY-MM-DD haben.',
  });

export const cityFactPatchSchema = z.object({
  fact: z
    .string()
    .trim()
    .min(1, 'Faktentext darf nicht leer sein.')
    .max(600, 'Faktentext darf maximal 600 Zeichen lang sein.')
    .optional(),
  landmark: z
    .string()
    .trim()
    .min(1, 'Wahrzeichen darf nicht leer sein.')
    .max(200, 'Wahrzeichen darf maximal 200 Zeichen lang sein.')
    .optional(),
  quelle_url: z
    .string()
    .trim()
    .max(400, 'Quellen-URL darf maximal 400 Zeichen lang sein.')
    .refine((v) => isValidHttpUrlOrEmpty(v), {
      message: 'Quellen-URL muss mit http:// oder https:// beginnen.',
    })
    .optional(),
  stand_datum: isoDateFieldSchema.optional(),
  volatil: binaryFlagSchema.optional(),
  aktiv: binaryFlagSchema.optional(),
  geprueft: binaryFlagSchema.optional(),
});

export const questionPatchSchema = z.object({
  frage: z.string().trim().min(1).max(400).optional(),
  antwort_a: z.string().trim().min(1).max(400).optional(),
  antwort_b: z.string().trim().min(1).max(400).optional(),
  antwort_c: z.string().trim().min(1).max(400).optional(),
  funfact: z.string().trim().min(1).max(400).optional(),
  quelle: z.string().trim().max(250).optional(),
  stand_datum: isoDateFieldSchema.optional(),
  richtig: z.enum(['A', 'B', 'C']).optional(),
  schwierigkeit: z
    .union([z.literal(1), z.literal(2), z.literal(3)])
    .optional(),
  aktiv: binaryFlagSchema.optional(),
  pruefen_hinweis: z
    .union([
      z.null(),
      z.string().transform((s) => {
        const trimmed = s.trim().slice(0, 200);
        return trimmed || null;
      }),
    ])
    .optional(),
});
