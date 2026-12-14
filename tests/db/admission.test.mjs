import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseSuite } from '../helpers/database.mjs';

const withDatabase = databaseSuite();
const call = (client, subject = 'owner-a', action = 'chat_message', key = 'request-1', fingerprint = 'resolved-input-1') =>
  client.query('SELECT * FROM public.begin_ai_operation($1,$2,$3,$4)', [subject,action,key,fingerprint]);

async function bootstrap(client, subject = 'owner-a') {
  await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[subject]);
  await client.query('SET LOCAL ROLE authenticated');
  await client.query('SELECT * FROM public.ensure_profile()');
  await client.query('RESET ROLE');
}

for (const [index,name] of [[2,'key'],[3,'fingerprint']]) {
  test(`admission rejects ${name} longer than 200 characters without mutation`, async () => {
    await withDatabase(async client => {
      await bootstrap(client);
      const args=['owner-a','chat_message','request-1','resolved-input-1'];
      args[index]='x'.repeat(201);
      await rejectsWithoutMutation(client,args,'INVALID_ARGUMENTS');
    });
  });
}

for (const [size,char] of [[64,'a'],[200,'a'],[200,'🧭']]) {
  test(`admission accepts and replays ${size}-character ${char === 'a' ? 'ASCII' : 'Unicode'} keys/fingerprints unchanged`, async () => {
    await withDatabase(async client => {
      await bootstrap(client);
      const value=char.repeat(size);
      await client.query('SET LOCAL ROLE service_role');
      const first=(await call(client,'owner-a','chat_message',value,value)).rows[0];
      assert.equal(first.replay,false);
      assert.deepEqual((await call(client,'owner-a','chat_message',value,value)).rows[0],{...first,replay:true});
      await client.query('RESET ROLE');
      const stored=(await client.query('SELECT idempotency_key,payload_fingerprint FROM app.ai_operations WHERE id=$1',[first.operation_id])).rows[0];
      assert.deepEqual(stored,{idempotency_key:value,payload_fingerprint:value});
    });
  });
}

test('admission rejects blank identifiers without creating work', async () => {
  await withDatabase(async client => {
    await bootstrap(client);
    await client.query('SET LOCAL ROLE service_role');
    await assert.rejects(call(client, 'owner-a', 'chat_message', '   '),
      error => error.code === 'P0001' && error.message === 'INVALID_ARGUMENTS');
  });
});

// service_role is a restricted synthetic role, not a hosted SigV4/auth fixture.
test('admission atomically records an operation, a deterministic debit and the wallet balance', async () => {
  await withDatabase(async client => {
    await bootstrap(client);
    await client.query('SET LOCAL ROLE service_role');
    const operation = (await call(client)).rows[0];
    assert.deepEqual(operation, {operation_id:operation.operation_id,status:'pending',balance:19,replay:false});
    await client.query('RESET ROLE');
    assert.deepEqual((await client.query('SELECT id,owner_id,delta,reason,operation_id FROM public.credit_entries WHERE operation_id=$1',[operation.operation_id])).rows,
      [{id:'OP#'+operation.operation_id,owner_id:'owner-a',delta:-1,reason:'chat_message',operation_id:operation.operation_id}]);
    const stored = (await client.query('SELECT * FROM app.ai_operations WHERE id=$1',[operation.operation_id])).rows[0];
    assert.equal(stored.payload_fingerprint,'resolved-input-1');
    assert.equal(stored.credits_charged,1);
    assert.equal((await client.query("SELECT credit_balance FROM public.profiles WHERE id='owner-a'")).rows[0].credit_balance,19);
  });
});

async function rejectsWithoutMutation(client, args, message) {
  const before = (await client.query(`SELECT
    (SELECT count(*)::integer FROM app.ai_operations) AS operations,
    (SELECT count(*)::integer FROM public.credit_entries) AS entries,
    (SELECT coalesce(sum(credit_balance),0)::integer FROM public.profiles) AS balance`)).rows;
  await client.query('SET LOCAL ROLE service_role');
  await client.query('SAVEPOINT rejected_admission');
  await assert.rejects(client.query('SELECT * FROM public.begin_ai_operation($1,$2,$3,$4)',args),
    error => error.code === 'P0001' && error.message === message);
  await client.query('ROLLBACK TO SAVEPOINT rejected_admission');
  await client.query('RESET ROLE');
  assert.deepEqual((await client.query(`SELECT
    (SELECT count(*)::integer FROM app.ai_operations) AS operations,
    (SELECT count(*)::integer FROM public.credit_entries) AS entries,
    (SELECT coalesce(sum(credit_balance),0)::integer FROM public.profiles) AS balance`)).rows,before);
}

for (const [index,name] of ['subject','action','key','fingerprint'].entries()) {
  for (const value of [null,'','   ']) {
    test(`admission rejects ${name}=${JSON.stringify(value)} with no mutation`, async () => {
      await withDatabase(async client => {
        await bootstrap(client);
        const args=['owner-a','chat_message','request-1','resolved-input-1'];
        args[index]=value;
        await rejectsWithoutMutation(client,args,'INVALID_ARGUMENTS');
      });
    });
  }
}

for (const [action,cost] of [['chat_message',1],['photo_id',2],['narration',1]]) {
  test(`admission uses the stored price for ${action}, without requiring auth.uid`, async () => {
    await withDatabase(async client => {
      await bootstrap(client);
      await client.query("SELECT set_config('request.jwt.claim.sub','',true)");
      await client.query('SET LOCAL ROLE service_role');
      const result=(await call(client,'owner-a',action)).rows[0];
      assert.equal(result.balance,20-cost);
      await client.query('RESET ROLE');
      assert.equal((await client.query('SELECT delta FROM public.credit_entries WHERE operation_id=$1',[result.operation_id])).rows[0].delta,-cost);
    });
  });
}

test('deleting an action price rejects even a matching replay without another debit', async () => {
  await withDatabase(async client => {
    await bootstrap(client);
    await client.query('SET LOCAL ROLE service_role');
    await call(client);
    await client.query('RESET ROLE');
    await client.query("DELETE FROM app.action_prices WHERE action='chat_message'");
    await rejectsWithoutMutation(client,['owner-a','chat_message','request-1','resolved-input-1'],'UNKNOWN_ACTION');
  });
});

test('admission reads server-configured prices rather than hardcoding action costs', async () => {
  await withDatabase(async client => {
    await bootstrap(client);
    await client.query("UPDATE app.action_prices SET credits=3 WHERE action='chat_message'");
    await client.query('SET LOCAL ROLE service_role');
    assert.equal((await call(client)).rows[0].balance,17);
  });
});

for (const [subject,action,error] of [['owner-a','unknown-action','UNKNOWN_ACTION'],['missing-profile','chat_message','NO_PROFILE']]) {
  test(`admission rejects ${error} without mutation`, async () => {
    await withDatabase(async client => {
      await bootstrap(client);
      await rejectsWithoutMutation(client,[subject,action,'request-1','resolved-input-1'],error);
    });
  });
}

test('insufficient credits leave the operation, ledger and wallet unchanged', async () => {
  await withDatabase(async client => {
    await bootstrap(client);
    await client.query('SET LOCAL ROLE service_role');
    for (let i=0;i<10;i++) await call(client,'owner-a','photo_id',`spend-${i}`);
    await client.query('RESET ROLE');
    await rejectsWithoutMutation(client,['owner-a','chat_message','too-expensive','resolved-input-1'],'INSUFFICIENT_CREDITS');
  });
});

for (const status of ['pending','succeeded','failed','refunded']) {
  test(`replay returns the stored ${status} operation without another debit`, async () => {
    await withDatabase(async client => {
      await bootstrap(client);
      await client.query('SET LOCAL ROLE service_role');
      const first=(await call(client)).rows[0];
      await call(client,'owner-a','photo_id','another-request');
      await client.query('RESET ROLE');
      // Synthetic terminal states cover admission replay, not settlement correctness.
      await client.query('UPDATE app.ai_operations SET status=$1 WHERE id=$2',[status,first.operation_id]);
      await client.query("UPDATE app.action_prices SET credits=100 WHERE action='chat_message'");
      await client.query('SET LOCAL ROLE service_role');
      assert.deepEqual((await call(client)).rows[0],{operation_id:first.operation_id,status,balance:17,replay:true});
      await client.query('RESET ROLE');
      assert.equal((await client.query('SELECT count(*)::integer AS n FROM public.credit_entries WHERE operation_id=$1',[first.operation_id])).rows[0].n,1);
    });
  });
}

for (const [action,fingerprint] of [['photo_id','resolved-input-1'],['chat_message','different-chat-text'],['chat_message','different-file-version']]) {
  test(`a reused key rejects a changed action or fingerprint: ${action}/${fingerprint}`, async () => {
    await withDatabase(async client => {
      await bootstrap(client);
      await client.query('SET LOCAL ROLE service_role');
      await call(client);
      await client.query('RESET ROLE');
      await rejectsWithoutMutation(client,['owner-a',action,'request-1',fingerprint],'IDEMPOTENCY_KEY_REUSED');
    });
  });
}

test('idempotency keys are scoped to their owner', async () => {
  await withDatabase(async client => {
    await bootstrap(client,'owner-a');
    await bootstrap(client,'owner-b');
    await client.query('SET LOCAL ROLE service_role');
    const a=(await call(client,'owner-a')).rows[0];
    const b=(await call(client,'owner-b')).rows[0];
    assert.notEqual(a.operation_id,b.operation_id);
    assert.equal(a.replay,false);
    assert.equal(b.replay,false);
    assert.equal(a.balance,19);
    assert.equal(b.balance,19);
  });
});

test('a tombstone rejects even a matching replay before it can admit further work', async () => {
  await withDatabase(async client => {
    await bootstrap(client);
    await client.query('SET LOCAL ROLE service_role');
    await call(client);
    await client.query('RESET ROLE');
    await client.query("INSERT INTO app.deleted_subjects(subject) VALUES ('owner-a')");
    await rejectsWithoutMutation(client,['owner-a','chat_message','request-1','resolved-input-1'],'ACCOUNT_DELETING');
  });
});

for (const role of ['anon','authenticated']) {
  test(`${role} cannot execute admission even with public schema usage`, async () => {
    await withDatabase(async client => {
      assert.equal((await client.query("SELECT has_schema_privilege($1,'public','USAGE') AS allowed",[role])).rows[0].allowed,true);
      assert.equal((await client.query("SELECT has_function_privilege($1,'public.begin_ai_operation(text,text,text,text)','EXECUTE') AS allowed",[role])).rows[0].allowed,false);
      await client.query(`SET LOCAL ROLE ${role}`);
      await assert.rejects(call(client),error => error.code==='42501');
    });
  });
}

test('admission is a locked-down definer; service caller has no direct private-table access', async () => {
  await withDatabase(async client => {
    const fn=(await client.query("SELECT prosecdef,proconfig FROM pg_proc WHERE oid='public.begin_ai_operation(text,text,text,text)'::regprocedure")).rows[0];
    assert.equal(fn.prosecdef,true);
    assert.ok(fn.proconfig.includes('search_path=""'));
    const role=(await client.query("SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname='service_role'")).rows[0];
    assert.deepEqual(role,{rolsuper:false,rolbypassrls:false});
    assert.equal((await client.query("SELECT has_function_privilege('service_role','public.begin_ai_operation(text,text,text,text)','EXECUTE') AS allowed")).rows[0].allowed,true);
    await client.query('SET LOCAL ROLE service_role');
    await assert.rejects(client.query('SELECT * FROM app.ai_operations'),error => error.code==='42501');
  });
});

test('a failure after operation and ledger inserts rolls back the entire admission statement', async () => {
  await withDatabase(async client => {
    await bootstrap(client);
    await client.query(`CREATE FUNCTION pg_temp.reject_debit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'SYNTHETIC_WRITE_FAILURE'; END; $$;
      CREATE TRIGGER reject_debit BEFORE UPDATE ON public.profiles FOR EACH ROW
      WHEN (NEW.credit_balance < OLD.credit_balance) EXECUTE FUNCTION pg_temp.reject_debit()`);
    await rejectsWithoutMutation(client,['owner-a','chat_message','request-1','resolved-input-1'],'SYNTHETIC_WRITE_FAILURE');
  });
});

test('a matching replay succeeds with an exhausted wallet', async () => {
  await withDatabase(async client => {
    await bootstrap(client);
    await client.query("UPDATE app.action_prices SET credits=20 WHERE action='chat_message'");
    await client.query('SET LOCAL ROLE service_role');
    const first=(await call(client)).rows[0];
    assert.equal(first.balance,0);
    assert.deepEqual((await call(client)).rows[0],{...first,replay:true});
  });
});
