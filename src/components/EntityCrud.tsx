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
 *     footer: (top) => top.type === 'spiele'
 *       ? { label: …, onClick: () => … }
 *       : undefined,
 *   });
 *
 *   `top.type` is the SAME camelCase key as `crud.<entity>` — one spelling
 *   per entity, everywhere in this API.
 *   …
 *   crud.spiele.openCreate({ …defaults })   // create dialog, prefilled — defaults are
 *                                       // shape-tolerant: bare lookup keys / record ids are fine
 *   crud.spiele.openEdit(record)            // edit dialog (recordId + defaults wired)
 *   crud.spiele.openDetail(record)          // record overlay — pass the RAW record,
 *                                       // enrichment is resolved inside
 *   crud.overlay                         // RecordOverlayStack<OverlayItem> for drills:
 *                                       // push / pop / replace / close
 *   crud.enriched.spiele              // the display-ready array for EVERY entity —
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
 *   spiele: mannschaft, gegner, spielbeginn, spielort_strasse, spielort_hausnummer, spielort_plz, spielort_ort  ·  ← fahrtangebote (list + contextual +)
 *   mitglieder: mitgliedsnummer, mitglied_vorname, mitglied_nachname
 *   fahrtangebote: spiel, fahrer_vorname, fahrer_nachname, telefon, telefon_verbergen, email, abfahrtsort, freie_plaetze, …  ·  → spiele
 */
import { useState, useMemo, type ReactNode } from 'react';
import type { Spiele, Mitglieder, Fahrtangebote } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { enrichFahrtangebote } from '@/lib/enrich';
import type { EnrichedFahrtangebote } from '@/types/enriched';
import { useDashboardData } from '@/hooks/useDashboardData';
import {
  useRecordOverlayStack, RecordOverlayHost, RecordHeader,
  type RecordOverlayStack,
} from '@/components/widgets/RecordView';
import { SpieleDialog, type SpieleDialogDefaults } from '@/components/dialogs/SpieleDialog';
import { SpieleDetails } from '@/components/details/SpieleDetails';
import { MitgliederDialog, type MitgliederDialogDefaults } from '@/components/dialogs/MitgliederDialog';
import { MitgliederDetails } from '@/components/details/MitgliederDetails';
import { FahrtangeboteDialog, type FahrtangeboteDialogDefaults } from '@/components/dialogs/FahrtangeboteDialog';
import { FahrtangeboteDetails } from '@/components/details/FahrtangeboteDetails';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { t, appLabel } from '@/i18n';
import { undoToast } from '@/lib/polish';
import { usePermissions } from '@/lib/permissions';
import { toast } from 'sonner';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import { displayNameOf } from '@/lib/journey/rules';
import { formatDate } from '@/lib/formatters';

// The overlay union — one branch per entity, `record` typed the way the data
// flows: Enriched* where enrichment exists, the raw record type otherwise.
// The host resolves enrichment itself; pages pass raw records everywhere.
export type OverlayItem =
  | { type: 'spiele'; record: Spiele }
  | { type: 'mitglieder'; record: Mitglieder }
  | { type: 'fahrtangebote'; record: EnrichedFahrtangebote };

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
  spiele: EntityCrudApi<Spiele, SpieleDialogDefaults>;
  mitglieder: EntityCrudApi<Mitglieder, MitgliederDialogDefaults>;
  fahrtangebote: EntityCrudApi<Fahrtangebote, FahrtangeboteDialogDefaults>;
  /** The display-ready array per entity: Enriched* where an enrich function
   *  exists, the raw array otherwise. One key per entity so no page has to
   *  know which is which. Reuse these; never re-enrich in the page. */
  enriched: { spiele: Spiele[]; mitglieder: Mitglieder[]; fahrtangebote: EnrichedFahrtangebote[] };
}

export function useEntityCrud(data: EntityCrudData, options?: EntityCrudOptions): EntityCrud {
  const overlay = useRecordOverlayStack<OverlayItem>();
  // the platform's rights of the signed-in user (lib/permissions.ts) — unknown = allowed
  const perms = usePermissions();
  const refuse = () => { toast.error(t('perm_denied_title'), { description: t('perm_denied_desc') }); };
  const [spieleDialog, setSpieleDialog] = useState<{ defaults?: SpieleDialogDefaults; editing?: Spiele } | null>(null);
  const [mitgliederDialog, setMitgliederDialog] = useState<{ defaults?: MitgliederDialogDefaults; editing?: Mitglieder } | null>(null);
  const [fahrtangeboteDialog, setFahrtangeboteDialog] = useState<{ defaults?: FahrtangeboteDialogDefaults; editing?: Fahrtangebote } | null>(null);
  const enrichedFahrtangebote = useMemo(() => enrichFahrtangebote(data.fahrtangebote, { spieleMap: data.spieleMap }), [data.fahrtangebote, data.spieleMap]);

  function detailSpiele(record: Spiele, push = false) {
    const item: OverlayItem = { type: 'spiele', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitSpiele(fields: Spiele['fields']) {
    const editing = spieleDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setSpiele(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateSpieleEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('spiele')} — ${t('crud_updated')}`, async () => {
        data.setSpiele(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateSpieleEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('spiele', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createSpieleEntry(fields);
      undoToast(`${appLabel('spiele')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('spiele', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailMitglieder(record: Mitglieder, push = false) {
    const item: OverlayItem = { type: 'mitglieder', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitMitglieder(fields: Mitglieder['fields']) {
    const editing = mitgliederDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setMitglieder(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateMitgliederEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('mitglieder')} — ${t('crud_updated')}`, async () => {
        data.setMitglieder(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateMitgliederEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('mitglieder', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createMitgliederEntry(fields);
      undoToast(`${appLabel('mitglieder')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('mitglieder', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailFahrtangebote(record: Fahrtangebote, push = false) {
    const rec = enrichedFahrtangebote.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'fahrtangebote', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitFahrtangebote(fields: Fahrtangebote['fields']) {
    const editing = fahrtangeboteDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setFahrtangebote(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateFahrtangeboteEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('fahrtangebote')} — ${t('crud_updated')}`, async () => {
        data.setFahrtangebote(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateFahrtangeboteEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('fahrtangebote', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createFahrtangeboteEntry(fields);
      undoToast(`${appLabel('fahrtangebote')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('fahrtangebote', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  const surfaces = (
    <>
      <SpieleDialog
        open={spieleDialog !== null}
        onClose={() => setSpieleDialog(null)}
        onSubmit={submitSpiele}
        defaultValues={spieleDialog?.defaults}
        recordId={spieleDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Spiele']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Spiele']}
      />
      <MitgliederDialog
        open={mitgliederDialog !== null}
        onClose={() => setMitgliederDialog(null)}
        onSubmit={submitMitglieder}
        defaultValues={mitgliederDialog?.defaults}
        recordId={mitgliederDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Mitglieder']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Mitglieder']}
      />
      <FahrtangeboteDialog
        open={fahrtangeboteDialog !== null}
        onClose={() => setFahrtangeboteDialog(null)}
        onSubmit={submitFahrtangebote}
        defaultValues={fahrtangeboteDialog?.defaults}
        recordId={fahrtangeboteDialog?.editing?.record_id}
        spieleList={data.spiele}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrtangebote']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrtangebote']}
      />
      <RecordOverlayHost
        overlay={overlay}
        placement={options?.placement}
        size={options?.size}
        footer={options?.footer}
        render={(top) => {
          if (top.type === 'spiele') {
            return (
              <>
                <RecordHeader title={displayNameOf('spiele', top.record.fields as Record<string, unknown>) || appLabel('spiele')} subtitle={top.record.fields.spielbeginn ? formatDate(top.record.fields.spielbeginn) : undefined} />
                <SpieleDetails
                  record={top.record}
                  fahrtangeboteList={data.fahrtangebote}
                  onOpenFahrtangebote={(r) => detailFahrtangebote(r, true)}
                  onAddFahrtangebote={perms.canWrite('fahrtangebote') ? () => setFahrtangeboteDialog({ defaults: { spiel: createRecordUrl(APP_IDS.SPIELE, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'mitglieder') {
            return (
              <>
                <RecordHeader title={displayNameOf('mitglieder', top.record.fields as Record<string, unknown>) || appLabel('mitglieder')} subtitle={undefined} />
                <MitgliederDetails
                  record={top.record}
                />
              </>
            );
          }
          if (top.type === 'fahrtangebote') {
            return (
              <>
                <RecordHeader title={displayNameOf('fahrtangebote', top.record.fields as Record<string, unknown>) || appLabel('fahrtangebote')} subtitle={undefined} />
                <FahrtangeboteDetails
                  record={top.record}
                  spieleList={data.spiele}
                  onOpenSpiele={(r) => detailSpiele(r, true)}
                />
              </>
            );
          }
          return null;
        }}
        canEdit={(top) => {
          if (top.type === 'spiele') return perms.canWrite('spiele');
          if (top.type === 'mitglieder') return perms.canWrite('mitglieder');
          if (top.type === 'fahrtangebote') return perms.canWrite('fahrtangebote');
          return true;
        }}
        onEdit={(top) => {
          overlay.close();
          if (top.type === 'spiele') setSpieleDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'mitglieder') setMitgliederDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'fahrtangebote') setFahrtangeboteDialog({ editing: top.record, defaults: top.record.fields });
        }}
      />
    </>
  );

  return {
    overlay,
    surfaces,
    spiele: {
      openCreate: (defaults?: SpieleDialogDefaults) => (perms.canWrite('spiele') ? setSpieleDialog({ defaults }) : refuse()),
      openEdit: (record: Spiele) => (perms.canWrite('spiele') ? setSpieleDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Spiele) => detailSpiele(record, false),
      canWrite: perms.canWrite('spiele'),
    },
    mitglieder: {
      openCreate: (defaults?: MitgliederDialogDefaults) => (perms.canWrite('mitglieder') ? setMitgliederDialog({ defaults }) : refuse()),
      openEdit: (record: Mitglieder) => (perms.canWrite('mitglieder') ? setMitgliederDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Mitglieder) => detailMitglieder(record, false),
      canWrite: perms.canWrite('mitglieder'),
    },
    fahrtangebote: {
      openCreate: (defaults?: FahrtangeboteDialogDefaults) => (perms.canWrite('fahrtangebote') ? setFahrtangeboteDialog({ defaults }) : refuse()),
      openEdit: (record: Fahrtangebote) => (perms.canWrite('fahrtangebote') ? setFahrtangeboteDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Fahrtangebote) => detailFahrtangebote(record, false),
      canWrite: perms.canWrite('fahrtangebote'),
    },
    enriched: { spiele: data.spiele, mitglieder: data.mitglieder, fahrtangebote: enrichedFahrtangebote },
  };
}
