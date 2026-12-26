import { connect } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

const answers = (port: number, host: string) =>
  new Promise<boolean>((resolve) => {
    const socket = connect(port, host);
    socket.once('error', () => resolve(false));
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
  });

/** Both addresses of `localhost`, because a server may listen on one only. */
export async function isPortInUse(port: number): Promise<boolean> {
  return (await Promise.all([answers(port, '127.0.0.1'), answers(port, '::1')])).includes(true);
}

/** Tries until `check` answers true, and says `what` never happened when the time is up. */
export async function waitUntil(what: string, check: () => Promise<boolean>, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Waited ${timeoutMs / 1000} seconds, but ${what}.`);
    await sleep(200);
  }
}
