import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseSuite } from '../helpers/database.mjs';

const withDatabase = databaseSuite();

test('bootstrap uses managed identity email and grants exactly twenty credits', async () => {
  await withDatabase(async (client) => {
    await client.query("SELECT set_config('request.jwt.claim.sub','owner-a',true)");
    await client.query("SELECT set_config('request.jwt.claim.email','untrusted@example.test',true)");
    await client.query('SET LOCAL ROLE authenticated');
    const result = await client.query('SELECT * FROM public.ensure_profile()');
    assert.equal(result.rows[0].id,'owner-a');
    assert.equal(result.rows[0].email,'trusted-a@example.test');
    assert.equal(result.rows[0].credit_balance,20);
    assert.deepEqual((await client.query('SELECT id,delta,reason FROM public.credit_entries')).rows,
      [{id:'SIGNUP#owner-a',delta:20,reason:'signup_grant'}]);
  });
});

test('bootstrap retries preserve the wallet, role, preferences and initial trusted email', async () => {
  await withDatabase(async (client) => {
    await client.query("SELECT set_config('request.jwt.claim.sub','owner-a',true)");
    await client.query('SET LOCAL ROLE authenticated');
    await client.query('SELECT * FROM public.ensure_profile()');
    await client.query('RESET ROLE');
    await client.query(`WITH operation AS (
      INSERT INTO app.ai_operations(owner_id,action,idempotency_key,payload_fingerprint,credits_charged)
      VALUES ('owner-a','chat_message','synthetic-spend','synthetic-fingerprint',7) RETURNING id
    ) INSERT INTO public.credit_entries(id,owner_id,delta,reason,operation_id)
      SELECT 'OP#'||id,'owner-a',-7,'chat_message',id FROM operation`);
    await client.query("UPDATE public.profiles SET credit_balance=credit_balance-7,role='admin',language='uz',display_name='Kept' WHERE id='owner-a'");
    await client.query("UPDATE auth.\"user\" SET email='changed@example.test' WHERE id='owner-a'");
    await client.query('SET LOCAL ROLE authenticated');
    const result = (await client.query('SELECT * FROM public.ensure_profile()')).rows[0];
    assert.equal(result.credit_balance,20-7);
    assert.equal(result.role,'admin');
    assert.equal(result.language,'uz');
    assert.equal(result.display_name,'Kept');
    assert.equal(result.email,'trusted-a@example.test');
    const ledger=(await client.query('SELECT count(*)::integer AS count,sum(delta)::integer AS balance FROM public.credit_entries')).rows[0];
    assert.deepEqual(ledger,{count:2,balance:result.credit_balance});
  });
});

for (const [subject,message] of [['','UNAUTHENTICATED'],['unknown-user','IDENTITY_EMAIL_UNAVAILABLE'],['no-email','IDENTITY_EMAIL_UNAVAILABLE']]) {
  test(`bootstrap rejects missing trusted identity data: ${subject || 'no subject'}`, async () => {
    await withDatabase(async (client) => {
      await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[subject]);
      await client.query('SET LOCAL ROLE authenticated');
      await assert.rejects(client.query('SELECT * FROM public.ensure_profile()'),
        (error) => error.code==='P0001' && error.message===message);
    });
  });
}

test('deletion tombstones prevent profile resurrection and signup grants', async () => {
  await withDatabase(async (client) => {
    await client.query("INSERT INTO app.deleted_subjects (subject) VALUES ('owner-a')");
    await client.query("SELECT set_config('request.jwt.claim.sub','owner-a',true)");
    await client.query('SET LOCAL ROLE authenticated');
    await assert.rejects(client.query('SELECT * FROM public.ensure_profile()'),
      (error) => error.message==='ACCOUNT_DELETING');
  });
});

test('profiles and signup ledger are owner-only, while permitted preferences are editable', async () => {
  await withDatabase(async (client) => {
    await client.query('SET LOCAL ROLE authenticated');
    for (const subject of ['owner-a','owner-b']) {
      await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[subject]);
      await client.query('SELECT * FROM public.ensure_profile()');
    }
    await client.query("SELECT set_config('request.jwt.claim.sub','owner-a',true)");
    assert.deepEqual((await client.query('SELECT id FROM public.profiles')).rows,[{id:'owner-a'}]);
    assert.deepEqual((await client.query('SELECT owner_id FROM public.credit_entries')).rows,[{owner_id:'owner-a'}]);
    assert.equal((await client.query("UPDATE public.profiles SET display_name='Forbidden' WHERE id='owner-b'")).rowCount,0);
    assert.equal((await client.query("UPDATE public.profiles SET display_name='Allowed',language='ru' WHERE id='owner-a'")).rowCount,1);
  });
});

for (const assignment of ["credit_balance=1000","role='admin'","email='caller@example.test'","id='forged-subject'","updated_at='2000-01-01'"]) {
  test(`clients cannot change protected profile columns: ${assignment}`, async () => {
    await withDatabase(async (client) => {
      await client.query("SELECT set_config('request.jwt.claim.sub','owner-a',true)");
      await client.query('SET LOCAL ROLE authenticated');
      await client.query('SELECT * FROM public.ensure_profile()');
      await assert.rejects(client.query(`UPDATE public.profiles SET ${assignment}`),(error) => error.code==='42501');
    });
  });
}

test('demo identities cannot edit even their own profile preferences', async () => {
  await withDatabase(async (client) => {
    await client.query("SELECT set_config('request.jwt.claim.sub','owner-a',true)");
    await client.query('SELECT * FROM public.ensure_profile()');
    await client.query("UPDATE public.profiles SET role='demo' WHERE id='owner-a'");
    await client.query('SET LOCAL ROLE authenticated');
    assert.equal((await client.query("UPDATE public.profiles SET display_name='Forbidden'")).rowCount,0);
  });
});

for (const sql of ["INSERT INTO public.credit_entries (id,owner_id,delta,reason) VALUES ('forged','owner-a',20,'signup_grant')",
  'UPDATE public.credit_entries SET delta=1000','DELETE FROM public.credit_entries',
  "INSERT INTO public.profiles(id,email) VALUES ('forged-subject','forged@example.test')",'DELETE FROM public.profiles',
  'SELECT * FROM app.deleted_subjects','SELECT * FROM app.ai_operations','SELECT * FROM app.action_prices']) {
  const table=sql.match(/(?:INTO|UPDATE|FROM)\s+(?:public|app)\.([a-z_]+)/i)?.[1];
  test(`clients cannot bypass table grants: ${sql.split(' ')[0]} ${table}`, async () => {
    await withDatabase(async (client) => {
      await client.query('SET LOCAL ROLE authenticated');
      await assert.rejects(client.query(sql),(error) => error.code==='42501');
    });
  });
}

for (const table of ['profiles','credit_entries']) {
  test(`anonymous callers cannot read ${table}`, async () => {
    await withDatabase(async (client) => {
      await client.query('SET LOCAL ROLE anon');
      await assert.rejects(client.query(`SELECT * FROM public.${table}`),(error) => error.code==='42501');
    });
  });
}

test('bootstrap is a subject-checked definer with an empty search path and no anon execution', async () => {
  await withDatabase(async (client) => {
    const row=(await client.query("SELECT prosecdef,proconfig FROM pg_proc WHERE oid='public.ensure_profile()'::regprocedure")).rows[0];
    assert.equal(row.prosecdef,true);
    assert.ok(row.proconfig.includes('search_path=""'));
    assert.equal((await client.query("SELECT has_function_privilege('anon','public.ensure_profile()','EXECUTE') AS allowed")).rows[0].allowed,false);
    await client.query('SET LOCAL ROLE anon');
    await assert.rejects(client.query('SELECT * FROM public.ensure_profile()'),(error) => error.code==='42501');
  });
});
