import assert from 'node:assert/strict';
import { testDatabase } from '../../scripts/testing/database.mjs';
import { waitForAdvisoryWaiters } from './locks.mjs';

const capture=promise=>promise.then(value=>({value}),error=>({error}));
const refund=(client,id)=>client.query('SELECT * FROM public.refund_ai_operation($1::uuid)',[id]);
const admit=(client,subject,key)=>client.query('SELECT * FROM public.begin_ai_operation($1,$2,$3,$4)',
  [subject,'chat_message',key,'resolved-input']);

async function actor(role='service_role') {
  const client=testDatabase();
  try {
    await client.connect();
    await client.query("SET statement_timeout='5s'; SET lock_timeout='4s'; SET idle_in_transaction_session_timeout='15s'");
    if (role) await client.query(`SET ROLE ${role}`);
    return {client,pid:(await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid};
  } catch(error) { await client.end(); throw error; }
}

async function seed(admin,subject) {
  await admin.query('INSERT INTO public.profiles(id,email,credit_balance) VALUES ($1,$2,2)',[subject,subject+'@example.test']);
  await admin.query("INSERT INTO public.credit_entries(id,owner_id,delta,reason) VALUES ($1,$2,2,'signup_grant')",['SIGNUP#'+subject,subject]);
  const caller=await actor();
  try { return (await admit(caller.client,subject,'original')).rows[0]; }
  finally { await caller.client.end(); }
}

async function wallet(admin,subject,balance,refunds) {
  assert.deepEqual((await admin.query(`SELECT p.credit_balance,
    (SELECT sum(e.delta)::integer FROM public.credit_entries e WHERE e.owner_id=p.id) AS ledger_balance,
    (SELECT count(*)::integer FROM public.credit_entries e WHERE e.owner_id=p.id AND e.reason='refund') AS refunds
    FROM public.profiles p WHERE p.id=$1`,[subject])).rows,
  [{credit_balance:balance,ledger_balance:balance,refunds}]);
}

// Start the winner's transaction first; prove the other backend waits for its
// subject lock, then release by COMMIT/ROLLBACK. No timing-based race claims.
async function ordered(admin,first,second,release='COMMIT') {
  const winner=await actor(),loser=await actor();
  let pending;
  try {
    await winner.client.query('BEGIN');
    const firstResult=await first(winner.client);
    pending=capture(second(loser.client));
    await waitForAdvisoryWaiters(admin,[loser.pid]);
    await winner.client.query(release);
    const result=await pending;
    assert.equal(result.error,undefined);
    assert.equal((await winner.client.query('SELECT current_user AS role')).rows[0].role,'service_role');
    return [firstResult,result.value];
  } finally {
    await winner.client.query('ROLLBACK');
    if(pending) await pending;
    await Promise.all([winner.client.end(),loser.client.end()]);
  }
}

export async function refundCommitChecks(admin) {
  for (const release of ['COMMIT','ROLLBACK']) {
    const subject='refund-duplicate-'+release.toLowerCase();
    const op=await seed(admin,subject);
    const [first,second]=await ordered(admin,c=>refund(c,op.operation_id),c=>refund(c,op.operation_id),release);
    assert.equal(first.rows[0].refunded,true);
    assert.equal(second.rows[0].refunded,release==='ROLLBACK');
    assert.equal(second.rows[0].status,'refunded');
    await wallet(admin,subject,2,1);
  }

  for (const winner of ['refund','admission']) {
    const subject='refund-spend-'+winner;
    const op=await seed(admin,subject);
    const compensate=c=>refund(c,op.operation_id);
    const spend=c=>admit(c,subject,'second');
    const results=await ordered(admin,winner==='refund'?compensate:spend,winner==='refund'?spend:compensate);
    assert.equal(results[winner==='refund'?0:1].rows[0].refunded,true);
    assert.equal(results[winner==='admission'?0:1].rows[0].replay,false);
    await wallet(admin,subject,1,1);
  }

  // Synthetic terminal writer models only the agreed lock/conditional update
  // protocol. This does not claim a working result/message finalization RPC.
  for (const winner of ['success','refund']) {
    const subject='refund-terminal-'+winner;
    const op=await seed(admin,subject);
    const terminal=await actor(null),compensator=await actor();
    let waiting;
    try {
      if(winner==='success') {
        await terminal.client.query('BEGIN');
        await terminal.client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,42))',[subject]);
        await terminal.client.query('SELECT id FROM public.profiles WHERE id=$1 FOR UPDATE',[subject]);
        await terminal.client.query("UPDATE app.ai_operations SET status='succeeded' WHERE id=$1 AND status='pending'",[op.operation_id]);
        waiting=capture(refund(compensator.client,op.operation_id));
        await waitForAdvisoryWaiters(admin,[compensator.pid]);
        await terminal.client.query('COMMIT');
        const result=await waiting;
        assert.equal(result.error,undefined);
        assert.deepEqual(result.value.rows,[{operation_id:op.operation_id,status:'succeeded',balance:1,refunded:false}]);
        await wallet(admin,subject,1,0);
      } else {
        await compensator.client.query('BEGIN');
        await refund(compensator.client,op.operation_id);
        await terminal.client.query('BEGIN');
        waiting=capture(terminal.client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,42))',[subject]));
        await waitForAdvisoryWaiters(admin,[terminal.pid]);
        await compensator.client.query('COMMIT');
        assert.equal((await waiting).error,undefined);
        await terminal.client.query('SELECT id FROM public.profiles WHERE id=$1 FOR UPDATE',[subject]);
        assert.equal((await terminal.client.query("UPDATE app.ai_operations SET status='succeeded' WHERE id=$1 AND status='pending'",[op.operation_id])).rowCount,0);
        await terminal.client.query('COMMIT');
        await wallet(admin,subject,2,1);
      }
    } finally {
      // Release both potential winners before waiting for the captured loser.
      await compensator.client.query('ROLLBACK');
      await terminal.client.query('ROLLBACK');
      if(waiting) await waiting;
      await Promise.all([terminal.client.end(),compensator.client.end()]);
    }
  }

  const subject='refund-deletion-recheck';
  const op=await seed(admin,subject);
  const deleting=await actor(null),compensator=await actor();
  let waiting;
  try {
    await deleting.client.query('BEGIN');
    await deleting.client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,42))',[subject]);
    waiting=capture(refund(compensator.client,op.operation_id));
    await waitForAdvisoryWaiters(admin,[compensator.pid]);
    await deleting.client.query('DELETE FROM public.credit_entries WHERE owner_id=$1',[subject]);
    await deleting.client.query('DELETE FROM app.ai_operations WHERE owner_id=$1',[subject]);
    await deleting.client.query('DELETE FROM public.profiles WHERE id=$1',[subject]);
    await deleting.client.query('COMMIT');
    assert.equal((await waiting).error?.message,'OPERATION_NOT_FOUND');
    assert.equal((await admin.query('SELECT count(*)::integer AS n FROM public.profiles WHERE id=$1',[subject])).rows[0].n,0);
    assert.equal((await admin.query('SELECT count(*)::integer AS n FROM public.credit_entries WHERE owner_id=$1',[subject])).rows[0].n,0);
  } finally {
    await deleting.client.query('ROLLBACK');
    if(waiting) await waiting;
    await Promise.all([deleting.client.end(),compensator.client.end()]);
  }
  return {duplicateCommit:'passed',duplicateRollback:'passed',refundBeforeSpend:'passed',
    spendBeforeRefund:'passed',syntheticSuccessBeforeRefund:'passed',
    refundBeforeSyntheticSuccess:'passed',deletionRecheck:'passed'};
}
