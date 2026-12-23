import type { Material, Auftraege } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf } from '@/lib/journey/rules';

export interface MaterialDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Material;
  /** N:1-Ziel „Auftraege": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  auftraegeList: Auftraege[];
  /** Klick auf die Auftraege-Relation → overlay.push auf dessen Detail. */
  onOpenAuftraege?: (record: Auftraege) => void;
}

export function MaterialDetails({
  record,
  auftraegeList,
  onOpenAuftraege,
}: MaterialDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  const auftragTarget = auftraegeList.find(r => r.record_id === extractRecordId(record.fields.auftrag));
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('material', 'bezeichnung')} value={record.fields.bezeichnung} format="text" />
        <RecordField label={fieldLabel('material', 'menge')} value={record.fields.menge} format="text" />
        <RecordField label={fieldLabel('material', 'einzelpreis')} value={record.fields.einzelpreis} format="text" />
      </RecordSection>

      {/* N:1 — verknüpfte Records: IMMER klickbar, nie eine Text-Sackgasse. */}
      <RecordSection title={t('relations')} cols={1}>
        <RecordRelation
          label={fieldLabel('material', 'auftrag')}
          name={auftragTarget ? (displayNameOf('auftraege', auftragTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={undefined}
          onClick={auftragTarget && onOpenAuftraege ? () => onOpenAuftraege!(auftragTarget!) : undefined}
        />
      </RecordSection>

      <RecordAttachments appId={APP_IDS.MATERIAL} recordId={record.record_id} readOnly={!perms.canWrite('material')} />
    </>
  );
}
