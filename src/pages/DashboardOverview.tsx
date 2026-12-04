import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { IconCar, IconPlus, IconUsers, IconAlertTriangle } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { extractRecordId } from '@/services/livingAppsService';
import { formatDate } from '@/lib/formatters';
import { tx, appLabel, dateFnsLocale } from '@/i18n';
import { useClock, gruss, namen } from '@/lib/polish';
import { countOf } from '@/config/plan';
import { Button } from '@/components/ui/button';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatCard, StatCardRow } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { CalendarWidget, type CalendarEvent } from '@/components/widgets/CalendarWidget';
import { MitfahrboerseQr } from '@/components/widgets/JoinQr';

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { spiele, fahrtangebote } = data;
  const crud = useEntityCrud(data);
  const enrichedFahrtangebote = crud.enriched.fahrtangebote;
  const clock = useClock();
  const [onlyEmpty, setOnlyEmpty] = useState(false);

  const nowKey = format(clock, "yyyy-MM-dd'T'HH:mm");

  const upcoming = useMemo(
    () =>
      spiele
        .filter(s => (s.fields.spielbeginn ?? '') >= nowKey)
        .sort((a, b) => (a.fields.spielbeginn ?? '').localeCompare(b.fields.spielbeginn ?? '')),
    [spiele, nowKey],
  );

  const stats = useMemo(() => {
    const m = new Map<string, { count: number; seats: number }>();
    for (const f of fahrtangebote) {
      const id = extractRecordId(f.fields.spiel);
      if (!id) continue;
      const cur = m.get(id) ?? { count: 0, seats: 0 };
      cur.count += 1;
      cur.seats += f.fields.freie_plaetze ?? 0;
      m.set(id, cur);
    }
    return m;
  }, [fahrtangebote]);

  const withoutOffer = upcoming.filter(s => !stats.get(s.record_id));
  const upcomingIds = new Set(upcoming.map(s => s.record_id));
  const upcomingSeats = fahrtangebote.reduce(
    (sum, f) => {
      const id = extractRecordId(f.fields.spiel);
      return id && upcomingIds.has(id) ? sum + (f.fields.freie_plaetze ?? 0) : sum;
    },
    0,
  );

  const gameName = (s: { fields: { mannschaft?: string; gegner?: string } }) =>
    `${s.fields.mannschaft ?? ''} – ${s.fields.gegner ?? ''}`;

  const events: CalendarEvent[] = (onlyEmpty ? withoutOffer : spiele).map((s): CalendarEvent => {
    const st = stats.get(s.record_id);
    const past = (s.fields.spielbeginn ?? '') < nowKey;
    return {
      id: s.record_id,
      start: s.fields.spielbeginn ?? '',
      title: gameName(s),
      subtitle: st
        ? tx`${st.count} Angebote · ${st.seats} freie Plätze`
        : past
          ? tx`Vorbei`
          : tx`Noch keine Fahrt`,
      tone: past ? 'default' : st ? 'success' : 'warning',
    };
  }).filter(e => e.start);

  const newest = [...enrichedFahrtangebote]
    .sort((a, b) => (b.createdat ?? '').localeCompare(a.createdat ?? ''))
    .slice(0, 6);

  const next = upcoming[0];
  const context = next
    ? withoutOffer.length > 0
      ? tx`Nächstes Spiel: ${gameName(next)} am ${formatDate(next.fields.spielbeginn)}. Noch ohne Fahrt: ${namen(withoutOffer.map(s => s.fields.gegner ?? ''))}.`
      : tx`Nächstes Spiel: ${gameName(next)} am ${formatDate(next.fields.spielbeginn)} — alle kommenden Spiele haben ein Fahrtangebot.`
    : tx`Aktuell sind keine kommenden Spiele eingetragen.`;

  const firstEmpty = withoutOffer[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{context}</p>
        </div>
        {crud.spiele.canWrite && (
          <Button onClick={() => crud.spiele.openCreate({})} className="shrink-0">
            <IconPlus size={16} className="shrink-0" />
            <span className="ml-1">{tx('Spiel anlegen')}</span>
          </Button>
        )}
      </div>

      <DashboardGrid
        variant="split"
        hero={
          firstEmpty && withoutOffer.length >= 3 ? (
            <HeroBanner
              tone="warning"
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: tx('Fahrt eintragen'),
                onClick: () => crud.fahrtangebote.openCreate({ spiel: firstEmpty.record_id }),
              }}
            >
              <b>{countOf('spiele', withoutOffer.length, appLabel('spiele'))}</b>{' '}
              {tx('ohne Fahrtangebot — als Nächstes')} <b>{gameName(firstEmpty)}</b>{' '}
              ({formatDate(firstEmpty.fields.spielbeginn)}).
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatCardRow>
            <StatCard
              title={tx('Ohne Fahrtangebot')}
              value={withoutOffer.length}
              description={withoutOffer.length > 0 ? tx('Kommende Spiele ohne Mitfahrgelegenheit') : tx('Alles abgedeckt')}
              icon={<IconCar size={18} className="text-muted-foreground" />}
              tone="default"
              onClick={() => setOnlyEmpty(v => !v)}
              active={onlyEmpty}
            />
            <StatCard
              title={tx('Freie Plätze')}
              value={upcomingSeats}
              description={tx('Bei allen kommenden Spielen')}
              icon={<IconUsers size={18} className="text-muted-foreground" />}
              tone={upcomingSeats > 0 ? 'success' : 'default'}
            />
          </StatCardRow>
        }
        aside={
          <>
            <WorkList
              title={tx('Spiele ohne Fahrtangebot')}
              max={5}
              items={withoutOffer.map(s => ({
                id: s.record_id,
                title: gameName(s),
                secondLine: (
                  <span className="text-muted-foreground">{formatDate(s.fields.spielbeginn)}</span>
                ),
                action: crud.fahrtangebote.canWrite
                  ? {
                      label: tx('Fahrt anbieten'),
                      onClick: () => crud.fahrtangebote.openCreate({ spiel: s.record_id }),
                    }
                  : undefined,
              }))}
              onItemClick={id => {
                const r = spiele.find(x => x.record_id === id);
                if (r) crud.spiele.openDetail(r);
              }}
              empty={{ text: tx('Alle kommenden Spiele haben ein Fahrtangebot.') }}
            />
            <WorkList
              title={tx('Neueste Fahrtangebote')}
              max={6}
              items={newest.map(f => ({
                id: f.record_id,
                title: `${f.fields.fahrer_vorname ?? ''} ${f.fields.fahrer_nachname ?? ''}`.trim(),
                secondLine: (
                  <span className="text-muted-foreground">
                    {f.spielName} · {f.fields.abfahrtsort ?? ''} · {tx`${f.fields.freie_plaetze ?? 0} Plätze`}
                  </span>
                ),
              }))}
              onItemClick={id => {
                const r = fahrtangebote.find(x => x.record_id === id);
                if (r) crud.fahrtangebote.openDetail(r);
              }}
              empty={{ text: tx('Noch keine Fahrtangebote eingegangen.') }}
            />
            <div className="rounded-xl border bg-card p-4 overflow-hidden">
              <h3 className="mb-3 text-sm font-semibold">{tx('Mitfahrbörse für Mitglieder')}</h3>
              <MitfahrboerseQr size={160} />
            </div>
          </>
        }
        primary={
          <CalendarWidget
            events={events}
            defaultView="agenda"
            views={['agenda', 'month']}
            locale={dateFnsLocale()}
            onEventClick={ev => {
              const r = spiele.find(x => x.record_id === ev.id);
              if (r) crud.spiele.openDetail(r);
            }}
            onEmptyClick={
              crud.spiele.canWrite
                ? d => crud.spiele.openCreate({ spielbeginn: format(d, "yyyy-MM-dd'T'HH:mm") })
                : undefined
            }
          />
        }
      />
      {crud.surfaces}
    </div>
  );
}
