/**
 * Auftrag planen — 5-Schritt-Wizard mit Prüfung.
 * Steps: 1) Kunden wählen → 2) Titel & Beschreibung → 3) Zeitraum & Angebotssumme → 4) Mitarbeiter & Dringend → 5) Status → Prüfen & anlegen.
 * Reads: kunden, mitarbeiter. Writes: auftraege (via useAuftragPlanenFlow).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, Field, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { Field } from '@/components/blocks/Field';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup } from '@/lib/journey';
import { useAuftragPlanenFlow } from '@/lib/journey/flows/AuftragPlanen';
import { tx } from '@/i18n';

export default function AuftragPlanenPage() {
  const [step, setStep] = useState(1);
  const flow = useAuftragPlanenFlow({
    steps: { kunde: 1, titel: 2, beschreibung: 2, startdatum: 3, enddatum: 3, angebotssumme: 3, mitarbeiter: 4, dringend: 4, status: 5 },
    items: {
      kunde: k => ({
        id: k.id,
        title: `${fieldText(k, 'kunde_vorname')} ${fieldText(k, 'kunde_nachname')}`.trim(),
        subtitle: fieldText(k, 'ort'),
      }),
      mitarbeiter: m => ({
        id: m.id,
        title: `${fieldText(m, 'mitarbeiter_vorname')} ${fieldText(m, 'mitarbeiter_nachname')}`.trim(),
        subtitle: fieldLookup(m, 'rolle')?.label,
      }),
    },
  });

  return (
    <IntentWizardShell
      title={tx('Auftrag planen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Lege einen neuen Auftrag für einen Kunden an.'),
        needs: [tx('Kunde'), tx('Titel des Auftrags'), tx('Zeitraum und Angebotssumme')],
      }}
    >
      <WizardStep label={tx('Kunde')} description={tx('Für welchen Kunden ist der Auftrag?')}>
        <EntitySelectStep
          {...flow.picks.kunde.select}
          {...flow.pick('kunde')}
          searchPlaceholder={tx('Name oder Ort …')}
        />
      </WizardStep>

      <WizardStep label={tx('Titel')} description={tx('Gib dem Auftrag einen Titel und beschreibe ihn kurz.')}>
        <div className="space-y-4">
          <Bound form={flow.forms.auftraege} name="titel" />
          <Bound form={flow.forms.auftraege} name="beschreibung" rows={4} />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Zeitraum')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Zeitraum')} description={tx('Wann beginnt und endet der Auftrag, und was ist angeboten?')}>
        <div className="space-y-4">
          <Bound form={flow.forms.auftraege} name="startdatum" />
          <Bound form={flow.forms.auftraege} name="enddatum" />
          <Bound form={flow.forms.auftraege} name="angebotssumme" hint={tx('In Euro, z. B. 2500')} />
          <StepNav
            onBack={() => setStep(2)}
            onNext={() => flow.validateStep(3)}
            nextStepLabel={tx('Mitarbeiter')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Mitarbeiter')} description={tx('Wer ist zuständig? Markiere den Auftrag bei Bedarf als dringend.')}>
        <div className="space-y-4">
          <Field form={flow.forms.auftraege} name="mitarbeiter">
            <EntitySelectStep
              {...flow.picks.mitarbeiter.select}
              {...flow.pick('mitarbeiter')}
              searchPlaceholder={tx('Name suchen …')}
            />
          </Field>
          <Bound form={flow.forms.auftraege} name="dringend" />
          <StepNav
            onBack={() => setStep(3)}
            onNext={() => flow.validateStep(4)}
            nextStepLabel={tx('Status')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Status')} description={tx('In welchem Stand befindet sich der Auftrag?')}>
        <div className="space-y-4">
          <Bound form={flow.forms.auftraege} name="status" />
          <StepNav
            onBack={() => setStep(4)}
            onNext={() => flow.validateStep(5)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            whatHappensNext={tx('Der Auftrag wird angelegt und steht danach für die Arbeitszeiterfassung bereit.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          next={[
            { label: tx('Arbeitszeit buchen'), href: '#/intents/arbeitszeit-buchen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
          whatHappensNext={tx('Du kannst jetzt Arbeitszeit auf diesen Auftrag buchen.')}
        />
      )}
    </IntentWizardShell>
  );
}
