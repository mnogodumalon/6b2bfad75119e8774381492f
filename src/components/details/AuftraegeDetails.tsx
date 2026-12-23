import type { Auftraege, Kunden, Mitarbeiter, Arbeitszeiten, Material } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface AuftraegeDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Auftraege;
  /** N:1-Ziel „Kunden": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  kundenList: Kunden[];
  /** Klick auf die Kunden-Relation → overlay.push auf dessen Detail. */
  onOpenKunden?: (record: Kunden) => void;
  /** N:1-Ziel „Mitarbeiter": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  mitarbeiterList: Mitarbeiter[];
  /** Klick auf die Mitarbeiter-Relation → overlay.push auf dessen Detail. */
  onOpenMitarbeiter?: (record: Mitarbeiter) => void;
  /** 1:N „Arbeitszeiten" (auftrag): VOLLE Liste — der Block filtert auf diesen Record. */
  arbeitszeitenList: Arbeitszeiten[];
  /** Zeilen-Klick → overlay.push auf das Arbeitszeiten-Detail (nie der Edit-Dialog). */
  onOpenArbeitszeiten: (record: Arbeitszeiten) => void;
  /** Kontextuelles „+": öffnet den Arbeitszeiten-Dialog mit diesem Record vorgesetzt. */
  onAddArbeitszeiten?: () => void;
  /** 1:N „Material" (auftrag): VOLLE Liste — der Block filtert auf diesen Record. */
  materialList: Material[];
  /** Zeilen-Klick → overlay.push auf das Material-Detail (nie der Edit-Dialog). */
  onOpenMaterial: (record: Material) => void;
  /** Kontextuelles „+": öffnet den Material-Dialog mit diesem Record vorgesetzt. */
  onAddMaterial?: () => void;
}

export function AuftraegeDetails({
  record,
  kundenList,
  onOpenKunden,
  mitarbeiterList,
  onOpenMitarbeiter,
  arbeitszeitenList,
  onOpenArbeitszeiten,
  onAddArbeitszeiten,
  materialList,
  onOpenMaterial,
  onAddMaterial,
}: AuftraegeDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  const kundeTarget = kundenList.find(r => r.record_id === extractRecordId(record.fields.kunde));
  const mitarbeiterTarget = mitarbeiterList.find(r => r.record_id === extractRecordId(record.fields.mitarbeiter));
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('auftraege', 'titel')} value={record.fields.titel} format="text" />
        <RecordField label={fieldLabel('auftraege', 'beschreibung')} value={record.fields.beschreibung} format="longtext" className="md:col-span-2" />
        <RecordField label={fieldLabel('auftraege', 'status')} value={record.fields.status} format="pill" />
        <RecordField label={fieldLabel('auftraege', 'startdatum')} value={record.fields.startdatum} format="date" />
        <RecordField label={fieldLabel('auftraege', 'enddatum')} value={record.fields.enddatum} format="date" />
        <RecordField label={fieldLabel('auftraege', 'angebotssumme')} value={record.fields.angebotssumme} format="text" />
        <RecordField label={fieldLabel('auftraege', 'dringend')} value={record.fields.dringend} format="bool" />
      </RecordSection>

      {/* N:1 — verknüpfte Records: IMMER klickbar, nie eine Text-Sackgasse. */}
      <RecordSection title={t('relations')} cols={2}>
        <RecordRelation
          label={fieldLabel('auftraege', 'kunde')}
          name={kundeTarget ? (displayNameOf('kunden', kundeTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={[kundeTarget?.fields.email, kundeTarget?.fields.telefon].filter(Boolean).join(' · ') || undefined}
          onClick={kundeTarget && onOpenKunden ? () => onOpenKunden!(kundeTarget!) : undefined}
        />
        <RecordRelation
          label={fieldLabel('auftraege', 'mitarbeiter')}
          name={mitarbeiterTarget ? (displayNameOf('mitarbeiter', mitarbeiterTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={[mitarbeiterTarget?.fields.mitarbeiter_nachname].filter(Boolean).join(' · ') || undefined}
          onClick={mitarbeiterTarget && onOpenMitarbeiter ? () => onOpenMitarbeiter!(mitarbeiterTarget!) : undefined}
        />
      </RecordSection>

      <SatelliteSection
        title={appLabel('arbeitszeiten')}
        items={arbeitszeitenList.filter(r => extractRecordId(r.fields.auftrag) === record.record_id)}
        map={r => ({ name: displayNameOf('arbeitszeiten', r.fields as Record<string, unknown>) || appLabel('arbeitszeiten'), meta: displayPart(r.fields.datum) })}
        onOpen={onOpenArbeitszeiten}
        onAdd={onAddArbeitszeiten}
        getKey={r => r.record_id}
      />

      <SatelliteSection
        title={appLabel('material')}
        items={materialList.filter(r => extractRecordId(r.fields.auftrag) === record.record_id)}
        map={r => ({ name: displayNameOf('material', r.fields as Record<string, unknown>) || appLabel('material'), meta: undefined })}
        onOpen={onOpenMaterial}
        onAdd={onAddMaterial}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.AUFTRAEGE} recordId={record.record_id} readOnly={!perms.canWrite('auftraege')} />
    </>
  );
}
