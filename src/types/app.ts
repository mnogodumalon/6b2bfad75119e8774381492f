import { lookupLabel } from '@/i18n';

// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
/** A raw record URL (applookup reference). NEVER render this directly
 *  in JSX — it is a URL, not a display value. Show the enriched `*Name`
 *  field or resolve it via the entity map instead. Assignable to/from
 *  string everywhere; the `& {}` keeps the alias NAME visible in tsc
 *  error messages (a plain primitive alias gets normalized away). */
export type RecordUrl = string & {};
export type GeoLocation = { lat: number; long: number; info?: string };
/** A geo value as the REST API takes it on WRITE: `info` is required there
 *  (400 illegal_field_value "must contain the key 'info'" without it). A point
 *  nobody named — the device's position, a map click — is named by its
 *  coordinates. Every write path calls this (service, public client); anything
 *  that is not a point passes through untouched. */
export function geoForWire(v: unknown): unknown {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const g = v as { lat?: unknown; long?: unknown; info?: unknown };
  if (typeof g.lat !== 'number' || typeof g.long !== 'number') return v;
  if (typeof g.info === 'string' && g.info.trim()) return v;
  return { ...g, info: `${g.lat.toFixed(5)}, ${g.long.toFixed(5)}` };
}

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Kunden {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    kunde_vorname?: string;
    kunde_nachname?: string;
    email?: string;
    telefon?: string;
    strasse?: string;
    hausnummer?: string;
    plz?: string;
    ort?: string;
  };
}

export interface Mitarbeiter {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    mitarbeiter_vorname?: string;
    mitarbeiter_nachname?: string;
    rolle?: LookupValue;
  };
}

export interface Auftraege {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    kunde?: RecordUrl; // applookup -> URL zu 'Kunden' Record
    titel?: string;
    beschreibung?: string;
    status?: LookupValue;
    startdatum?: string; // Format: YYYY-MM-DD oder ISO String
    enddatum?: string; // Format: YYYY-MM-DD oder ISO String
    angebotssumme?: number;
    mitarbeiter?: RecordUrl; // applookup -> URL zu 'Mitarbeiter' Record
    dringend?: boolean;
  };
}

export interface Arbeitszeiten {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    auftrag?: RecordUrl; // applookup -> URL zu 'Auftraege' Record
    mitarbeiter?: RecordUrl; // applookup -> URL zu 'Mitarbeiter' Record
    datum?: string; // Format: YYYY-MM-DD oder ISO String
    stunden?: number;
    taetigkeit?: string;
  };
}

export interface Material {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    auftrag?: RecordUrl; // applookup -> URL zu 'Auftraege' Record
    bezeichnung?: string;
    menge?: number;
    einzelpreis?: number;
  };
}

export const APP_IDS = {
  KUNDEN: '6b2bfab90808a75b22279b65',
  MITARBEITER: '6b2bfabef43b40f85945e8b4',
  AUFTRAEGE: '6b2bfabfb78f841cbb0bdcc5',
  ARBEITSZEITEN: '6b2bfabf25b19e271040aea4',
  MATERIAL: '6b2bfac0d9356aaddb6f284a',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'mitarbeiter': {
    rolle: [{ key: "meister", get label() { return lookupLabel('mitarbeiter', 'rolle', "meister") ?? "Meister"; } }, { key: "geselle", get label() { return lookupLabel('mitarbeiter', 'rolle', "geselle") ?? "Geselle"; } }, { key: "azubi", get label() { return lookupLabel('mitarbeiter', 'rolle', "azubi") ?? "Azubi"; } }],
  },
  'auftraege': {
    status: [{ key: "anfrage", get label() { return lookupLabel('auftraege', 'status', "anfrage") ?? "Anfrage"; } }, { key: "angebot", get label() { return lookupLabel('auftraege', 'status', "angebot") ?? "Angebot"; } }, { key: "beauftragt", get label() { return lookupLabel('auftraege', 'status', "beauftragt") ?? "beauftragt"; } }, { key: "in_arbeit", get label() { return lookupLabel('auftraege', 'status', "in_arbeit") ?? "in Arbeit"; } }, { key: "abgeschlossen", get label() { return lookupLabel('auftraege', 'status', "abgeschlossen") ?? "abgeschlossen"; } }],
  },
};

// Optimistic LookupValue writes: never re-type a label — resolve the schema
// option instead (its label is a locale-aware getter; falls back to the key).
// WRONG: status: { key: 'offen', label: 'Offen' }   (frozen in one language)
// RIGHT: status: lookupOption('<appKey>', 'status', 'offen')
export function lookupOption(app: string, field: string, key: string): LookupValue {
  return LOOKUP_OPTIONS[app]?.[field]?.find(o => o.key === key) ?? { key, label: key };
}

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'kunden': {
    'kunde_vorname': 'string/text',
    'kunde_nachname': 'string/text',
    'email': 'string/email',
    'telefon': 'string/tel',
    'strasse': 'string/text',
    'hausnummer': 'string/text',
    'plz': 'string/text',
    'ort': 'string/text',
  },
  'mitarbeiter': {
    'mitarbeiter_vorname': 'string/text',
    'mitarbeiter_nachname': 'string/text',
    'rolle': 'lookup/radio',
  },
  'auftraege': {
    'kunde': 'applookup/select',
    'titel': 'string/text',
    'beschreibung': 'string/textarea',
    'status': 'lookup/select',
    'startdatum': 'date/date',
    'enddatum': 'date/date',
    'angebotssumme': 'number',
    'mitarbeiter': 'applookup/select',
    'dringend': 'bool',
  },
  'arbeitszeiten': {
    'auftrag': 'applookup/select',
    'mitarbeiter': 'applookup/select',
    'datum': 'date/date',
    'stunden': 'number',
    'taetigkeit': 'string/text',
  },
  'material': {
    'auftrag': 'applookup/select',
    'bezeichnung': 'string/text',
    'menge': 'number',
    'einzelpreis': 'number',
  },
};

export const HUB_TOPOLOGY: Record<string, { field: string; entity: string }[]> = {
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateKunden = StripLookup<Kunden['fields']>;
export type CreateMitarbeiter = StripLookup<Mitarbeiter['fields']>;
export type CreateAuftraege = StripLookup<Auftraege['fields']>;
export type CreateArbeitszeiten = StripLookup<Arbeitszeiten['fields']>;
export type CreateMaterial = StripLookup<Material['fields']>;