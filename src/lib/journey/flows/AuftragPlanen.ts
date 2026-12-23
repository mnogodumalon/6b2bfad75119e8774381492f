/**
 * useAuftragPlanenFlow — the plumbing of the flow « Auftrag planen », generated from the plan.
 *
 * Writes `auftraege`: asks `kunde`, `titel`, `status`, `dringend`, `enddatum`, `startdatum`, `mitarbeiter`, `beschreibung`, `angebotssumme`.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 4)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   const flow = useAuftragPlanenFlow({
 *     steps: { kunde: 1, mitarbeiter: 2, titel: 3, status: 3, dringend: 3, enddatum: 3, startdatum: 3, beschreibung: 3, angebotssumme: 3 },
 *     items: { kunde: r => ({ id: r.id, title: fieldText(r, 'kunde_vorname') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     <EntitySelectStep {...flow.picks.kunde.select} {...flow.pick('kunde')} />
 *     <EntitySelectStep {...flow.picks.mitarbeiter.select} {...flow.pick('mitarbeiter')} />
 *     <Bound form={flow.forms.auftraege} name="titel" />
 *     <Bound form={flow.forms.auftraege} name="status" />
 *     <Bound form={flow.forms.auftraege} name="dringend" />
 *     <Bound form={flow.forms.auftraege} name="enddatum" />
 *     <Bound form={flow.forms.auftraege} name="startdatum" />
 *     <Bound form={flow.forms.auftraege} name="beschreibung" />
 *     <Bound form={flow.forms.auftraege} name="angebotssumme" />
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
  todayIso, nowIso, isEmptyValue, policyFixedValue, withPickPolicy, usePolicyVersion,  type StepForm, type JourneyRecord, type RefContext, type SelectItemLike, type FormValues, type PlanStep, type PlanContext,} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { readOnly } from '@/lib/journey/port';
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';

export type AuftragPlanenFieldKey = 'angebotssumme' | 'beschreibung' | 'dringend' | 'enddatum' | 'kunde' | 'mitarbeiter' | 'startdatum' | 'status' | 'titel';

export interface AuftragPlanenForms {
  auftraege: StepForm<'auftraege'>;
}

// Alias so the option generics stay readable.
type Key = AuftragPlanenFieldKey;

export interface AuftragPlanenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    kunde?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
    mitarbeiter?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
  /** A page-side narrowing per pick, on top of the plan's filter (J-3): the
   *  questions of the picked event, the open ones — `r => fieldRef(r, 'veranstaltung') === eventId`. */
  where?: {
    kunde?: (record: JourneyRecord) => boolean;
    mitarbeiter?: (record: JourneyRecord) => boolean;
  };
  /** The plan's checks BEFORE the write (custom-block spec, step 2: they had no way into the send — the page may
   *  not call useJourneySubmit next to its hook): fresh reads, the sentence that refuses, or null. */
  check?: (ctx: PlanContext) => Promise<string | null | undefined> | string | null | undefined;
}

const DEFAULT_STEPS: Record<string, number> = {"angebotssumme": 3, "beschreibung": 3, "dringend": 3, "enddatum": 3, "kunde": 1, "mitarbeiter": 2, "startdatum": 3, "status": 3, "titel": 3};
/** The door a page of this flow reads through — one stable object, no write on it. */
const flowReadPort = readOnly(servicePort);

export const AUFTRAGPLANEN_REVIEW_STEP = 4;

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

export function useAuftragPlanenFlow(options: AuftragPlanenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const auftraege = useStepForm('auftraege', {
    fields: ["kunde", "titel", "status", "dringend", "enddatum", "startdatum", "mitarbeiter", "beschreibung", "angebotssumme"],
    steps: only(steps, ["kunde", "titel", "status", "dringend", "enddatum", "startdatum", "mitarbeiter", "beschreibung", "angebotssumme"]) as Record<string, number>,
    initial: only(options.initial as FormValues | undefined, ["kunde", "titel", "status", "dringend", "enddatum", "startdatum", "mitarbeiter", "beschreibung", "angebotssumme"]),
    messages: only(options.messages as Record<string, string> | undefined, ["kunde", "titel", "status", "dringend", "enddatum", "startdatum", "mitarbeiter", "beschreibung", "angebotssumme"]),
  });
  const forms: AuftragPlanenForms = { auftraege };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [auftraege];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  const searches = {
    kunde: useRecordSearch(servicePort, 'kunden', withPickPolicy('kunde', {
      searchFields: ["kunde_vorname", "kunde_nachname", "ort"] as never,
      where: options.where?.kunde,
      toItem: options.items?.kunde as never,
      claim: 'auftraege.kunde',
    })),
    mitarbeiter: useRecordSearch(servicePort, 'mitarbeiter', withPickPolicy('mitarbeiter', {
      searchFields: ["mitarbeiter_vorname", "mitarbeiter_nachname"] as never,
      where: options.where?.mitarbeiter,
      toItem: options.items?.mitarbeiter as never,
      claim: 'auftraege.mitarbeiter',
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:auftrag-planen:read:${entity}`);
  const picks = {
    kunde: { ...searches.kunde, select: { ...searches.kunde.select, create: false as boolean, hint: hintFor('kunde', 'kunden', null as PickWhere | null) } },
    mitarbeiter: { ...searches.mitarbeiter, select: { ...searches.mitarbeiter.select, create: false as boolean, hint: hintFor('mitarbeiter', 'mitarbeiter', null as PickWhere | null) } },
  };

  const plan: PlanStep[] = [
    {
      key: 'auftraege', entity: 'auftraege', form: auftraege, label: nounOne('auftraege', entityLabel('auftraege')), primary: true,    },
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'auftrag-planen', ...(options.check ? { check: options.check } : {}), onSuccess: (r) => {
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
    { const v = linkedParams.get('titel'); if (v !== null && isEmptyValue(auftraege.get('titel'))) (auftraege.set as (k: string, v: unknown) => void)('titel', coerce(auftraege, 'titel', v)); }
    { const v = linkedParams.get('status'); if (v !== null && isEmptyValue(auftraege.get('status'))) (auftraege.set as (k: string, v: unknown) => void)('status', coerce(auftraege, 'status', v)); }
    { const v = linkedParams.get('dringend'); if (v !== null && isEmptyValue(auftraege.get('dringend'))) (auftraege.set as (k: string, v: unknown) => void)('dringend', coerce(auftraege, 'dringend', v)); }
    { const v = linkedParams.get('enddatum'); if (v !== null && isEmptyValue(auftraege.get('enddatum'))) (auftraege.set as (k: string, v: unknown) => void)('enddatum', coerce(auftraege, 'enddatum', v)); }
    { const v = linkedParams.get('startdatum'); if (v !== null && isEmptyValue(auftraege.get('startdatum'))) (auftraege.set as (k: string, v: unknown) => void)('startdatum', coerce(auftraege, 'startdatum', v)); }
    { const v = linkedParams.get('beschreibung'); if (v !== null && isEmptyValue(auftraege.get('beschreibung'))) (auftraege.set as (k: string, v: unknown) => void)('beschreibung', coerce(auftraege, 'beschreibung', v)); }
    { const v = linkedParams.get('angebotssumme'); if (v !== null && isEmptyValue(auftraege.get('angebotssumme'))) (auftraege.set as (k: string, v: unknown) => void)('angebotssumme', coerce(auftraege, 'angebotssumme', v)); }
    {
      const cur = forms.auftraege.get('kunde');
      const fromLink = linkedParams.get('kunde');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.auftraege.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('kunden', id).then(rec => {
        if (!on || !rec) return;
        picks.kunde.adopt(rec);
        const name = picks.kunde.labelOf(rec.id) ?? rec.id;
        (forms.auftraege.set as (k: string, v: unknown, l?: string) => void)('kunde', rec.id, name);
        prefillFrom('kunde', rec);
      }).catch(() => undefined);
    }
    {
      const cur = forms.auftraege.get('mitarbeiter');
      const fromLink = linkedParams.get('mitarbeiter');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.auftraege.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('mitarbeiter', id).then(rec => {
        if (!on || !rec) return;
        picks.mitarbeiter.adopt(rec);
        const name = picks.mitarbeiter.labelOf(rec.id) ?? rec.id;
        (forms.auftraege.set as (k: string, v: unknown, l?: string) => void)('mitarbeiter', rec.id, name);
        prefillFrom('mitarbeiter', rec);
      }).catch(() => undefined);
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, []);

  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: AuftragPlanenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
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
  const pickMany = (field: AuftragPlanenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)));
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); };

  return {
    slug: 'auftrag-planen' as const,
    draftKey: 'auftrag-planen' as const,    entity: 'auftraege' as const,
    form: auftraege,
    forms, formList, picks, submit, steps,    reviewStep: AUFTRAGPLANEN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    // READ ONLY (list, count, get): the hook's submit plan is the one way this flow
    // writes — `flow.port.create` / `.update` do not exist, in the type or at runtime.
    port: flowReadPort,
  };
}

export type AuftragPlanenFlow = ReturnType<typeof useAuftragPlanenFlow>;
