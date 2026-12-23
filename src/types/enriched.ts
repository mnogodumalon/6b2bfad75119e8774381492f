import type { Arbeitszeiten, Auftraege, Material } from './app';

export type EnrichedAuftraege = Auftraege & {
  kundeName: string;
  mitarbeiterName: string;
};

export type EnrichedArbeitszeiten = Arbeitszeiten & {
  auftragName: string;
  mitarbeiterName: string;
};

export type EnrichedMaterial = Material & {
  auftragName: string;
};
