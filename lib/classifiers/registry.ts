import type { MessageKey } from '../i18n';

/**
 * Catalogue of detection methods (metadata only — no implementations imported here, so the
 * popup and settings don't pull in DSP/ML code). Factories live in ./factory.ts.
 */
export const CLASSIFIERS = [
  { id: 'heuristic', labelKey: 'classifier.heuristic', available: true },
  { id: 'yamnet', labelKey: 'classifier.yamnet', available: true },
] as const satisfies readonly { id: string; labelKey: MessageKey; available: boolean }[];

export type ClassifierId = (typeof CLASSIFIERS)[number]['id'];
export const DEFAULT_CLASSIFIER_ID: ClassifierId = 'heuristic';

export function isClassifierId(id: unknown): id is ClassifierId {
  return CLASSIFIERS.some((c) => c.id === id && c.available);
}
