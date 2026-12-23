import type { Mitarbeiter, Auftraege, Arbeitszeiten } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface MitarbeiterDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Mitarbeiter;
  /** 1:N „Aufträge" (mitarbeiter): VOLLE Liste — der Block filtert auf diesen Record. */
  auftraegeList: Auftraege[];
  /** Zeilen-Klick → overlay.push auf das Auftraege-Detail (nie der Edit-Dialog). */
  onOpenAuftraege: (record: Auftraege) => void;
  /** Kontextuelles „+": öffnet den Auftraege-Dialog mit diesem Record vorgesetzt. */
  onAddAuftraege?: () => void;
  /** 1:N „Arbeitszeiten" (mitarbeiter): VOLLE Liste — der Block filtert auf diesen Record. */
  arbeitszeitenList: Arbeitszeiten[];
  /** Zeilen-Klick → overlay.push auf das Arbeitszeiten-Detail (nie der Edit-Dialog). */
  onOpenArbeitszeiten: (record: Arbeitszeiten) => void;
  /** Kontextuelles „+": öffnet den Arbeitszeiten-Dialog mit diesem Record vorgesetzt. */
  onAddArbeitszeiten?: () => void;
}

export function MitarbeiterDetails({
  record,
  auftraegeList,
  onOpenAuftraege,
  onAddAuftraege,
  arbeitszeitenList,
  onOpenArbeitszeiten,
  onAddArbeitszeiten,
}: MitarbeiterDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('mitarbeiter', 'mitarbeiter_vorname')} value={record.fields.mitarbeiter_vorname} format="text" />
        <RecordField label={fieldLabel('mitarbeiter', 'mitarbeiter_nachname')} value={record.fields.mitarbeiter_nachname} format="text" />
        <RecordField label={fieldLabel('mitarbeiter', 'rolle')} value={record.fields.rolle} format="pill" />
      </RecordSection>

      <SatelliteSection
        title={appLabel('auftraege')}
        items={auftraegeList.filter(r => extractRecordId(r.fields.mitarbeiter) === record.record_id)}
        map={r => ({ name: displayNameOf('auftraege', r.fields as Record<string, unknown>) || appLabel('auftraege'), meta: displayPart(r.fields.startdatum) })}
        onOpen={onOpenAuftraege}
        onAdd={onAddAuftraege}
        getKey={r => r.record_id}
      />

      <SatelliteSection
        title={appLabel('arbeitszeiten')}
        items={arbeitszeitenList.filter(r => extractRecordId(r.fields.mitarbeiter) === record.record_id)}
        map={r => ({ name: displayNameOf('arbeitszeiten', r.fields as Record<string, unknown>) || appLabel('arbeitszeiten'), meta: displayPart(r.fields.datum) })}
        onOpen={onOpenArbeitszeiten}
        onAdd={onAddArbeitszeiten}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.MITARBEITER} recordId={record.record_id} readOnly={!perms.canWrite('mitarbeiter')} />
    </>
  );
}
