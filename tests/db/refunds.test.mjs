import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseSuite } from '../helpers/database.mjs';

const withDatabase = databaseSuite();

async function admitted(client, subject='owner-a', action='photo_id') {
  await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[subject]);
  await client.query('SET LOCAL ROLE authenticated');
  await client.query('SELECT * FROM public.ensure_profile()');
  await client.query('RESET ROLE');
  await client.query('SET LOCAL ROLE service_role');
  const operation=(await client.query('SELECT * FROM public.begin_ai_operation($1,$2,$3,$4)',
    [subject,action,'refund-request','resolved-input'])).rows[0];
  await client.query('RESET ROLE');
  return operation;
}

const refund=(client,id)=>client.query('SELECT * FROM public.refund_ai_operation($1::uuid)',[id]);

async function snapshot(client) {
  const result=await client.query(`SELECT
    (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]') FROM public.profiles p) AS profiles,
    (SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o.id),'[]') FROM app.ai_operations o) AS operations,
    (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.id),'[]') FROM public.credit_entries e) AS entries`);
  return result.rows;
}

async function rejected(client,id,message) {
  const before=await snapshot(client);
  await client.query('SET LOCAL ROLE service_role');
  await client.query('SAVEPOINT rejected_refund');
  await assert.rejects(refund(client,id),error=>error.code==='P0001' && error.message===message);
  await client.query('ROLLBACK TO SAVEPOINT rejected_refund');
  await client.query('RESET ROLE');
  assert.deepEqual(await snapshot(client),before);
}

test('a missing original debit cannot create free compensation',async()=>{
  await withDatabase(async client=>{
    const op=await admitted(client);
    await client.query("DELETE FROM public.credit_entries WHERE id=$1",['OP#'+op.operation_id]);
    await rejected(client,op.operation_id,'REFUND_INTEGRITY_ERROR');
  });
});

test('a refunded operation with a missing refund ledger entry fails closed',async()=>{
  await withDatabase(async client=>{
    const op=await admitted(client);
    // Corruption fixture, not a supported settlement transition.
    await client.query("UPDATE app.ai_operations SET status='refunded' WHERE id=$1",[op.operation_id]);
    await rejected(client,op.operation_id,'REFUND_INTEGRITY_ERROR');
  });
});

test('a failed operation is compensated once with explicit transition results',async()=>{
  await withDatabase(async client=>{
    const op=await admitted(client);
    await client.query("UPDATE app.ai_operations SET status='failed' WHERE id=$1",[op.operation_id]);
    await client.query('SET LOCAL ROLE service_role');
    assert.deepEqual((await refund(client,op.operation_id)).rows,
      [{operation_id:op.operation_id,status:'refunded',balance:20,refunded:true}]);
    assert.deepEqual((await refund(client,op.operation_id)).rows,
      [{operation_id:op.operation_id,status:'refunded',balance:20,refunded:false}]);
  });
});

for (const [id,message] of [[null,'INVALID_ARGUMENTS'],['00000000-0000-0000-0000-000000000000','OPERATION_NOT_FOUND']]) {
  test(`refund rejects ${message} without mutation`,async()=>{
    await withDatabase(async client=>{
      await admitted(client);
      await rejected(client,id,message);
    });
  });
}

test('successful operations cannot be refunded',async()=>{
  await withDatabase(async client=>{
    const op=await admitted(client);
    // This tests the refund terminal guard, not an implemented finalizer.
    await client.query("UPDATE app.ai_operations SET status='succeeded' WHERE id=$1",[op.operation_id]);
    const before=await snapshot(client);
    await client.query('SET LOCAL ROLE service_role');
    assert.deepEqual((await refund(client,op.operation_id)).rows,
      [{operation_id:op.operation_id,status:'succeeded',balance:18,refunded:false}]);
    await client.query('RESET ROLE');
    assert.deepEqual(await snapshot(client),before);
  });
});

test('compensation drains a deleting account without resurrecting or crediting another owner',async()=>{
  await withDatabase(async client=>{
    const a=await admitted(client);
    await admitted(client,'owner-b');
    await client.query("INSERT INTO app.deleted_subjects(subject) VALUES ('owner-a')");
    await client.query("DELETE FROM app.action_prices WHERE action='photo_id'");
    // JWT/session identity must not redirect server-only compensation.
    await client.query("SELECT set_config('request.jwt.claim.sub','owner-b',true)");
    await client.query('SET LOCAL ROLE service_role');
    assert.equal((await refund(client,a.operation_id)).rows[0].balance,20);
    await client.query('RESET ROLE');
    assert.deepEqual((await client.query('SELECT id,credit_balance FROM public.profiles ORDER BY id')).rows,
      [{id:'owner-a',credit_balance:20},{id:'owner-b',credit_balance:18}]);
    assert.deepEqual((await client.query("SELECT subject,state FROM app.deleted_subjects")).rows,
      [{subject:'owner-a',state:'draining'}]);
    assert.equal((await client.query("SELECT owner_id FROM public.credit_entries WHERE reason='refund'")).rows[0].owner_id,'owner-a');
  });
});

for (const role of ['anon','authenticated']) {
  test(`${role} cannot execute refund even with public schema usage`,async()=>{
    await withDatabase(async client=>{
      const op=await admitted(client);
      assert.equal((await client.query("SELECT has_schema_privilege($1,'public','USAGE') AS allowed",[role])).rows[0].allowed,true);
      assert.equal((await client.query("SELECT has_function_privilege($1,'public.refund_ai_operation(uuid)','EXECUTE') AS allowed",[role])).rows[0].allowed,false);
      const before=await snapshot(client);
      await client.query(`SET LOCAL ROLE ${role}`);
      await client.query('SAVEPOINT denied_refund');
      await assert.rejects(refund(client,op.operation_id),error=>error.code==='42501' && error.message.includes('function refund_ai_operation'));
      await client.query('ROLLBACK TO SAVEPOINT denied_refund');
      await client.query('RESET ROLE');
      assert.deepEqual(await snapshot(client),before);
    });
  });
}

test('refund is a restricted definer without caller access to the wallet or private operations',async()=>{
  await withDatabase(async client=>{
    const fn=(await client.query("SELECT prosecdef,proconfig FROM pg_proc WHERE oid='public.refund_ai_operation(uuid)'::regprocedure")).rows[0];
    assert.equal(fn.prosecdef,true);
    assert.ok(fn.proconfig.includes('search_path=""'));
    assert.deepEqual((await client.query("SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname='service_role'")).rows[0],{rolsuper:false,rolbypassrls:false});
    assert.equal((await client.query("SELECT has_function_privilege('service_role','public.refund_ai_operation(uuid)','EXECUTE') AS allowed")).rows[0].allowed,true);
    assert.equal((await client.query("SELECT has_table_privilege('service_role','public.profiles','UPDATE') AS allowed")).rows[0].allowed,false);
    await client.query('SET LOCAL ROLE service_role');
    await assert.rejects(client.query('SELECT * FROM app.ai_operations'),error=>error.code==='42501');
  });
});

for (const target of ['wallet','operation']) {
  test(`a late ${target} write failure rolls back refund ledger, wallet and operation`,async()=>{
    await withDatabase(async client=>{
      const op=await admitted(client);
      const table=target==='wallet'?'public.profiles':'app.ai_operations';
      await client.query(`CREATE FUNCTION pg_temp.reject_refund() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'SYNTHETIC_WRITE_FAILURE'; END; $$;
        CREATE TRIGGER reject_refund BEFORE UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_refund()`);
      await rejected(client,op.operation_id,'SYNTHETIC_WRITE_FAILURE');
    });
  });
}

for (const mutation of [
  "delta=-1", "owner_id='owner-b'", "reason='chat_message'",
  "operation_id=(SELECT id FROM app.ai_operations WHERE owner_id='owner-b')",
]) {
  test(`mismatched original debit fails closed: ${mutation}`,async()=>{
    await withDatabase(async client=>{
      const op=await admitted(client);
      await admitted(client,'owner-b');
      await client.query(`UPDATE public.credit_entries SET ${mutation} WHERE id=$1`,['OP#'+op.operation_id]);
      await rejected(client,op.operation_id,'REFUND_INTEGRITY_ERROR');
    });
  });
}

for (const mutation of ["delta=1","owner_id='owner-b'","reason='purchase'",
  "operation_id=(SELECT id FROM app.ai_operations WHERE owner_id='owner-b')"]) {
  test(`mismatched terminal refund ledger fails closed: ${mutation}`,async()=>{
    await withDatabase(async client=>{
      const op=await admitted(client);
      await admitted(client,'owner-b');
      await client.query('SET LOCAL ROLE service_role');
      await refund(client,op.operation_id);
      await client.query('RESET ROLE');
      await client.query(`UPDATE public.credit_entries SET ${mutation} WHERE id=$1`,['REFUND#'+op.operation_id]);
      await rejected(client,op.operation_id,'REFUND_INTEGRITY_ERROR');
    });
  });
}

test('an unexpected pre-existing deterministic refund fails closed without another credit',async()=>{
  await withDatabase(async client=>{
    const op=await admitted(client);
    await client.query(`INSERT INTO public.credit_entries(id,owner_id,delta,reason,operation_id)
      VALUES ($1,'owner-a',2,'refund',$2)`,['REFUND#'+op.operation_id,op.operation_id]);
    const before=await snapshot(client);
    await client.query('SET LOCAL ROLE service_role');
    await client.query('SAVEPOINT corrupt_refund');
    await assert.rejects(refund(client,op.operation_id),error=>error.code==='23505');
    await client.query('ROLLBACK TO SAVEPOINT corrupt_refund');
    await client.query('RESET ROLE');
    assert.deepEqual(await snapshot(client),before);
  });
});

test('refund replay reports current wallet balance after another spend',async()=>{
  await withDatabase(async client=>{
    const op=await admitted(client);
    await client.query('SET LOCAL ROLE service_role');
    await refund(client,op.operation_id);
    await client.query('SELECT * FROM public.begin_ai_operation($1,$2,$3,$4)',
      ['owner-a','chat_message','later-spend','later-input']);
    assert.deepEqual((await refund(client,op.operation_id)).rows,
      [{operation_id:op.operation_id,status:'refunded',balance:19,refunded:false}]);
  });
});

for (const charge of [0,-2]) {
  test(`invalid recorded charge ${charge} cannot credit a wallet`,async()=>{
    await withDatabase(async client=>{
      const op=await admitted(client);
      await client.query('UPDATE app.ai_operations SET credits_charged=$1 WHERE id=$2',[charge,op.operation_id]);
      await rejected(client,op.operation_id,'REFUND_INTEGRITY_ERROR');
    });
  });
}

test('wallet overflow rolls back the newly inserted refund',async()=>{
  await withDatabase(async client=>{
    const op=await admitted(client);
    await client.query("UPDATE public.profiles SET credit_balance=2147483647 WHERE id='owner-a'");
    const before=await snapshot(client);
    await client.query('SET LOCAL ROLE service_role');
    await client.query('SAVEPOINT overflowing_refund');
    await assert.rejects(refund(client,op.operation_id),error=>error.code==='22003');
    await client.query('ROLLBACK TO SAVEPOINT overflowing_refund');
    await client.query('RESET ROLE');
    assert.deepEqual(await snapshot(client),before);
  });
});

test('refunding a pending operation restores its recorded charge exactly once', async () => {
  await withDatabase(async client => {
    await client.query("SELECT set_config('request.jwt.claim.sub','owner-a',true)");
    await client.query('SET LOCAL ROLE authenticated');
    await client.query('SELECT * FROM public.ensure_profile()');
    await client.query('RESET ROLE');
    await client.query('SET LOCAL ROLE service_role');
    const operation = (await client.query(
      'SELECT * FROM public.begin_ai_operation($1,$2,$3,$4)',
      ['owner-a','photo_id','refund-request','resolved-photo-version'],
    )).rows[0];
    assert.equal(operation.balance,18);
    await client.query('RESET ROLE');
    // Compensation must use the original charge, not the current action price.
    await client.query("UPDATE app.action_prices SET credits=9 WHERE action='photo_id'");
    await client.query('SET LOCAL ROLE service_role');
    await client.query('SELECT * FROM public.refund_ai_operation($1::uuid)',[operation.operation_id]);
    await client.query('SELECT * FROM public.refund_ai_operation($1::uuid)',[operation.operation_id]);
    await client.query('RESET ROLE');
    assert.deepEqual((await client.query(
      'SELECT owner_id,status,credits_charged FROM app.ai_operations WHERE id=$1',
      [operation.operation_id],
    )).rows,[{owner_id:'owner-a',status:'refunded',credits_charged:2}]);
    assert.deepEqual((await client.query(
      'SELECT id,owner_id,delta,reason,operation_id FROM public.credit_entries WHERE operation_id=$1 ORDER BY delta',
      [operation.operation_id],
    )).rows,[
      {id:'OP#'+operation.operation_id,owner_id:'owner-a',delta:-2,reason:'photo_id',operation_id:operation.operation_id},
      {id:'REFUND#'+operation.operation_id,owner_id:'owner-a',delta:2,reason:'refund',operation_id:operation.operation_id},
    ]);
    assert.deepEqual((await client.query(`SELECT p.credit_balance,
      (SELECT sum(e.delta)::integer FROM public.credit_entries e WHERE e.owner_id=p.id) AS ledger_balance
      FROM public.profiles p WHERE p.id='owner-a'`)).rows,
    [{credit_balance:20,ledger_balance:20}]);
  });
});
