// Auto-generated. Per-entity form-enhancements config for "Spiele".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [{"row": ["mannschaft", "gegner"], "cols": "1fr 1fr"}, "spielbeginn", {"row": ["spielort_strasse", "spielort_hausnummer"], "cols": "3fr 1fr"}, {"row": ["spielort_plz", "spielort_ort"], "cols": "1fr 2fr"}],
  defaults: {},
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
