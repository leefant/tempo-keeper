import type { MessageKey } from '../i18n';
import { HeuristicClassifier } from './heuristic';
import type { Classifier } from './types';

interface ClassifierEntry {
  id: string;
  labelKey: MessageKey;
  /** null = listed in the UI but not implemented yet */
  create: (() => Classifier) | null;
}

/** All detection methods. The popup builds its selector from this list. */
export const CLASSIFIERS = [
  { id: 'heuristic', labelKey: 'classifier.heuristic', create: () => new HeuristicClassifier() },
  { id: 'yamnet', labelKey: 'classifier.yamnet', create: null },
] as const satisfies readonly ClassifierEntry[];

export type ClassifierId = (typeof CLASSIFIERS)[number]['id'];
export const DEFAULT_CLASSIFIER_ID: ClassifierId = 'heuristic';

export function isClassifierId(id: unknown): id is ClassifierId {
  return CLASSIFIERS.some((c) => c.id === id && c.create !== null);
}

export function createClassifier(id: ClassifierId): Classifier {
  const entry: ClassifierEntry | undefined = CLASSIFIERS.find((c) => c.id === id);
  const create = entry?.create ?? CLASSIFIERS[0].create;
  return create();
}
