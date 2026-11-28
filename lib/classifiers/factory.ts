import { HeuristicClassifier } from './heuristic';
import type { ClassifierId } from './registry';
import type { Classifier } from './types';
import { YamnetClassifier } from './yamnet';

export interface ClassifierEnv {
  /** Resolves a path inside the extension package to a URL (browser.runtime.getURL). */
  resolveUrl: (path: string) => string;
}

export function createClassifier(id: ClassifierId, env: ClassifierEnv): Classifier {
  switch (id) {
    case 'yamnet':
      return new YamnetClassifier({ modelUrl: env.resolveUrl('/models/yamnet/model.json') });
    case 'heuristic':
    default:
      return new HeuristicClassifier();
  }
}
