// Auto-generated. Per-entity form-enhancements config for "Fahrtangebote".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["spiel", {"row": ["fahrer_vorname", "fahrer_nachname"]}, "mitgliedsnummer_pruefung", "email", "telefon", "telefon_verbergen", {"row": ["abfahrtsort", "freie_plaetze"], "cols": "2fr 1fr"}],
  defaults: {
    'freie_plaetze': { kind: 'literal', value: 3 },
  },
  computed: {},
  numberFields: {
    'freie_plaetze': { max: 8 },
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
