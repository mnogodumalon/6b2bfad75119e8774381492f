/**
 * EntityCrud — pre-generated CRUD + overlay plumbing for the dashboard.
 * Compose it; NEVER re-roll dialog state, submit handlers, an overlay stack
 * or a RecordOverlayHost in the page — this file owns all of it.
 *
 * API at a glance:
 *   const data = useDashboardData();
 *   const crud = useEntityCrud(data, {
 *     // optional — the ONE semantic slot on the overlay: the record's next
 *     // workflow step. Return undefined for types without one.
 *     footer: (top) => top.type === 'kunden'
 *       ? { label: …, onClick: () => … }
 *       : undefined,
 *   });
 *
 *   `top.type` is the SAME camelCase key as `crud.<entity>` — one spelling
 *   per entity, everywhere in this API.
 *   …
 *   crud.kunden.openCreate({ …defaults })   // create dialog, prefilled — defaults are
 *                                       // shape-tolerant: bare lookup keys / record ids are fine
 *   crud.kunden.openEdit(record)            // edit dialog (recordId + defaults wired)
 *   crud.kunden.openDetail(record)          // record overlay — pass the RAW record,
 *                                       // enrichment is resolved inside
 *   crud.overlay                         // RecordOverlayStack<OverlayItem> for drills:
 *                                       // push / pop / replace / close
 *   crud.enriched.kunden              // the display-ready array for EVERY entity —
 *                                       // Enriched* where relations exist, the raw array
 *                                       // otherwise. Reuse these; never call enrich*()
 *                                       // in the page, and never guess which entity has
 *                                       // one: they all do.
 *   {crud.surfaces}                      // render ONCE at the end of the page JSX:
 *                                       // all entity dialogs + the overlay host
 *
 * Built in (do NOT re-implement): optimistic update + Rückgängig counter-write
 * on edit, fetchAll-on-error, edit-from-overlay, and per-entity overlay bodies
 * (RecordHeader + <{Entity}Details> with every relation reachable and the
 * contextual "+" prefilled; list-field back-references additionally get a
 * "choose existing" picker that links an EXISTING record — built in, do not
 * re-roll). Drag writes (onEventDrop/onCardMove) stay YOURS:
 * optimistic setter first, PATCH in background, undoToast with counter-write.
 *
 * Overlay content per entity (the host renders these — you never compose
 * Details blocks yourself):
 *   kunden: kunde_vorname, kunde_nachname, email, telefon, strasse, hausnummer, plz, ort  ·  ← auftraege (list + contextual +)
 *   mitarbeiter: mitarbeiter_vorname, mitarbeiter_nachname, rolle  ·  ← auftraege (list + contextual +) · ← arbeitszeiten (list + contextual +)
 *   auftraege: kunde, titel, beschreibung, status, startdatum, enddatum, angebotssumme, mitarbeiter, …  ·  → kunden · → mitarbeiter · ← arbeitszeiten (list + contextual +) · ← material (list + contextual +)
 *   arbeitszeiten: auftrag, mitarbeiter, datum, stunden, taetigkeit  ·  → auftraege · → mitarbeiter
 *   material: auftrag, bezeichnung, menge, einzelpreis  ·  → auftraege
 */
import { useState, useMemo, type ReactNode } from 'react';
import type { Kunden, Mitarbeiter, Auftraege, Arbeitszeiten, Material } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { enrichAuftraege, enrichArbeitszeiten, enrichMaterial } from '@/lib/enrich';
import type { EnrichedAuftraege, EnrichedArbeitszeiten, EnrichedMaterial } from '@/types/enriched';
import { useDashboardData } from '@/hooks/useDashboardData';
import {
  useRecordOverlayStack, RecordOverlayHost, RecordHeader,
  type RecordOverlayStack,
} from '@/components/widgets/RecordView';
import { KundenDialog, type KundenDialogDefaults } from '@/components/dialogs/KundenDialog';
import { KundenDetails } from '@/components/details/KundenDetails';
import { MitarbeiterDialog, type MitarbeiterDialogDefaults } from '@/components/dialogs/MitarbeiterDialog';
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { AuftraegeDialog, type AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { ArbeitszeitenDialog, type ArbeitszeitenDialogDefaults } from '@/components/dialogs/ArbeitszeitenDialog';
import { ArbeitszeitenDetails } from '@/components/details/ArbeitszeitenDetails';
import { MaterialDialog, type MaterialDialogDefaults } from '@/components/dialogs/MaterialDialog';
import { MaterialDetails } from '@/components/details/MaterialDetails';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { t, appLabel } from '@/i18n';
import { undoToast } from '@/lib/polish';
import { usePermissions } from '@/lib/permissions';
import { toast } from 'sonner';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import { displayNameOf, displayPart } from '@/lib/journey/rules';
import { formatDate } from '@/lib/formatters';

// The overlay union — one branch per entity, `record` typed the way the data
// flows: Enriched* where enrichment exists, the raw record type otherwise.
// The host resolves enrichment itself; pages pass raw records everywhere.
export type OverlayItem =
  | { type: 'kunden'; record: Kunden }
  | { type: 'mitarbeiter'; record: Mitarbeiter }
  | { type: 'auftraege'; record: EnrichedAuftraege }
  | { type: 'arbeitszeiten'; record: EnrichedArbeitszeiten }
  | { type: 'material'; record: EnrichedMaterial };

/** The useDashboardData() return — pass it in, never re-fetch inside. */
export type EntityCrudData = ReturnType<typeof useDashboardData>;

export interface EntityCrudOptions {
  /** Per-type overlay footer — the record's next workflow step. */
  /** The action may return a sentence — the reason the step was NOT taken; the overlay shows it under the button. */
  footer?: (top: OverlayItem) => ReactNode | { label: ReactNode; onClick: () => void | string | Promise<void | string> } | undefined;
  placement?: 'side' | 'center';
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export interface EntityCrudApi<TRecord, TDefaults> {
  /** Open the create dialog, optionally prefilled (shape-tolerant defaults). */
  openCreate: (defaults?: TDefaults) => void;
  /** Open the edit dialog for a record (recordId + defaults are wired). */
  openEdit: (record: TRecord) => void;
  /** Open the record overlay (raw record is fine — enrichment resolved inside). */
  openDetail: (record: TRecord) => void;
  /** May the signed-in user create/change records of this list? (the
   *  platform's rights — show a „+ Neu“ only when true; openCreate/openEdit
   *  refuse with a notice otherwise). */
  canWrite: boolean;
}

export interface EntityCrud {
  /** The overlay stack for drills: push / pop / replace / close. */
  overlay: RecordOverlayStack<OverlayItem>;
  /** Render ONCE at the end of the page JSX — all dialogs + the overlay host. */
  surfaces: ReactNode;
  kunden: EntityCrudApi<Kunden, KundenDialogDefaults>;
  mitarbeiter: EntityCrudApi<Mitarbeiter, MitarbeiterDialogDefaults>;
  auftraege: EntityCrudApi<Auftraege, AuftraegeDialogDefaults>;
  arbeitszeiten: EntityCrudApi<Arbeitszeiten, ArbeitszeitenDialogDefaults>;
  material: EntityCrudApi<Material, MaterialDialogDefaults>;
  /** The display-ready array per entity: Enriched* where an enrich function
   *  exists, the raw array otherwise. One key per entity so no page has to
   *  know which is which. Reuse these; never re-enrich in the page. */
  enriched: { kunden: Kunden[]; mitarbeiter: Mitarbeiter[]; auftraege: EnrichedAuftraege[]; arbeitszeiten: EnrichedArbeitszeiten[]; material: EnrichedMaterial[] };
}

export function useEntityCrud(data: EntityCrudData, options?: EntityCrudOptions): EntityCrud {
  const overlay = useRecordOverlayStack<OverlayItem>();
  // the platform's rights of the signed-in user (lib/permissions.ts) — unknown = allowed
  const perms = usePermissions();
  const refuse = () => { toast.error(t('perm_denied_title'), { description: t('perm_denied_desc') }); };
  const [kundenDialog, setKundenDialog] = useState<{ defaults?: KundenDialogDefaults; editing?: Kunden } | null>(null);
  const [mitarbeiterDialog, setMitarbeiterDialog] = useState<{ defaults?: MitarbeiterDialogDefaults; editing?: Mitarbeiter } | null>(null);
  const [auftraegeDialog, setAuftraegeDialog] = useState<{ defaults?: AuftraegeDialogDefaults; editing?: Auftraege } | null>(null);
  const [arbeitszeitenDialog, setArbeitszeitenDialog] = useState<{ defaults?: ArbeitszeitenDialogDefaults; editing?: Arbeitszeiten } | null>(null);
  const [materialDialog, setMaterialDialog] = useState<{ defaults?: MaterialDialogDefaults; editing?: Material } | null>(null);
  const enrichedAuftraege = useMemo(() => enrichAuftraege(data.auftraege, { kundenMap: data.kundenMap, mitarbeiterMap: data.mitarbeiterMap }), [data.auftraege, data.kundenMap, data.mitarbeiterMap]);
  const enrichedArbeitszeiten = useMemo(() => enrichArbeitszeiten(data.arbeitszeiten, { auftraegeMap: data.auftraegeMap, mitarbeiterMap: data.mitarbeiterMap }), [data.arbeitszeiten, data.auftraegeMap, data.mitarbeiterMap]);
  const enrichedMaterial = useMemo(() => enrichMaterial(data.material, { auftraegeMap: data.auftraegeMap }), [data.material, data.auftraegeMap]);

  function detailKunden(record: Kunden, push = false) {
    const item: OverlayItem = { type: 'kunden', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitKunden(fields: Kunden['fields']) {
    const editing = kundenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setKunden(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateKundenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('kunden')} — ${t('crud_updated')}`, async () => {
        data.setKunden(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateKundenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('kunden', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createKundenEntry(fields);
      undoToast(`${appLabel('kunden')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('kunden', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailMitarbeiter(record: Mitarbeiter, push = false) {
    const item: OverlayItem = { type: 'mitarbeiter', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitMitarbeiter(fields: Mitarbeiter['fields']) {
    const editing = mitarbeiterDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setMitarbeiter(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateMitarbeiterEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('mitarbeiter')} — ${t('crud_updated')}`, async () => {
        data.setMitarbeiter(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateMitarbeiterEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('mitarbeiter', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createMitarbeiterEntry(fields);
      undoToast(`${appLabel('mitarbeiter')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('mitarbeiter', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailAuftraege(record: Auftraege, push = false) {
    const rec = enrichedAuftraege.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'auftraege', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitAuftraege(fields: Auftraege['fields']) {
    const editing = auftraegeDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setAuftraege(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateAuftraegeEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('auftraege')} — ${t('crud_updated')}`, async () => {
        data.setAuftraege(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateAuftraegeEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('auftraege', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createAuftraegeEntry(fields);
      undoToast(`${appLabel('auftraege')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('auftraege', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailArbeitszeiten(record: Arbeitszeiten, push = false) {
    const rec = enrichedArbeitszeiten.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'arbeitszeiten', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitArbeitszeiten(fields: Arbeitszeiten['fields']) {
    const editing = arbeitszeitenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setArbeitszeiten(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateArbeitszeitenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('arbeitszeiten')} — ${t('crud_updated')}`, async () => {
        data.setArbeitszeiten(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateArbeitszeitenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('arbeitszeiten', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createArbeitszeitenEntry(fields);
      undoToast(`${appLabel('arbeitszeiten')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('arbeitszeiten', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailMaterial(record: Material, push = false) {
    const rec = enrichedMaterial.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'material', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitMaterial(fields: Material['fields']) {
    const editing = materialDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setMaterial(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateMaterialEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('material')} — ${t('crud_updated')}`, async () => {
        data.setMaterial(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateMaterialEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('material', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createMaterialEntry(fields);
      undoToast(`${appLabel('material')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('material', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  const surfaces = (
    <>
      <KundenDialog
        open={kundenDialog !== null}
        onClose={() => setKundenDialog(null)}
        onSubmit={submitKunden}
        defaultValues={kundenDialog?.defaults}
        recordId={kundenDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Kunden']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kunden']}
      />
      <MitarbeiterDialog
        open={mitarbeiterDialog !== null}
        onClose={() => setMitarbeiterDialog(null)}
        onSubmit={submitMitarbeiter}
        defaultValues={mitarbeiterDialog?.defaults}
        recordId={mitarbeiterDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Mitarbeiter']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Mitarbeiter']}
      />
      <AuftraegeDialog
        open={auftraegeDialog !== null}
        onClose={() => setAuftraegeDialog(null)}
        onSubmit={submitAuftraege}
        defaultValues={auftraegeDialog?.defaults}
        recordId={auftraegeDialog?.editing?.record_id}
        kundenList={data.kunden}
        mitarbeiterList={data.mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />
      <ArbeitszeitenDialog
        open={arbeitszeitenDialog !== null}
        onClose={() => setArbeitszeitenDialog(null)}
        onSubmit={submitArbeitszeiten}
        defaultValues={arbeitszeitenDialog?.defaults}
        recordId={arbeitszeitenDialog?.editing?.record_id}
        auftraegeList={data.auftraege}
        mitarbeiterList={data.mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Arbeitszeiten']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Arbeitszeiten']}
      />
      <MaterialDialog
        open={materialDialog !== null}
        onClose={() => setMaterialDialog(null)}
        onSubmit={submitMaterial}
        defaultValues={materialDialog?.defaults}
        recordId={materialDialog?.editing?.record_id}
        auftraegeList={data.auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Material']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Material']}
      />
      <RecordOverlayHost
        overlay={overlay}
        placement={options?.placement}
        size={options?.size}
        footer={options?.footer}
        render={(top) => {
          if (top.type === 'kunden') {
            return (
              <>
                <RecordHeader title={displayNameOf('kunden', top.record.fields as Record<string, unknown>) || appLabel('kunden')} subtitle={undefined} />
                <KundenDetails
                  record={top.record}
                  auftraegeList={data.auftraege}
                  onOpenAuftraege={(r) => detailAuftraege(r, true)}
                  onAddAuftraege={perms.canWrite('auftraege') ? () => setAuftraegeDialog({ defaults: { kunde: createRecordUrl(APP_IDS.KUNDEN, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter') {
            return (
              <>
                <RecordHeader title={displayNameOf('mitarbeiter', top.record.fields as Record<string, unknown>) || appLabel('mitarbeiter')} subtitle={undefined} />
                <MitarbeiterDetails
                  record={top.record}
                  auftraegeList={data.auftraege}
                  onOpenAuftraege={(r) => detailAuftraege(r, true)}
                  onAddAuftraege={perms.canWrite('auftraege') ? () => setAuftraegeDialog({ defaults: { mitarbeiter: createRecordUrl(APP_IDS.MITARBEITER, top.record.record_id) } }) : undefined}
                  arbeitszeitenList={data.arbeitszeiten}
                  onOpenArbeitszeiten={(r) => detailArbeitszeiten(r, true)}
                  onAddArbeitszeiten={perms.canWrite('arbeitszeiten') ? () => setArbeitszeitenDialog({ defaults: { mitarbeiter: createRecordUrl(APP_IDS.MITARBEITER, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'auftraege') {
            return (
              <>
                <RecordHeader title={displayNameOf('auftraege', top.record.fields as Record<string, unknown>) || appLabel('auftraege')} subtitle={top.record.fields.startdatum ? formatDate(top.record.fields.startdatum) : undefined} />
                <AuftraegeDetails
                  record={top.record}
                  kundenList={data.kunden}
                  onOpenKunden={(r) => detailKunden(r, true)}
                  mitarbeiterList={data.mitarbeiter}
                  onOpenMitarbeiter={(r) => detailMitarbeiter(r, true)}
                  arbeitszeitenList={data.arbeitszeiten}
                  onOpenArbeitszeiten={(r) => detailArbeitszeiten(r, true)}
                  onAddArbeitszeiten={perms.canWrite('arbeitszeiten') ? () => setArbeitszeitenDialog({ defaults: { auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, top.record.record_id) } }) : undefined}
                  materialList={data.material}
                  onOpenMaterial={(r) => detailMaterial(r, true)}
                  onAddMaterial={perms.canWrite('material') ? () => setMaterialDialog({ defaults: { auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'arbeitszeiten') {
            return (
              <>
                <RecordHeader title={displayNameOf('arbeitszeiten', top.record.fields as Record<string, unknown>) || appLabel('arbeitszeiten')} subtitle={top.record.fields.datum ? formatDate(top.record.fields.datum) : undefined} />
                <ArbeitszeitenDetails
                  record={top.record}
                  auftraegeList={data.auftraege}
                  onOpenAuftraege={(r) => detailAuftraege(r, true)}
                  mitarbeiterList={data.mitarbeiter}
                  onOpenMitarbeiter={(r) => detailMitarbeiter(r, true)}
                />
              </>
            );
          }
          if (top.type === 'material') {
            return (
              <>
                <RecordHeader title={displayNameOf('material', top.record.fields as Record<string, unknown>) || appLabel('material')} subtitle={undefined} />
                <MaterialDetails
                  record={top.record}
                  auftraegeList={data.auftraege}
                  onOpenAuftraege={(r) => detailAuftraege(r, true)}
                />
              </>
            );
          }
          return null;
        }}
        canEdit={(top) => {
          if (top.type === 'kunden') return perms.canWrite('kunden');
          if (top.type === 'mitarbeiter') return perms.canWrite('mitarbeiter');
          if (top.type === 'auftraege') return perms.canWrite('auftraege');
          if (top.type === 'arbeitszeiten') return perms.canWrite('arbeitszeiten');
          if (top.type === 'material') return perms.canWrite('material');
          return true;
        }}
        onEdit={(top) => {
          overlay.close();
          if (top.type === 'kunden') setKundenDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'mitarbeiter') setMitarbeiterDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'auftraege') setAuftraegeDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'arbeitszeiten') setArbeitszeitenDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'material') setMaterialDialog({ editing: top.record, defaults: top.record.fields });
        }}
      />
    </>
  );

  return {
    overlay,
    surfaces,
    kunden: {
      openCreate: (defaults?: KundenDialogDefaults) => (perms.canWrite('kunden') ? setKundenDialog({ defaults }) : refuse()),
      openEdit: (record: Kunden) => (perms.canWrite('kunden') ? setKundenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Kunden) => detailKunden(record, false),
      canWrite: perms.canWrite('kunden'),
    },
    mitarbeiter: {
      openCreate: (defaults?: MitarbeiterDialogDefaults) => (perms.canWrite('mitarbeiter') ? setMitarbeiterDialog({ defaults }) : refuse()),
      openEdit: (record: Mitarbeiter) => (perms.canWrite('mitarbeiter') ? setMitarbeiterDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Mitarbeiter) => detailMitarbeiter(record, false),
      canWrite: perms.canWrite('mitarbeiter'),
    },
    auftraege: {
      openCreate: (defaults?: AuftraegeDialogDefaults) => (perms.canWrite('auftraege') ? setAuftraegeDialog({ defaults }) : refuse()),
      openEdit: (record: Auftraege) => (perms.canWrite('auftraege') ? setAuftraegeDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Auftraege) => detailAuftraege(record, false),
      canWrite: perms.canWrite('auftraege'),
    },
    arbeitszeiten: {
      openCreate: (defaults?: ArbeitszeitenDialogDefaults) => (perms.canWrite('arbeitszeiten') ? setArbeitszeitenDialog({ defaults }) : refuse()),
      openEdit: (record: Arbeitszeiten) => (perms.canWrite('arbeitszeiten') ? setArbeitszeitenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Arbeitszeiten) => detailArbeitszeiten(record, false),
      canWrite: perms.canWrite('arbeitszeiten'),
    },
    material: {
      openCreate: (defaults?: MaterialDialogDefaults) => (perms.canWrite('material') ? setMaterialDialog({ defaults }) : refuse()),
      openEdit: (record: Material) => (perms.canWrite('material') ? setMaterialDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Material) => detailMaterial(record, false),
      canWrite: perms.canWrite('material'),
    },
    enriched: { kunden: data.kunden, mitarbeiter: data.mitarbeiter, auftraege: enrichedAuftraege, arbeitszeiten: enrichedArbeitszeiten, material: enrichedMaterial },
  };
}
