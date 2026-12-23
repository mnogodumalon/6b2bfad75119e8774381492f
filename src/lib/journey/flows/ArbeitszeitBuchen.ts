/**
 * useArbeitszeitBuchenFlow — the plumbing of the flow « Arbeitszeit buchen », generated from the plan.
 *
 * Writes `arbeitszeiten`: asks `auftrag`, `mitarbeiter`, `datum`, `stunden`, `taetigkeit`.
Writes `material` (only when the person fills it) SEVERAL times — one record per entry of `flow.lists.material`; the form is the editor of one entry: asks `auftrag`, `bezeichnung`, `menge`, `einzelpreis`.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 6)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   Lists (several records of one entity per run): `flow.lists.<key>` holds the
 *   entries — `add()` validates the editor form and takes its values as one more
 *   record, `remove(id)`, `edit(id)` (back into the editor), `entries`, `count`.
 *   Render the editor's fields INSIDE <ListEntries list={flow.lists.<key>}> (the
 *   block adds „Hinzufügen“ and the entry list); „Weiter“ on that step takes a
 *   filled editor as one more entry and needs at least one entry.
 *
 *   const flow = useArbeitszeitBuchenFlow({
 *     steps: { auftrag: 3, mitarbeiter: 2, datum: 4, stunden: 4, taetigkeit: 4, bezeichnung: 5, menge: 5, einzelpreis: 5 },
 *     items: { auftrag: r => ({ id: r.id, title: fieldText(r, 'titel') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     <EntitySelectStep {...flow.picks.auftrag.select} {...flow.pick('auftrag')} />
 *     <EntitySelectStep {...flow.picks.mitarbeiter.select} {...flow.pick('mitarbeiter')} />
 *     <EntitySelectStep {...flow.picks.material_auftrag.select} {...flow.pick('auftrag')} />
 *     <Bound form={flow.forms.arbeitszeiten} name="datum" />
 *     <Bound form={flow.forms.arbeitszeiten} name="stunden" />
 *     <Bound form={flow.forms.arbeitszeiten} name="taetigkeit" />
 *     <ListEntries list={flow.lists.material}><Bound form={flow.forms.material} name="bezeichnung" /><Bound form={flow.forms.material} name="menge" /><Bound form={flow.forms.material} name="einzelpreis" /></ListEntries>
 *     <StepNav onNext={() => flow.validateStep(n)} />
 *     {!flow.submit.done && <SummaryStep forms={flow.formList} submit={flow.submit} />}
 *     {flow.submit.result && <SuccessStep result={flow.submit.result} forms={flow.formList} submit={flow.submit} />}
 *   </IntentWizardShell>
 */
import { replaceRoute, routeHash } from '@/lib/host';
import { useEffect, useRef, useState } from 'react';
import { readJourneyExtra, writeJourneyExtra } from '@/lib/journey/draft';
import { DOOR_PARENTS, nounOne } from '@/config/plan';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import {
  useStepForm, useJourneySubmit, useRecordSearch,
  fieldText, fieldLookup, fieldLookups, fieldNumber, fieldDate, fieldRef,
  todayIso, nowIso, isEmptyValue, policyFixedValue, withPickPolicy, usePolicyVersion, refFilter, combineFilters,  type StepForm, type JourneyRecord, type RefContext, type SelectItemLike, type FormValues, type PlanStep, type PlanContext, type SummaryItem,} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { readOnly } from '@/lib/journey/port';
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';

export type ArbeitszeitBuchenFieldKey = 'auftrag' | 'bezeichnung' | 'datum' | 'einzelpreis' | 'menge' | 'mitarbeiter' | 'stunden' | 'taetigkeit';

export interface ArbeitszeitBuchenForms {
  arbeitszeiten: StepForm<'arbeitszeiten'>;
  material: StepForm<'material'>;
}

// Alias so the option generics stay readable.
type Key = ArbeitszeitBuchenFieldKey;

export interface ArbeitszeitBuchenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    auftrag?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
    mitarbeiter?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
    material_auftrag?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
  /** A page-side narrowing per pick, on top of the plan's filter (J-3): the
   *  questions of the picked event, the open ones — `r => fieldRef(r, 'veranstaltung') === eventId`. */
  where?: {
    auftrag?: (record: JourneyRecord) => boolean;
    mitarbeiter?: (record: JourneyRecord) => boolean;
    material_auftrag?: (record: JourneyRecord) => boolean;
  };
  /** The plan's checks BEFORE the write (custom-block spec, step 2: they had no way into the send — the page may
   *  not call useJourneySubmit next to its hook): fresh reads, the sentence that refuses, or null. */
  check?: (ctx: PlanContext) => Promise<string | null | undefined> | string | null | undefined;
}

/** One entry of a list the flow creates several records from (`flow.lists.<key>`). */
export interface ListEntry { id: string; values: FormValues; labels: Record<string, string>; rows: SummaryItem[] }

const DEFAULT_STEPS: Record<string, number> = {"auftrag": 3, "bezeichnung": 5, "datum": 4, "einzelpreis": 5, "menge": 5, "mitarbeiter": 2, "stunden": 4, "taetigkeit": 4};
/** The door a page of this flow reads through — one stable object, no write on it. */
const flowReadPort = readOnly(servicePort);

export const ARBEITSZEITBUCHEN_REVIEW_STEP = 6;

function fromPick<T>(pick: { recordOf(id: string): JourneyRecord | undefined }, form: StepForm, field: string, read: (r: JourneyRecord) => T): T | undefined {
  const id = form.get(field);
  const rec = typeof id === 'string' && id ? pick.recordOf(id) : undefined;
  return rec ? read(rec) : undefined;
}
// local calendar day — the ISO-string of a Date is UTC and flips the date in the evening (J-7)
function isoDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Returns T, not Partial<T>: a Record's index signature is already "maybe
// absent", and Partial<Record<string, string>> does not assign to the
// Record<string, string> useStepForm wants (tsc, live 23.09.2026 — eight
// errors, one per hook, caught only in the sandbox build).
function only<T extends Record<string, unknown>>(obj: T | undefined, keys: string[]): T | undefined {
  if (!obj) return undefined;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out as T;
}

function hasValues(form: StepForm, keys: readonly string[] = form.keys): boolean {
  return keys.some(k => !isEmptyValue(form.values[k]));
}

export function useArbeitszeitBuchenFlow(options: ArbeitszeitBuchenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const arbeitszeiten = useStepForm('arbeitszeiten', {
    fields: ["auftrag", "mitarbeiter", "datum", "stunden", "taetigkeit"],
    steps: only(steps, ["auftrag", "mitarbeiter", "datum", "stunden", "taetigkeit"]) as Record<string, number>,
    initial: only(options.initial as FormValues | undefined, ["auftrag", "mitarbeiter", "datum", "stunden", "taetigkeit"]),
    messages: only(options.messages as Record<string, string> | undefined, ["auftrag", "mitarbeiter", "datum", "stunden", "taetigkeit"]),
  });
  const material = useStepForm('material', {
    fields: ["auftrag", "bezeichnung", "menge", "einzelpreis"],
    steps: only(steps, ["auftrag", "bezeichnung", "menge", "einzelpreis"]) as Record<string, number>,
    // created only when the person TYPES something (a pick this form carries does not begin it):
    // empty, it asks for nothing and has no answers
    optional: ["bezeichnung", "menge", "einzelpreis"],
    initial: only(options.initial as FormValues | undefined, ["auftrag", "bezeichnung", "menge", "einzelpreis"]),
    messages: only(options.messages as Record<string, string> | undefined, ["auftrag", "bezeichnung", "menge", "einzelpreis"]),
  });
  const [materialEntries, setMaterialEntries] = useState<ListEntry[]>(() => readJourneyExtra<ListEntry[]>('arbeitszeit-buchen', 'list:material') ?? []);
  useEffect(() => { writeJourneyExtra('arbeitszeit-buchen', 'list:material', materialEntries.length ? materialEntries : null); }, [materialEntries]);
  const forms: ArbeitszeitBuchenForms = { arbeitszeiten, material };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [arbeitszeiten];
  const allForms: StepForm[] = [arbeitszeiten, material];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  // a pick that belongs to another pick's record (A9): server filter + its client twin
  const dependsOn = (dep: unknown, field: string) => (typeof dep === 'string' && /^[a-f0-9]{24}$/i.test(dep) ? refFilter(field, dep) : undefined);
  const dependsWhere = (r: JourneyRecord, field: string, dep: unknown) => typeof dep !== 'string' || dep === '' || fieldRef(r, field) === dep;
  const searches = {
    auftrag: useRecordSearch(servicePort, 'auftraege', withPickPolicy('auftrag', {
      searchFields: ["titel"] as never,
      // only the auftraege of the mitarbeiter picked before
      filter: combineFilters("r.v_status in ['beauftragt', 'in_arbeit']", dependsOn(arbeitszeiten.get("mitarbeiter"), 'mitarbeiter')),
      where: (r: JourneyRecord) => (["beauftragt", "in_arbeit"].includes(fieldLookup(r, "status")?.key ?? '')) && dependsWhere(r, 'mitarbeiter', arbeitszeiten.get("mitarbeiter")) && (options.where?.auftrag?.(r) ?? true),
      toItem: options.items?.auftrag as never,
      claim: 'arbeitszeiten.auftrag',
    })),
    mitarbeiter: useRecordSearch(servicePort, 'mitarbeiter', withPickPolicy('mitarbeiter', {
      searchFields: ["mitarbeiter_vorname", "mitarbeiter_nachname"] as never,
      where: options.where?.mitarbeiter,
      toItem: options.items?.mitarbeiter as never,
      claim: 'arbeitszeiten.mitarbeiter',
    })),
    material_auftrag: useRecordSearch(servicePort, 'auftraege', withPickPolicy('material_auftrag', {
      searchFields: ["titel"] as never,
      // only the auftraege of the mitarbeiter picked before
      filter: combineFilters("r.v_status in ['beauftragt', 'in_arbeit']", dependsOn(arbeitszeiten.get("mitarbeiter"), 'mitarbeiter')),
      where: (r: JourneyRecord) => (["beauftragt", "in_arbeit"].includes(fieldLookup(r, "status")?.key ?? '')) && dependsWhere(r, 'mitarbeiter', arbeitszeiten.get("mitarbeiter")) && (options.where?.material_auftrag?.(r) ?? true),
      toItem: options.items?.material_auftrag as never,
      claim: 'material.auftrag',
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:arbeitszeit-buchen:read:${entity}`);
  // the numbers a choice is made with: how many `auftraege` point at each card, per `status`
  const [tally_mitarbeiter, setTally_mitarbeiter] = useState<Record<string, Record<string, number>>>({});
  useEffect(() => {
    let alive = true;
    servicePort.list('auftraege').then(rows => {
      const out: Record<string, Record<string, number>> = {};
      for (const r of rows) {
        const id = fieldRef(r, 'mitarbeiter');
        const k = fieldLookup(r, 'status')?.key;
        if (!id || !k) continue;
        (out[id] ??= {})[k] = (out[id][k] ?? 0) + 1;
      }
      if (alive) setTally_mitarbeiter(out);
    }).catch(() => { /* the cards stay without numbers — the pick itself still works */ });
    return () => { alive = false; };
  }, []);
  const withTally_mitarbeiter = <T extends { id: string; stats?: { label: string; value: string | number }[] }>(items: T[]): T[] => items.map(it => ({
    ...it,
    stats: [...optionsOf('auftraege', 'status').slice(0, 3).map(o => ({ label: o.label, value: tally_mitarbeiter[it.id]?.[o.key] ?? 0 })), ...(it.stats ?? [])],
  }));
  const picks = {
    auftrag: { ...searches.auftrag, select: { ...searches.auftrag.select, create: false as boolean, hint: hintFor('auftrag', 'auftraege', {"conditions": [{"field": "status", "op": "in", "value": ["beauftragt", "in_arbeit"]}], "mode": "all"} as PickWhere | null) } },
    mitarbeiter: { ...searches.mitarbeiter, select: { ...searches.mitarbeiter.select, items: withTally_mitarbeiter(searches.mitarbeiter.select.items), create: false as boolean, hint: hintFor('mitarbeiter', 'mitarbeiter', null as PickWhere | null) } },
    material_auftrag: { ...searches.material_auftrag, select: { ...searches.material_auftrag.select, create: false as boolean, hint: hintFor('material_auftrag', 'auftraege', {"conditions": [{"field": "status", "op": "in", "value": ["beauftragt", "in_arbeit"]}], "mode": "all"} as PickWhere | null) } },
  };

  const materialFilled = hasValues(material, ["bezeichnung", "menge", "einzelpreis"]);
  // Lists — several records of one entity in one run („ein paar Termine“): the
  // editor form takes one entry at a time, `add()` validates it and puts it on
  // the list, the plan creates one record per entry (02.11.2026: the wish said
  // several, the flow made exactly one and nobody reported the difference)
  const lists = {
    material: {
      entries: materialEntries,
      count: materialEntries.length,
      label: nounOne('material', entityLabel('material')),
      /** Validates the editor and takes its values as one more `material`; false when a required field is empty. */
      add: (): boolean => {
        if (!material.validate()) return false;
        const rows = material.summary().filter(r => r.value !== '—');
        const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        // the snapshot is taken HERE, never inside the updater: React may run the updater in the
        // next render, after reset() below emptied the editor — and payload() reads the latest
        // values (EF-38), so every entry arrived without its dates (EF-41, Doodle KB 5)
        const values = material.payload();
        const labels = { ...material.labels };
        setMaterialEntries(list => [...list, { id, values, labels, rows }]);
        material.reset();
        return true;
      },
      remove: (id: string) => setMaterialEntries(list => list.filter(e => e.id !== id)),
      /** Takes an entry back into the editor to change it. */
      edit: (id: string) => {
        const e = materialEntries.find(x => x.id === id);
        if (!e) return;
        setMaterialEntries(list => list.filter(x => x.id !== id));
        material.reset(e.values, e.labels);
      },
    },
  };
  const plan: PlanStep[] = [
    {
      key: 'arbeitszeiten', entity: 'arbeitszeiten', form: arbeitszeiten, label: nounOne('arbeitszeiten', entityLabel('arbeitszeiten')), primary: true,
      // the planner's assumptions that first act here — shown once with „Passt“ / „ändern“
      notices: () => [{"assumed": "beauftragt und in Arbeit", "id": "buchbare-auftraege", "question": "Auf welche Auftr\u00e4ge d\u00fcrfen Zeiten gebucht werden?"}, {"assumed": "automatisch", "id": "auto-in-arbeit", "question": "Soll die erste Zeitbuchung den Auftrag auf \u201ein Arbeit\u201c setzen?"}],
    },
    ...materialEntries.map((entry, i) => ({
      key: `material:${entry.id}`, entity: 'material', label: `${nounOne('material', entityLabel('material'))} ${i + 1}`,
      values: (): FormValues => ({
        ...entry.values,
      }),
      // the review lists every entry („1. Termin: …“); „Ändern“ leads back to the list's step
      review: () => entry.rows.map(r => ({ ...r, key: `material:${entry.id}:${r.key}`, label: `${i + 1}. ${r.label}`, step: steps[r.key] })),
    } as PlanStep)),
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'arbeitszeit-buchen', ...(options.check ? { check: options.check } : {}), onSuccess: (r) => {
    // EF-51: a created or changed parent record keeps its pair of doors in step (made, closed, reopened)
    for (const [k, rec] of Object.entries(r.records)) {
      const ent = plan.find(s => s.key === k)?.entity;
      if (ent && Object.values(DOOR_PARENTS).some(d => d.entity === ent)) void syncDoorsAfterWrite(ent, rec.id, rec.fields);
    }
  } });

  // A typed field the plan prefills from the picked record (`user:from_pick`),
  // still the person's to change: filled once, only while empty (PV-12)
  const prefillFrom = (pickKey: string, rec: JourneyRecord) => {
    void pickKey; void rec;
  };

  // Opened with `?<field>=<value>` for a field this flow asks — a dashboard
  // link that pre-picks the event, a form that hands the question on (J-2):
  // a typed field takes the value while it is empty (a draft wins), a pick
  // loads the record, takes it into the pick and selects it WITH its name.
  // `initial` with a bare record id gets its name the same way.
  const [linkedParams] = useState(() => new URLSearchParams(routeHash().split('?')[1] ?? ''));
  useEffect(() => {
    let on = true;
    const coerce = (form: StepForm, key: string, raw: string): unknown => {
      const kind = form.rules[key]?.kind;
      if (kind === 'number') { const n = Number(raw); return Number.isFinite(n) ? n : raw; }
      if (kind === 'bool') return raw === 'true' || raw === '1' || raw === 'ja';
      return raw;
    };
    { const v = linkedParams.get('datum'); if (v !== null && isEmptyValue(arbeitszeiten.get('datum'))) (arbeitszeiten.set as (k: string, v: unknown) => void)('datum', coerce(arbeitszeiten, 'datum', v)); }
    { const v = linkedParams.get('stunden'); if (v !== null && isEmptyValue(arbeitszeiten.get('stunden'))) (arbeitszeiten.set as (k: string, v: unknown) => void)('stunden', coerce(arbeitszeiten, 'stunden', v)); }
    { const v = linkedParams.get('taetigkeit'); if (v !== null && isEmptyValue(arbeitszeiten.get('taetigkeit'))) (arbeitszeiten.set as (k: string, v: unknown) => void)('taetigkeit', coerce(arbeitszeiten, 'taetigkeit', v)); }
    {
      const cur = forms.arbeitszeiten.get('auftrag');
      const fromLink = linkedParams.get('auftrag');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.arbeitszeiten.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('auftraege', id).then(rec => {
        if (!on || !rec) return;
        picks.auftrag.adopt(rec);
        const name = picks.auftrag.labelOf(rec.id) ?? rec.id;
        (forms.arbeitszeiten.set as (k: string, v: unknown, l?: string) => void)('auftrag', rec.id, name);
        prefillFrom('auftrag', rec);
      }).catch(() => undefined);
    }
    {
      const cur = forms.arbeitszeiten.get('mitarbeiter');
      const fromLink = linkedParams.get('mitarbeiter');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.arbeitszeiten.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('mitarbeiter', id).then(rec => {
        if (!on || !rec) return;
        picks.mitarbeiter.adopt(rec);
        const name = picks.mitarbeiter.labelOf(rec.id) ?? rec.id;
        (forms.arbeitszeiten.set as (k: string, v: unknown, l?: string) => void)('mitarbeiter', rec.id, name);
        prefillFrom('mitarbeiter', rec);
      }).catch(() => undefined);
    }
    {
      const cur = forms.material.get('auftrag');
      const fromLink = linkedParams.get('auftrag');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.material.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('auftraege', id).then(rec => {
        if (!on || !rec) return;
        picks.material_auftrag.adopt(rec);
        const name = picks.material_auftrag.labelOf(rec.id) ?? rec.id;
        (forms.material.set as (k: string, v: unknown, l?: string) => void)('auftrag', rec.id, name);
        prefillFrom('material_auftrag', rec);
      }).catch(() => undefined);
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, []);

  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: ArbeitszeitBuchenFieldKey) => {
    const owner = allForms.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined; recordOf?(id: string): JourneyRecord | undefined }>)[field];
    return {
      selectedId: (typeof owner.get(field) === 'string' ? (owner.get(field) as string) : null) || null,
      // `field as never` collapsed the conditional SetArgs<E, never> to never and
      // no argument was assignable any more (tsc, live 23.09.2026); widen `set`
      // itself instead — the label stays a required third argument.
      onSelect: (id: string) => {
        (owner.set as (k: string, v: unknown, l?: string) => void)(field, id, search?.labelOf(id));
        const rec = search?.recordOf?.(id);
        if (rec) prefillFrom(field, rec);
      },
    };
  };
  /** Props for a multi-record pick step: {...flow.picks.x.select} {...flow.pickMany('x')} */
  const pickMany = (field: ArbeitszeitBuchenFieldKey) => {
    const owner = allForms.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)))    // the list's step: a filled editor is taken as one more entry; at least one entry is needed
    && (steps['auftrag'] !== n || (hasValues(material) ? lists.material.add() : materialEntries.length > 0 || material.validate()));
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); material.reset(); setMaterialEntries([]); };

  return {
    slug: 'arbeitszeit-buchen' as const,
    draftKey: 'arbeitszeit-buchen' as const,    entity: 'arbeitszeiten' as const,
    form: arbeitszeiten,
    forms, formList, picks, submit, steps, lists,    reviewStep: ARBEITSZEITBUCHEN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    // READ ONLY (list, count, get): the hook's submit plan is the one way this flow
    // writes — `flow.port.create` / `.update` do not exist, in the type or at runtime.
    port: flowReadPort,
  };
}

export type ArbeitszeitBuchenFlow = ReturnType<typeof useArbeitszeitBuchenFlow>;
