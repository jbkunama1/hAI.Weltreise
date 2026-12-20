import { Region } from '../types/game';

export const GAME_ASSETS = {
  heroCompass: '/src/assets/images/weltreise_hero_compass_1797777665976.jpg',
  regions: {
    red: '/src/assets/images/region_north_postcard_1797777666305.jpg',
    green: '/src/assets/images/region_central_postcard_1797777666689.jpg',
    orange: '/src/assets/images/region_south_postcard_1797777666798.jpg',
  } satisfies Record<Region, string>,
};

export const REGION_META: Record<
  Region,
  {
    label: string;
    subtitle: string;
    hex: string;
    softBg: string;
    border: string;
    badgeText: string;
    fallbackGradient: string;
  }
> = {
  red: {
    label: 'Rot',
    subtitle: 'Nordhalbkugel',
    hex: '#c83e37',
    softBg: 'rgba(200, 62, 55, 0.16)',
    border: 'rgba(200, 62, 55, 0.5)',
    badgeText: '#ffd4d1',
    fallbackGradient: 'linear-gradient(135deg, #4b1d24 0%, #8f312c 55%, #c85c47 100%)',
  },
  green: {
    label: 'Grün',
    subtitle: 'Mitte & Tropen',
    hex: '#2e7d5b',
    softBg: 'rgba(46, 125, 91, 0.16)',
    border: 'rgba(46, 125, 91, 0.52)',
    badgeText: '#ccf2df',
    fallbackGradient: 'linear-gradient(135deg, #16372c 0%, #246348 55%, #499672 100%)',
  },
  orange: {
    label: 'Orange',
    subtitle: 'Südhalbkugel',
    hex: '#d97724',
    softBg: 'rgba(217, 119, 36, 0.17)',
    border: 'rgba(217, 119, 36, 0.52)',
    badgeText: '#ffe2c2',
    fallbackGradient: 'linear-gradient(135deg, #4a2812 0%, #9a4f1b 55%, #d98838 100%)',
  },
};

export const ACTION_CARD_META = {
  besuch: {
    title: 'Besuch',
    shortDesc: 'Springe direkt in die Stadt eines Mitspielers.',
    fullDesc:
      'Setze deine Spielfigur ohne Würfelwurf direkt in die Stadt eines gewählten Mitspielers. Triffst du dort ein eigenes Reiseziel, gilt es sofort als besucht.',
    color: '#3b82f6',
  },
  einladung: {
    title: 'Einladung',
    shortDesc: 'Lade einen Mitspieler zu dir ein & würfle weiter.',
    fullDesc:
      'Rufe einen beliebigen Mitspieler direkt in deine Stadt (taktisch stark, um Führende aufzuhalten). Danach bist du selbst noch ganz normal am Zug.',
    color: '#a855f7',
  },
  kartentausch: {
    title: 'Kartentausch',
    shortDesc: 'Tausche eine Zielkarte gegen eine neue derselben Farbe.',
    fullDesc:
      'Ersetze eine ungünstig gelegene Pflichtzielkarte auf deiner Hand gegen eine neue zufällige Karte vom selben Farbstapel. Danach würfelst du normal.',
    color: '#e0a82e',
  },
} as const;
