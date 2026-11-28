import type { RecordingStatus } from './recording';

/** Messages from the popup to the content script of the active YouTube tab. */
export type PopupMessage = { type: 'recording:start' } | { type: 'recording:stop' } | { type: 'recording:status' };

export interface RecordingReply extends RecordingStatus {
  /** Set by recording:stop when a file was saved. */
  savedFile?: string;
  savedSamples?: number;
}

export function isPopupMessage(msg: unknown): msg is PopupMessage {
  return (
    typeof msg === 'object' &&
    msg !== null &&
    ['recording:start', 'recording:stop', 'recording:status'].includes((msg as { type?: string }).type ?? '')
  );
}
