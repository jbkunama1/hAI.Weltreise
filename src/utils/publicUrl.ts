import { useEffect, useState } from 'react';
import { normalizePublicBaseUrl } from '../../shared/multiplayer';

/**
 * Konfigurierbare Basis-URL für Beitrittslinks und QR-Codes.
 * Priorität:
 * 1. Server-Umgebungsvariable PUBLIC_URL oder APP_URL (über /api/config, zur Laufzeit änderbar)
 * 2. Build-/Vite-Umgebungsvariable VITE_PUBLIC_URL
 * 3. Aktuelle Browser-Origin (window.location.origin) als Fallback
 */
export const DEFAULT_PUBLIC_URL = normalizePublicBaseUrl(
  import.meta.env.VITE_PUBLIC_URL ?? ''
);

let cachedServerPublicUrl: string | null = null;
let inflightConfigPromise: Promise<string> | null = null;

async function fetchServerPublicUrl(): Promise<string> {
  if (cachedServerPublicUrl !== null) {
    return cachedServerPublicUrl;
  }
  if (!inflightConfigPromise) {
    inflightConfigPromise = fetch('/api/config')
      .then(async (res) => {
        if (!res.ok) return '';
        const data = (await res.json()) as { publicUrl?: unknown };
        const normalized = normalizePublicBaseUrl(data?.publicUrl);
        cachedServerPublicUrl = normalized;
        return normalized;
      })
      .catch(() => '')
      .finally(() => {
        inflightConfigPromise = null;
      });
  }
  return inflightConfigPromise;
}

export function getInitialPublicBaseUrl(): string {
  if (cachedServerPublicUrl) return cachedServerPublicUrl;
  if (DEFAULT_PUBLIC_URL) return DEFAULT_PUBLIC_URL;
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function usePublicBaseUrl(): string {
  const [baseUrl, setBaseUrl] = useState<string>(getInitialPublicBaseUrl);

  useEffect(() => {
    let active = true;
    fetchServerPublicUrl().then((serverUrl) => {
      if (!active || !serverUrl) return;
      setBaseUrl(serverUrl);
    });
    return () => {
      active = false;
    };
  }, []);

  return baseUrl;
}
