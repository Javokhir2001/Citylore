import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { testDatabase } from '../../scripts/testing/database.mjs';

async function actor(subject, transactional = false) {
  const client = testDatabase();
  try {
    await client.connect();
    if (transactional) await client.query('BEGIN');
    await client.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[subject]);
    await client.query('SET ROLE authenticated');
    const pid = (await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    return {client,pid};
  } catch (error) {
    await client.end();
    throw error;
  }
}

async function waitForAdvisoryWaiters(admin,pids) {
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

const capture=(promise)=>promise.then(value=>({value}),error=>({error}));

export async function bootstrapCommitChecks(admin) {
  let first,second;
  const pending=[];
  try {
    first=await actor('race-subject');
    second=await actor('race-subject');
    await admin.query('BEGIN');
    await admin.query("SELECT pg_advisory_xact_lock(hashtextextended('race-subject',42))");
    pending.push(capture(first.client.query('SELECT * FROM public.ensure_profile()')));
    pending.push(capture(second.client.query('SELECT * FROM public.ensure_profile()')));
    await waitForAdvisoryWaiters(admin,[first.pid,second.pid]);
    await admin.query('COMMIT');
    const outcomes=await Promise.all(pending);
    for (const result of outcomes) {
      assert.equal(result.error,undefined);
      assert.equal(result.value.rows[0].credit_balance,20);
      assert.equal(result.value.rows[0].id,'race-subject');
    }
    assert.equal((await admin.query("SELECT count(*)::integer AS count FROM public.credit_entries WHERE owner_id='race-subject'")).rows[0].count,1);
    assert.equal((await admin.query("SELECT credit_balance FROM public.profiles WHERE id='race-subject'")).rows[0].credit_balance,20);
  } finally {
    await admin.query('ROLLBACK');
    await Promise.all(pending);
    await first?.client.end();
    await second?.client.end();
  }

  const rollback=await actor('rollback-subject',true);
  try {
    assert.equal((await rollback.client.query('SELECT * FROM public.ensure_profile()')).rows[0].credit_balance,20);
    await rollback.client.query('ROLLBACK');
    assert.equal((await admin.query("SELECT count(*)::integer AS count FROM public.profiles WHERE id='rollback-subject'")).rows[0].count,0);
    assert.equal((await admin.query("SELECT count(*)::integer AS count FROM public.credit_entries WHERE owner_id='rollback-subject'")).rows[0].count,0);
  } finally { await rollback.client.end(); }

  const blocked=await actor('deleting-subject');
  let blockedResult;
  try {
    await admin.query('BEGIN');
    await admin.query("SELECT pg_advisory_xact_lock(hashtextextended('deleting-subject',42))");
    await admin.query("INSERT INTO app.deleted_subjects(subject) VALUES ('deleting-subject')");
    blockedResult=capture(blocked.client.query('SELECT * FROM public.ensure_profile()'));
    await waitForAdvisoryWaiters(admin,[blocked.pid]);
    await admin.query('COMMIT');
    const result=await blockedResult;
    assert.equal(result.error?.message,'ACCOUNT_DELETING');
    assert.equal((await admin.query("SELECT count(*)::integer AS count FROM public.profiles WHERE id='deleting-subject'")).rows[0].count,0);
    assert.equal((await admin.query("SELECT count(*)::integer AS count FROM public.credit_entries WHERE owner_id='deleting-subject'")).rows[0].count,0);
  } finally {
    await admin.query('ROLLBACK');
    if (blockedResult) await blockedResult;
    await blocked.client.end();
  }
  let creator,deleter,waiting;
  try {
    creator=await actor('owner-b',true);
    assert.equal((await creator.client.query('SELECT * FROM public.ensure_profile()')).rows[0].credit_balance,20);
    deleter=testDatabase();
    await deleter.connect();
    const pid=(await deleter.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    await deleter.query('BEGIN');
    waiting=capture(deleter.query("SELECT pg_advisory_xact_lock(hashtextextended('owner-b',42))"));
    await waitForAdvisoryWaiters(admin,[pid]);
    await creator.client.query('COMMIT');
    assert.equal((await waiting).error,undefined);
    assert.equal((await deleter.query("SELECT credit_balance FROM public.profiles WHERE id='owner-b'")).rows[0].credit_balance,20);
    assert.equal((await deleter.query("SELECT count(*)::integer AS count FROM public.credit_entries WHERE owner_id='owner-b'")).rows[0].count,1);
    await deleter.query('ROLLBACK');
  } finally {
    if (creator) await creator.client.query('ROLLBACK');
    if (waiting) await waiting;
    if (deleter) {
      await deleter.query('ROLLBACK');
      await deleter.end();
    }
    await creator?.client.end();
  }
  return {concurrentSignup:'passed',transactionRollback:'passed',
    tombstoneLockExclusion:'passed',bootstrapLockLifetime:'passed'};
}
