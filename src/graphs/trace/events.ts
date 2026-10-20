/**
 * Execution event recording for graph and game-tree algorithms.
 *
 * Algorithms execute once, to completion, emitting a deterministic event list.
 * Playback is an index into that list — nothing here is aware of React or of
 * any rendering library.
 *
 * Unlike `trees/trace/events.ts` (free-form messages), every event here has a
 * typed payload plus a human-readable `message`, so tests can assert on
 * structure while the UI reads the message.
 */

import { AlgorithmEvent } from '../core/types';

export class EventLog {
    private readonly entries: AlgorithmEvent[] = [];

    push(event: AlgorithmEvent): void {
        this.entries.push(event);
    }

    all(): AlgorithmEvent[] {
        return [...this.entries];
    }
}
