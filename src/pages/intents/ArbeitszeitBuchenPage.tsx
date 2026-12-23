/**
 * Arbeitszeit buchen — 4-Schritt-Wizard mit Prüfen-Schritt.
 * Steps: 1) Offenen Auftrag wählen → 2) Mitarbeiter wählen → 3) Datum, Stunden, Tätigkeit
 *        → 4) Optional Material erfassen → 5) Prüfen & buchen.
 * Reads: auftraege, mitarbeiter. Writes: arbeitszeiten, material (je Eintrag ein Datensatz).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, ListEntries, StepNav, SummaryStep, SuccessStep.
 */
import { useEffect, useRef, useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { ListEntries } from '@/components/blocks/ListEntries';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup, fieldDate } from '@/lib/journey';
import { useArbeitszeitBuchenFlow } from '@/lib/journey/flows/ArbeitszeitBuchen';
import { tx } from '@/i18n';

export default function ArbeitszeitBuchenPage() {
  const [step, setStep] = useState(1);
  const auftragRef = useRef<string>('');

  const flow = useArbeitszeitBuchenFlow({
    steps: { auftrag: 1, mitarbeiter: 2, datum: 3, stunden: 3, taetigkeit: 3, bezeichnung: 4, menge: 4, einzelpreis: 4 },
    items: {
      auftrag: (r, ctx) => ({
        id: r.id,
        title: fieldText(r, 'titel'),
        subtitle: [ctx.ref('kunde'), fieldLookup(r, 'status')?.label, fieldDate(r, 'startdatum')].filter(Boolean).join(' · '),
      }),
      mitarbeiter: r => ({
        id: r.id,
        title: `${fieldText(r, 'mitarbeiter_vorname')} ${fieldText(r, 'mitarbeiter_nachname')}`.trim(),
        subtitle: fieldLookup(r, 'rolle')?.label ?? '',
      }),
    },
    check: () => (auftragRef.current ? null : tx('Bitte zuerst einen offenen Auftrag wählen.')),
  });

  const auftragId = flow.forms.arbeitszeiten.get('auftrag');
  const materialAuftrag = flow.forms.material.get('auftrag');
  auftragRef.current = typeof auftragId === 'string' ? auftragId : '';

  // das Material gehört immer zum gewählten Auftrag — auch nach dem Hinzufügen eines Eintrags
  useEffect(() => {
    if (typeof auftragId === 'string' && auftragId && materialAuftrag !== auftragId) {
      flow.forms.material.prefill('auftrag', auftragId);
    }
  });

  const materialForm = flow.forms.material;
  const editorFilled = ['bezeichnung', 'menge', 'einzelpreis'].some(k => {
    const v = materialForm.values[k];
    return v !== undefined && v !== null && v !== '';
  });
  const total = flow.lists.material.entries.reduce((sum, e) => {
    const menge = Number(e.values.menge ?? 0);
    const preis = Number(e.values.einzelpreis ?? 0);
    return sum + (Number.isFinite(menge) && Number.isFinite(preis) ? menge * preis : 0);
  }, 0);

  const restart = () => { flow.reset(); setStep(1); };

  return (
    <IntentWizardShell
      title={tx('Arbeitszeit buchen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Buche Stunden eines Mitarbeiters auf einen laufenden Auftrag.'),
        needs: [tx('Auftrag und Mitarbeiter'), tx('Datum und Stunden'), tx('Optional: verbrauchtes Material')],
      }}
    >
      <WizardStep label={tx('Auftrag')} description={tx('Auf welchen laufenden Auftrag sollen die Stunden gebucht werden?')}>
        <EntitySelectStep
          {...flow.picks.auftrag.select}
          {...flow.pick('auftrag')}
          searchPlaceholder={tx('Auftrag suchen …')}
          emptyText={tx('Es gibt keinen beauftragten oder laufenden Auftrag.')}
        />
      </WizardStep>

      <WizardStep label={tx('Mitarbeiter')} description={tx('Wer hat gearbeitet?')} needs={['auftrag']}>
        <EntitySelectStep
          {...flow.picks.mitarbeiter.select}
          {...flow.pick('mitarbeiter')}
          searchPlaceholder={tx('Name suchen …')}
          avatar="initials"
        />
      </WizardStep>

      <WizardStep label={tx('Arbeitszeit')} description={tx('Wann, wie lange und was wurde gemacht?')} needs={['auftrag', 'mitarbeiter']}>
        <div className="space-y-4">
          <Bound form={flow.forms.arbeitszeiten} name="datum" />
          <Bound form={flow.forms.arbeitszeiten} name="stunden" hint={tx('Z. B. 7,5')} />
          <Bound form={flow.forms.arbeitszeiten} name="taetigkeit" />
          <StepNav
            onBack={() => setStep(2)}
            onNext={() => flow.validateStep(3)}
            nextStepLabel={tx('Material')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Material')} description={tx('Optional: verbrauchtes Material mit Menge und Einzelpreis erfassen.')} needs={['auftrag']}>
        <div className="space-y-4">
          <ListEntries list={flow.lists.material}>
            <Bound form={materialForm} name="bezeichnung" />
            <Bound form={materialForm} name="menge" />
            <Bound form={materialForm} name="einzelpreis" />
          </ListEntries>
          {total > 0 && (
            <div className="rounded-md bg-muted p-3 text-sm flex items-center justify-between gap-2">
              <span className="text-muted-foreground">{tx('Materialkosten bisher')}</span>
              <span className="font-semibold">{total.toLocaleString(undefined, { style: 'currency', currency: 'EUR' })}</span>
            </div>
          )}
          <StepNav
            onBack={() => setStep(3)}
            onNext={() => (editorFilled ? flow.lists.material.add() : true)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            whatHappensNext={tx('Die Stunden und das Material werden dem Auftrag zugeordnet.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          next={[
            { label: tx('Weitere Arbeitszeit buchen'), onClick: restart },
            { label: tx('Auftrag planen'), href: '#/intents/auftrag-planen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
