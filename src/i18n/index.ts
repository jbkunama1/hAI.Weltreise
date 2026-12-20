import de from './de.json';

export const I18N = de;

export type HelpTabId = 'spielidee' | 'zugablauf' | 'aktionskarten' | 'punkte' | 'faq';
export type TooltipPhaseId = 'CHOOSE_ACTION' | 'MOVING' | 'FLIGHT' | 'ACTION' | 'QUIZ';

/**
 * Übersetzt technische Engine-/Server-Fehlermeldungen in klare, alltagstaugliche Hinweise.
 */
export function translateErrorToast(rawMessage: string): string {
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  if (lower.includes('zweimal besucht') || lower.includes('zurück')) {
    return I18N.errors.backtracking;
  }
  if (lower.includes('mehr schritte als gewürfelt')) {
    return I18N.errors.tooManySteps;
  }
  if (lower.includes('vorzeitiges stoppen')) {
    return I18N.errors.earlyStop;
  }
  if (lower.includes('besetzt')) {
    return I18N.errors.occupied;
  }
  if (lower.includes('keine flugtickets')) {
    return I18N.errors.noTickets;
  }
  if (lower.includes('keinen internationalen flughafen')) {
    return I18N.errors.noAirport;
  }
  if (lower.includes('weltwissen-quiz abschließen')) {
    return I18N.errors.quizActive;
  }
  if (lower.includes('dieser zugphase nicht erlaubt') || lower.includes('aktuell nicht erlaubt')) {
    return I18N.errors.wrongPhase;
  }
  if (lower.includes('ungültiges aktionsformat')) {
    return I18N.errors.invalidFormat;
  }

  return msg || I18N.errors.wrongPhase;
}
