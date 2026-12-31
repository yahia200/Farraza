/**
 * An outage of the embedder that only this test sees. The embedder refuses every call that holds
 * `outage.word` and answers all others, so where the word stands decides what fails:
 *
 * - in one Application's `cvText`: the scoring of that Application only;
 * - in the text of a Requirement: the scoring of every Application of that Job, as if the embedder were down.
 *
 * A Requirement is only sent once for each version of the Requirements, because its vector is stored. So
 * a word in a Requirement must be in one that is saved after the outage began. A CV is sent for every scoring.
 */
import { randomUUID } from 'node:crypto';
import { EMBEDDER_URL } from '../setup/settings.ts';

export interface Outage {
  /** Shorter than the overlap of two CV chunks (24 characters), so one chunk always holds all of it. */
  word: string;
  end(): Promise<void>;
}

export async function startOutage(): Promise<Outage> {
  const word = `outage-${randomUUID().slice(0, 8)}`;
  const send = async (method: string) => {
    const response = await fetch(`${EMBEDDER_URL}/failing/${word}`, { method });
    if (!response.ok) throw new Error(`The fake embedder answered ${response.status} to ${method} /failing/${word}.`);
  };
  await send('PUT');
  return { word, end: () => send('DELETE') };
}
