/**
 * pages — the plan's DESIGNED public pages as data: ONE spec per page (`orchestrator/pagespec.py`), generated
 * from plan + structure. Its parts are in the plural (sources with their role, creates, selections,
 * counters, previews, extras); `src/config/entries.ts` and `src/config/lists.ts` are VIEWS of it.
 */
import type { PageSpec } from '@/lib/journey/pageSpec';

/** slug → the page's spec. Empty when the plan has no designed page shape. */
export const PAGES: Record<string, PageSpec> = {
  "malerarbeiten-anfrage": {
    "slug": "malerarbeiten-anfrage",
    "shape": "entry",
    "frame": {
      "link": null
    },
    "sources": [],
    "creates": [
      {
        "role": "parent",
        "entity": "kunden",
        "fields": [
          {
            "key": "email",
            "required": false
          },
          {
            "key": "telefon",
            "required": false
          },
          {
            "key": "kunde_vorname",
            "required": true
          },
          {
            "key": "kunde_nachname",
            "required": true
          }
        ],
        "systemFields": [],
        "deviceFields": [],
        "keyField": null,
        "ref": "kunde"
      },
      {
        "role": "main",
        "entity": "auftraege",
        "fields": [
          {
            "key": "startdatum",
            "required": false
          },
          {
            "key": "beschreibung",
            "required": false
          }
        ],
        "systemFields": [],
        "deviceFields": [],
        "keyField": null,
        "linkRef": null,
        "shownRef": null
      }
    ],
    "selections": [],
    "counters": [],
    "previews": [],
    "extras": [],
    "reads": {},
    "choices": []
  }
};
