// The screen router's glue (T14): one line per Screen value, so each
// sibling screen task (T15 briefing, T16 published/call, T17 reveal, T18
// summary) replaces exactly one line here with its own real component,
// without touching ScreenRouter.tsx itself.
import type { ComponentType } from 'react';
import type { Screen } from '../../game/store';
import { Lab } from './Lab';
import { Audit } from './Audit';
import { Reveal } from './Reveal';
import { Briefing } from './Briefing';
import { Published } from './Published';
import { Prereg } from './Prereg';
import SummaryScreen from './Summary';

export const SCREENS: Record<Screen, ComponentType> = {
  briefing: Briefing,
  lab: Lab,
  published: Published,
  audit: Audit,
  reveal: Reveal,
  summary: SummaryScreen,
  // T18: Prereg Mode's own screen, reached from 'briefing' via
  // chooseMode('prereg') rather than openData()'s 'lab' — see store.ts.
  prereg: Prereg,
};
