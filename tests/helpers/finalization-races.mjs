import assert from 'node:assert/strict';
import { testDatabase } from '../../scripts/testing/database.mjs';
import { waitForAdvisoryWaiters } from './locks.mjs';
const capture=promise=>promise.then(value=>({value}),error=>({error}));
const refund=(c,id)=>c.query('SELECT * FROM public.refund_ai_operation($1)',[id]);
const finish=(c,op,content='Winner')=>c.query('SELECT * FROM public.finalize_ai_operation($1,$2,$3::jsonb)',
  [op.id,'succeeded',JSON.stringify({conversation_id:op.conversation,content})]);
async function actor(role='service_role') {
  const client=testDatabase();
  try {
    await client.connect();
    await client.query("SET statement_timeout='5s'; SET lock_timeout='4s'; SET idle_in_transaction_session_timeout='15s'");
    if(role) await client.query(`SET ROLE ${role}`);
    return {client,pid:(await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid};
  } catch(error) {await client.end();throw error;}
}
async function seed(admin,subject) {
  await admin.query('INSERT INTO public.profiles(id,email,credit_balance) VALUES ($1,$2,2)',[subject,subject+'@example.test']);
  await admin.query("INSERT INTO public.credit_entries(id,owner_id,delta,reason) VALUES ($1,$2,2,'signup_grant')",['SIGNUP#'+subject,subject]);
  const conversation=(await admin.query('INSERT INTO public.conversations(owner_id) VALUES ($1) RETURNING id',[subject])).rows[0].id;
  const caller=await actor();
  try {
    const op=(await caller.client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5)',
      [subject,'chat_message','original','resolved-input',conversation])).rows[0];
    return {id:op.operation_id,subject,conversation};
  } finally {await caller.client.end();}
}
async function state(admin,op,status,balance,messages,refunds) {
  assert.deepEqual((await admin.query(`SELECT o.status,p.credit_balance,
    (SELECT sum(e.delta)::integer FROM public.credit_entries e WHERE e.owner_id=p.id) AS ledger_balance,
    (SELECT count(*)::integer FROM public.messages m WHERE m.operation_id=o.id) AS messages,
    (SELECT count(*)::integer FROM public.credit_entries e WHERE e.operation_id=o.id AND e.reason='refund') AS refunds
    FROM app.ai_operations o JOIN public.profiles p ON p.id=o.owner_id WHERE o.id=$1`,[op.id])).rows,
  [{status,credit_balance:balance,ledger_balance:balance,messages,refunds}]);
  const outputs=(await admin.query(`SELECT m.id,m.owner_id,m.conversation_id,m.role FROM public.messages m
    JOIN app.ai_operations o ON o.result_message_id=m.id WHERE o.id=$1`,[op.id])).rows;
  assert.equal(outputs.length,messages);
  if(messages) assert.deepEqual(outputs[0],{id:outputs[0].id,owner_id:op.subject,conversation_id:op.conversation,role:'assistant'});
}
async function ordered(admin,first,second,release) {
  const actors=[];
  let waiting;
  try {
    actors.push(await actor());actors.push(await actor());
    const [winner,loser]=actors;
    await winner.client.query('BEGIN');
    const firstResult=await first(winner.client);
    waiting=capture(second(loser.client));
    await waitForAdvisoryWaiters(admin,[loser.pid]);
    await winner.client.query(release);
    const secondResult=await waiting;
    assert.equal(secondResult.error,undefined);
    assert.equal((await winner.client.query('SELECT current_user AS role')).rows[0].role,'service_role');
    return [firstResult.rows[0],secondResult.value.rows[0]];
  } finally {
    try {if(actors[0]) await actors[0].client.query('ROLLBACK');}
    finally {
      if(waiting) await waiting;
      await Promise.all(actors.map(a=>a.client.end()));
    }
  }
}
export async function finalizationCommitChecks(admin) {
  const evidence={};
  for(const release of ['COMMIT','ROLLBACK']) {
    const op=await seed(admin,'finalize-duplicate-'+release.toLowerCase());
    const [first,second]=await ordered(admin,c=>finish(c,op,'First'),c=>finish(c,op,'Second'),release);
    assert.equal(first.replay,false);
    assert.equal(second.replay,release==='COMMIT');
    assert.equal(first.result_message_id===second.result_message_id,release==='COMMIT');
    await state(admin,op,'succeeded',1,1,0);
    assert.deepEqual((await admin.query('SELECT content FROM public.messages WHERE operation_id=$1',[op.id])).rows,
      [{content:release==='COMMIT'?'First':'Second'}]);
    evidence['duplicate'+release]='passed';
  }
  for(const winner of ['refund','finalize']) for(const release of ['COMMIT','ROLLBACK']) {
    const op=await seed(admin,'finalize-race-'+winner+'-'+release.toLowerCase());
    const compensate=c=>refund(c,op.id),succeed=c=>finish(c,op);
    await ordered(admin,winner==='refund'?compensate:succeed,winner==='refund'?succeed:compensate,release);
    const refunded=(winner==='refund')===(release==='COMMIT');
    await state(admin,op,refunded?'refunded':'succeeded',refunded?2:1,refunded?0:1,refunded?1:0);
    evidence[winner+'Wins'+release]='passed';
  }
  for(const winner of ['deletion','finalize']) {
    const op=await seed(admin,'finalize-lifecycle-'+winner);
    const actors=[];let waiting;
    try {
      actors.push(await actor(null));actors.push(await actor());
      const [deleter,finalizer]=actors;
      if(winner==='deletion') {
        await deleter.client.query('BEGIN');
        await deleter.client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,42))',[op.subject]);
        await deleter.client.query('INSERT INTO app.deleted_subjects(subject) VALUES ($1)',[op.subject]);
        waiting=capture(finish(finalizer.client,op));
        await waitForAdvisoryWaiters(admin,[finalizer.pid]);
        await deleter.client.query('COMMIT');
        assert.equal((await waiting).error?.message,'ACCOUNT_DELETING');
        await state(admin,op,'pending',1,0,0);
      } else {
        await finalizer.client.query('BEGIN');
        await finish(finalizer.client,op);
        await deleter.client.query('BEGIN');
        waiting=capture(deleter.client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,42))',[op.subject]));
        await waitForAdvisoryWaiters(admin,[deleter.pid]);
        await finalizer.client.query('COMMIT');
        assert.equal((await waiting).error,undefined);
        await state(deleter.client,op,'succeeded',1,1,0);
        await deleter.client.query('INSERT INTO app.deleted_subjects(subject) VALUES ($1)',[op.subject]);
        await deleter.client.query('COMMIT');
      }
      // A tombstoned result is not replayed to the caller after deletion wins.
      await assert.rejects(finish(finalizer.client,op),error=>error.message==='ACCOUNT_DELETING');
    } finally {
      try {if(actors[1]) await actors[1].client.query('ROLLBACK');}
      finally {
        try {if(actors[0]) await actors[0].client.query('ROLLBACK');}
        finally {if(waiting) await waiting;await Promise.all(actors.map(a=>a.client.end()));}
      }
    }
    evidence[winner+'LifecycleWins']='passed';
  }
  // Fresh restricted connection proves committed results visible only to owner.
  const reader=await actor('authenticated');
  try {
    await reader.client.query("SELECT set_config('request.jwt.claim.sub','finalize-duplicate-commit',false)");
    assert.deepEqual((await reader.client.query('SELECT content FROM public.messages')).rows,[{content:'First'}]);
    assert.equal((await reader.client.query('SELECT id FROM public.conversations')).rowCount,1);
  } finally {await reader.client.end();}
  evidence.freshOwnerRead='passed';
  return evidence;
}
