// Auto-generated. Per-entity form-enhancements config for "Arbeitszeiten".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["auftrag", "mitarbeiter", {"row": ["datum", "stunden"], "cols": "2fr 1fr"}, "taetigkeit"],
  defaults: {
    'datum': { kind: 'today' },
  },
  computed: {},
  numberFields: {
    'stunden': { max: 24 },
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
