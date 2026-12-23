// Auto-generated. Per-entity form-enhancements config for "Aufträge".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["titel", "kunde", "status", {"row": ["startdatum", "enddatum"]}, {"row": ["angebotssumme", "mitarbeiter"], "cols": "1fr 1fr"}, "dringend", "beschreibung"],
  defaults: {
    'status': { kind: 'lookup', key: 'anfrage', label: 'Anfrage' },
    'startdatum': { kind: 'today' },
    'enddatum': { kind: 'todayOffset', days: 14 },
  },
  computed: {
    '_auftrag_dauer_tage': { kind: 'dateDiff', from: 'startdatum', to: 'enddatum', unit: 'days' },
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
