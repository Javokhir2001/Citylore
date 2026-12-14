import { setTimeout as delay } from 'node:timers/promises';

export async function waitForAdvisoryWaiters(admin,pids) {
  const deadline=Date.now()+2000;
  while (true) {
    const count=(await admin.query(`SELECT count(*)::integer AS count FROM pg_locks
      WHERE pid=ANY($1::integer[]) AND locktype='advisory' AND NOT granted`,[pids])).rows[0].count;
    if (count===pids.length) return;
    if (Date.now()>=deadline) throw new Error('Expected advisory-lock barrier was not observed');
    // Poll actual lock state, not elapsed sleep, to establish the interleaving.
    await delay(10);
  }
}
