// Generated from the plan — the page „malerarbeiten-anfrage“: its workings are the hook, its look the block list.
import { DesignedPage, type BlockDrawers } from '@/components/public/DesignedPage';
import { DesignedEntry } from '@/components/public/DesignedEntry';
import { PAGE_BLOCKS } from '@/config/designs';
import { useMalerarbeitenAnfragePage } from '@/lib/journey/pages/MalerarbeitenAnfrage';

// the drawers of the block types this page has — nothing else is loaded with it
const DRAW = { entry: DesignedEntry } as unknown as BlockDrawers;

export default function MalerarbeitenAnfrage() {
  return <DesignedPage slug="malerarbeiten-anfrage" blocks={PAGE_BLOCKS['malerarbeiten-anfrage']} page={useMalerarbeitenAnfragePage()} draw={DRAW} />;
}
