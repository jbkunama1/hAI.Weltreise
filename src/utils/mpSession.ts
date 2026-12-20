export interface StoredMpSession {
  code: string;
  sessionToken: string;
  role: 'host' | 'player';
  playerName?: string;
  colorId?: string;
}

const HOST_SESSION_KEY = 'globetrotter_mp_host_v1';
const PLAYER_TAB_KEY = 'globetrotter_mp_player_tab_v1';
const PLAYER_FALLBACK_KEY = 'globetrotter_mp_player_v1';

function readFrom(storage: Storage, key: string): StoredMpSession | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredMpSession>;
    if (
      typeof parsed.code !== 'string' ||
      typeof parsed.sessionToken !== 'string' ||
      (parsed.role !== 'host' && parsed.role !== 'player')
    ) {
      return null;
    }
    return {
      code: parsed.code.toUpperCase(),
      sessionToken: parsed.sessionToken,
      role: parsed.role,
      playerName: typeof parsed.playerName === 'string' ? parsed.playerName : undefined,
      colorId: typeof parsed.colorId === 'string' ? parsed.colorId : undefined,
    };
  } catch {
    return null;
  }
}

function writeTo(storage: Storage, key: string, value: StoredMpSession): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function removeFrom(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function loadHostSession(): StoredMpSession | null {
  return readFrom(window.sessionStorage, HOST_SESSION_KEY) ?? readFrom(window.localStorage, HOST_SESSION_KEY);
}

export function saveHostSession(session: StoredMpSession): void {
  writeTo(window.sessionStorage, HOST_SESSION_KEY, session);
  writeTo(window.localStorage, HOST_SESSION_KEY, session);
}

export function clearHostSession(): void {
  removeFrom(window.sessionStorage, HOST_SESSION_KEY);
  removeFrom(window.localStorage, HOST_SESSION_KEY);
}

export function loadPlayerSession(preferredCode?: string | null): StoredMpSession | null {
  const fromTab = readFrom(window.sessionStorage, PLAYER_TAB_KEY);
  if (fromTab && (!preferredCode || fromTab.code === preferredCode.toUpperCase())) {
    return fromTab;
  }
  const fromLocal = readFrom(window.localStorage, PLAYER_FALLBACK_KEY);
  if (fromLocal && (!preferredCode || fromLocal.code === preferredCode.toUpperCase())) {
    return fromLocal;
  }
  return fromTab ?? fromLocal;
}

export function savePlayerSession(session: StoredMpSession): void {
  writeTo(window.sessionStorage, PLAYER_TAB_KEY, session);
  writeTo(window.localStorage, PLAYER_FALLBACK_KEY, session);
}

export function clearPlayerSession(): void {
  const current = readFrom(window.sessionStorage, PLAYER_TAB_KEY);
  removeFrom(window.sessionStorage, PLAYER_TAB_KEY);
  const local = readFrom(window.localStorage, PLAYER_FALLBACK_KEY);
  if (!current || (local && local.sessionToken === current.sessionToken)) {
    removeFrom(window.localStorage, PLAYER_FALLBACK_KEY);
  }
}
