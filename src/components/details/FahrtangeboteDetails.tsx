import type { Fahrtangebote, Spiele } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf } from '@/lib/journey/rules';

export interface FahrtangeboteDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Fahrtangebote;
  /** N:1-Ziel „Spiele": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  spieleList: Spiele[];
  /** Klick auf die Spiele-Relation → overlay.push auf dessen Detail. */
  onOpenSpiele?: (record: Spiele) => void;
}

export function FahrtangeboteDetails({
  record,
  spieleList,
  onOpenSpiele,
}: FahrtangeboteDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  const spielTarget = spieleList.find(r => r.record_id === extractRecordId(record.fields.spiel));
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('fahrtangebote', 'fahrer_vorname')} value={record.fields.fahrer_vorname} format="text" />
        <RecordField label={fieldLabel('fahrtangebote', 'fahrer_nachname')} value={record.fields.fahrer_nachname} format="text" />
        <RecordField label={fieldLabel('fahrtangebote', 'telefon')} value={record.fields.telefon} format="text" />
        <RecordField label={fieldLabel('fahrtangebote', 'telefon_verbergen')} value={record.fields.telefon_verbergen} format="bool" />
        <RecordField label={fieldLabel('fahrtangebote', 'email')} value={record.fields.email} format="email" />
        <RecordField label={fieldLabel('fahrtangebote', 'abfahrtsort')} value={record.fields.abfahrtsort} format="text" />
        <RecordField label={fieldLabel('fahrtangebote', 'freie_plaetze')} value={record.fields.freie_plaetze} format="text" />
        <RecordField label={fieldLabel('fahrtangebote', 'mitgliedsnummer_pruefung')} value={record.fields.mitgliedsnummer_pruefung} format="text" />
      </RecordSection>

      {/* N:1 — verknüpfte Records: IMMER klickbar, nie eine Text-Sackgasse. */}
      <RecordSection title={t('relations')} cols={1}>
        <RecordRelation
          label={fieldLabel('fahrtangebote', 'spiel')}
          name={spielTarget ? (displayNameOf('spiele', spielTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={[spielTarget?.fields.gegner, spielTarget?.fields.spielort_strasse].filter(Boolean).join(' · ') || undefined}
          onClick={spielTarget && onOpenSpiele ? () => onOpenSpiele!(spielTarget!) : undefined}
        />
      </RecordSection>

      <RecordAttachments appId={APP_IDS.FAHRTANGEBOTE} recordId={record.record_id} readOnly={!perms.canWrite('fahrtangebote')} />
    </>
  );
}
