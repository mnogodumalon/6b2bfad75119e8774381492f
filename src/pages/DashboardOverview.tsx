import { useMemo, useState } from 'react';
import { format, parseISO, startOfWeek, endOfWeek, isWithinInterval, isValid } from 'date-fns';
import { IconAlertTriangle, IconCalendarWeek, IconPlus, IconClockOff, IconClock } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import type { EnrichedAuftraege } from '@/types/enriched';
import { LOOKUP_OPTIONS, lookupOption } from '@/types/app';
import { LivingAppsService } from '@/services/livingAppsService';
import { formatDate, lookupKey } from '@/lib/formatters';
import { tx, appLabel, dateFnsLocale } from '@/i18n';
import { countOf } from '@/config/plan';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { Button } from '@/components/ui/button';
import { DashboardGrid } from '@/components/DashboardGrid';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { KanbanWidget, type KanbanCard, type KanbanColumn } from '@/components/widgets/KanbanWidget';

type Filter = 'all' | 'week' | 'unscheduled';

function parseDay(s?: string): Date | null {
  if (!s) return null;
  const d = parseISO(s.slice(0, 10));
  return isValid(d) ? d : null;
}

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { setAuftraege, fetchAll } = data;
  const clock = useClock();
  const [filter, setFilter] = useState<Filter>('all');

  const statusKeys = useMemo(() => (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => o.key), []);
  // The one write of this page: the urgent flag (optimistic + Undo).
  const toggleDringend = (a: EnrichedAuftraege) => {
    const prev = !!a.fields.dringend;
    const apply = (v: boolean) =>
      setAuftraege(list => list.map(x => (x.record_id === a.record_id ? { ...x, fields: { ...x.fields, dringend: v } } : x)));
    apply(!prev);
    const title = a.fields.titel ?? '';
    LivingAppsService.updateAuftraegeEntry(a.record_id, { dringend: !prev })
      .then(() => undoToast(prev ? tx`${title} — nicht mehr dringend` : tx`${title} — als dringend markiert`, () => {
        apply(prev);
        void LivingAppsService.updateAuftraegeEntry(a.record_id, { dringend: prev }).catch(() => fetchAll());
      }))
      .catch(() => { apply(prev); fetchAll(); });
  };

  const crud = useEntityCrud(data);
  const auftraege = crud.enriched.auftraege;
  const arbeitszeiten = crud.enriched.arbeitszeiten;

  const weekInterval = useMemo(() => ({
    start: startOfWeek(clock, { weekStartsOn: 1 }),
    end: endOfWeek(clock, { weekStartsOn: 1 }),
  }), [clock]);

  const isOpen = (a: EnrichedAuftraege) => lookupKey(a.fields.status) !== 'abgeschlossen';
  const inWeek = (a: EnrichedAuftraege) => {
    if (lookupKey(a.fields.status) === 'in_arbeit') return true;
    const s = parseDay(a.fields.startdatum);
    const e = parseDay(a.fields.enddatum);
    return (!!s && isWithinInterval(s, weekInterval)) || (!!e && isWithinInterval(e, weekInterval));
  };

  const open = auftraege.filter(isOpen);
  const week = auftraege.filter(a => isOpen(a) && inWeek(a));
  const unscheduled = open.filter(a => !a.fields.startdatum);
  const urgent = open.filter(a => a.fields.dringend);

  const visible = useMemo(() => {
    if (filter === 'week') return auftraege.filter(a => a.fields.status && isOpen(a) && inWeek(a));
    if (filter === 'unscheduled') return auftraege.filter(a => isOpen(a) && !a.fields.startdatum);
    return auftraege;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auftraege, filter, weekInterval]);

  const columns: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({ key: o.key, label: o.label }));
  const cards: KanbanCard[] = visible
    .slice()
    .sort((a, b) => (a.fields.startdatum ?? '9').localeCompare(b.fields.startdatum ?? '9'))
    .map(a => ({
      id: `auftrag:${a.record_id}`,
      column: lookupKey(a.fields.status) ?? statusKeys[0] ?? '',
      title: a.fields.titel ?? tx('Ohne Titel'),
      subtitle: (
        <>
          {a.fields.dringend && <span className="font-medium text-destructive">{tx('Dringend')} · </span>}
          {a.kundeName || tx('Ohne Kunde')}
          {a.fields.startdatum ? ` · ${formatDate(a.fields.startdatum)}` : ''}
        </>
      ),
    }));

  const openAuftrag = (id: string) => {
    const a = data.auftraege.find(x => x.record_id === id);
    if (a) crud.auftraege.openDetail(a);
  };

  const statusWord = (a: EnrichedAuftraege) => (
    <span className="text-muted-foreground">
      <span className={a.fields.dringend ? 'font-medium text-destructive' : 'font-medium'}>
        {a.fields.dringend ? tx('Dringend') : a.fields.status?.label}
      </span>
      {` · ${a.kundeName || tx('Ohne Kunde')}`}
    </span>
  );

  const recentTimes = arbeitszeiten
    .slice()
    .sort((a, b) => (b.fields.datum ?? '').localeCompare(a.fields.datum ?? '') || b.createdat.localeCompare(a.createdat))
    .slice(0, 8);

  const todayWeekdayLabel = format(clock, 'EEEE, d. MMMM', { locale: dateFnsLocale() });
  const weekNames = namen(week.map(a => a.kundeName).filter(Boolean));
  const contextLine = open.length === 0
    ? tx('Aktuell ist kein Auftrag offen — Zeit für den nächsten Kunden.')
    : week.length > 0 && weekNames
      ? tx`Diese Woche laufen die Aufträge von ${weekNames}.`
      : tx`Diese Woche ist nichts eingeplant — ${countOf('auftraege', open.length, appLabel('auftraege'))} warten noch.`;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{todayWeekdayLabel} · {contextLine}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a href="#/intents/arbeitszeit-buchen"><IconClock size={16} className="shrink-0" />{tx('Arbeitszeit buchen')}</a>
          </Button>
          <Button asChild>
            <a href="#/intents/auftrag-planen"><IconPlus size={16} className="shrink-0" />{tx('Auftrag planen')}</a>
          </Button>
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={urgent.length > 0 && (
          <HeroBanner
            icon={<IconAlertTriangle size={18} />}
            action={{ label: tx('Ersten öffnen'), onClick: () => openAuftrag(urgent[0].record_id) }}
          >
            <b>{countOf('auftraege', urgent.length, appLabel('auftraege'))}</b> {tx('dringend')}: {namen(urgent.map(a => a.fields.titel ?? ''))} — {tx`aktuell „${urgent[0].fields.status?.label ?? ''}“`}.
          </HeroBanner>
        )}
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Laufen diese Woche')}
              value={week.length}
              icon={<IconCalendarWeek size={18} className="text-muted-foreground" />}
              tone={week.length > 0 ? 'primary' : 'default'}
              onClick={() => setFilter(f => (f === 'week' ? 'all' : 'week'))}
              active={filter === 'week'}
            />
            <StatStripItem
              title={tx('Ohne Starttermin')}
              value={unscheduled.length}
              icon={<IconClockOff size={18} className="text-muted-foreground" />}
              tone={unscheduled.length > 0 ? 'warning' : 'default'}
              onClick={() => setFilter(f => (f === 'unscheduled' ? 'all' : 'unscheduled'))}
              active={filter === 'unscheduled'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={cards}
            columns={columns}
            defaultCollapsed={['abgeschlossen']}
            onCardClick={c => openAuftrag(c.id.split(':')[1])}
            onAddCard={column => crud.auftraege.canWrite && crud.auftraege.openCreate({ status: column })}
          />
        }
        aside={
          <>
            <WorkList
              title={tx('Diese Woche')}
              icon={<IconCalendarWeek size={16} />}
              items={week
                .slice()
                .sort((a, b) => (a.fields.startdatum ?? '9').localeCompare(b.fields.startdatum ?? '9'))
                .map(a => ({
                  id: a.record_id,
                  title: a.fields.titel ?? tx('Ohne Titel'),
                  secondLine: <>{statusWord(a)}{a.fields.startdatum ? <span className="text-muted-foreground">{` · ${formatDate(a.fields.startdatum)}`}</span> : null}</>,
                  action: {
                    label: a.fields.dringend ? tx('Nicht dringend') : tx('Dringend'),
                    onClick: () => toggleDringend(a),
                  },
                }))}
              onItemClick={openAuftrag}
              empty={{
                text: tx('Diese Woche läuft kein Auftrag.'),
                action: crud.auftraege.canWrite ? { label: tx('Auftrag anlegen'), onClick: () => crud.auftraege.openCreate({}) } : undefined,
              }}
            />
            <WorkList
              title={tx('Zuletzt gebuchte Arbeitszeiten')}
              icon={<IconClock size={16} />}
              items={recentTimes.map(z => ({
                id: z.record_id,
                title: z.auftragName || tx('Ohne Auftrag'),
                secondLine: (
                  <span className="text-muted-foreground">
                    {`${z.mitarbeiterName || tx('Ohne Mitarbeiter')} · ${z.fields.stunden ?? 0} h`}
                    {z.fields.datum ? ` · ${formatDate(z.fields.datum)}` : ''}
                    {z.fields.taetigkeit ? ` · ${z.fields.taetigkeit}` : ''}
                  </span>
                ),
              }))}
              onItemClick={id => {
                const z = data.arbeitszeiten.find(x => x.record_id === id);
                if (z) crud.arbeitszeiten.openDetail(z);
              }}
              empty={{ text: tx('Noch keine Arbeitszeit gebucht.') }}
            />
          </>
        }
      />
      {crud.surfaces}
    </div>
  );
}
