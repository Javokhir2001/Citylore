// Serial, test-only committed migration smoke. Refuses non-pristine app state.
// Never use this script against an app/production database.
import assert from 'node:assert/strict';
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { testDatabase } from './database.mjs';
import { bootstrapCommitChecks } from '../../tests/helpers/bootstrap-races.mjs';
import { admissionCommitChecks } from '../../tests/helpers/admission-races.mjs';
import { refundCommitChecks } from '../../tests/helpers/refund-races.mjs';
import { finalizationCommitChecks } from '../../tests/helpers/finalization-races.mjs';
import { chatCommitChecks } from '../../tests/helpers/chat-races.mjs';
import { billingCommitChecks } from '../../tests/helpers/billing-races.mjs';
import { abuseCommitChecks } from '../../tests/helpers/abuse-races.mjs';

const roles = ['anon', 'authenticated', 'service_role'];
const admin = testDatabase();
let cleanupAllowed = false;
const createdRoles = [];
let originalExtensions = new Set();
let fixtureExtensionsSchema = false;
let evidence;
try {
  await admin.connect();
  assert.equal((await admin.query("SELECT pg_try_advisory_lock(hashtext('citylore_committed_smoke')) AS locked")).rows[0].locked, true,
    'another committed smoke is running');
  for (const table of ['cities', 'pois', 'poi_photos', 'profiles', 'credit_entries', 'conversations', 'messages']) {
    assert.equal((await admin.query('SELECT to_regclass($1) IS NULL AS pristine', ['public.' + table])).rows[0].pristine,
      true, 'refusing to overwrite an existing application table');
  }
  assert.equal((await admin.query("SELECT to_regnamespace('app') IS NULL AS pristine")).rows[0].pristine, true);
  assert.equal((await admin.query("SELECT to_regnamespace('auth') IS NULL AS pristine")).rows[0].pristine, true);
  assert.equal((await admin.query("SELECT to_regprocedure('public.nearby_pois(double precision,double precision,integer,integer)') IS NULL AS pristine")).rows[0].pristine, true);
  assert.equal((await admin.query("SELECT to_regprocedure('public.ensure_profile()') IS NULL AS pristine")).rows[0].pristine, true);
  assert.equal((await admin.query("SELECT to_regprocedure('public.begin_ai_operation(text,text,text,text)') IS NULL AS pristine")).rows[0].pristine, true);
  assert.equal((await admin.query("SELECT to_regprocedure('public.refund_ai_operation(uuid)') IS NULL AS pristine")).rows[0].pristine, true);
  assert.equal((await admin.query("SELECT to_regprocedure('public.finalize_ai_operation(uuid,text,jsonb)') IS NULL AS pristine")).rows[0].pristine,true);
  assert.equal((await admin.query("SELECT to_regprocedure('public.begin_ai_conversation_operation(text,text,text,text,uuid)') IS NULL AS pristine")).rows[0].pristine,true);
  for(const role of roles){
    const existing=await admin.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=$1',[role]);
    if(existing.rowCount)assert.deepEqual(existing.rows[0],{rolsuper:false,rolbypassrls:false});
  }
  for(const signature of ['map_cities()','map_pois(text)','map_poi_detail(uuid)',
    'create_chat_conversation(text,uuid,uuid)','chat_history(text,uuid)',
    'admit_priced_chat_turn(text,uuid,text,text,text,integer,integer)','finalize_priced_chat_turn(uuid,jsonb)',
          'admit_chat_turn(text,uuid,text,text,text)','chat_operation(text,text)','chat_conversations(text)']){
    assert.equal((await admin.query('SELECT to_regprocedure($1) IS NULL AS pristine',['public.'+signature])).rows[0].pristine,true);
  }
  assert.equal((await admin.query("SELECT to_regprocedure('app.admit_chat_turn(text,uuid,text,text,text)') IS NULL AND to_regclass('app.inference_attempts') IS NULL AND to_regclass('app.chat_credit_reservations') IS NULL AS pristine")).rows[0].pristine,true);
  originalExtensions = new Set((await admin.query('SELECT extname FROM pg_extension')).rows.map((r) => r.extname));
  cleanupAllowed = true;
  if (!(await admin.query("SELECT to_regnamespace('extensions') IS NOT NULL AS present")).rows[0].present) {
    // Synthetic platform setup only; cloud migrations must not create this schema.
    await admin.query('CREATE SCHEMA extensions');
    fixtureExtensionsSchema = true;
    await admin.query('GRANT USAGE ON SCHEMA extensions TO PUBLIC');
  }
  for (const role of roles) {
    if(!(await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role])).rowCount){
      await admin.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
      createdRoles.push(role);
    }
  }
  await admin.query(await readFile(new URL('../../tests/fixtures/auth.sql', import.meta.url), 'utf8'));
  const directory = new URL('../../migrations/', import.meta.url);
  const names = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  assert.ok(names.length);
  for (const name of names) {
    assert.match(name, /^\d{14}_[a-z0-9_]+\.sql$/);
    await admin.query('BEGIN');
    try {
      await admin.query(await readFile(new URL(name, directory), 'utf8'));
      await admin.query('COMMIT');
    } catch (error) {
      await admin.query('ROLLBACK');
      throw error;
    }
  }
  await admin.query(await readFile(new URL('../../tests/fixtures/catalog.sql', import.meta.url), 'utf8'));
  const reader = testDatabase();
  try {
    await reader.connect();
    await reader.query('SET ROLE anon');
    assert.equal((await reader.query("SELECT * FROM public.map_pois('test-city')")).rowCount,3);
    assert.equal((await reader.query("SELECT * FROM public.map_pois('inactive-city')")).rowCount,0);
    for (const sql of ['SELECT story_draft FROM public.pois','SELECT * FROM public.profiles',
      'SELECT * FROM public.credit_entries','SELECT * FROM public.conversations','SELECT * FROM public.messages',
      'SELECT * FROM public.ensure_profile()',"UPDATE public.pois SET name='forged'"]) {
      await assert.rejects(reader.query(sql), error => error.code === '42501');
    }
    await reader.query('SET ROLE authenticated');
    const result = await reader.query('SELECT name FROM public.nearby_pois(41.3,69.24,1000,20)');
    assert.deepEqual(result.rows, [{ name: 'Center' }, { name: 'Nearby' }]);
    await assert.rejects(reader.query('SELECT story_draft FROM public.pois'), (error) => error.code === '42501');
  } finally {
    await reader.end();
  }
  const bootstrap = await bootstrapCommitChecks(admin);
  const admission = await admissionCommitChecks(admin);
  const refunds = await refundCommitChecks(admin);
  const finalization = await finalizationCommitChecks(admin);
  const chat = await chatCommitChecks(admin);
  const abuse = await abuseCommitChecks(admin);
  const billing = await billingCommitChecks(admin);
  const namespaces = await admin.query(`SELECT e.extname,n.nspname FROM pg_extension e
    JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname IN ('postgis','vector') ORDER BY e.extname`);
  assert.deepEqual(namespaces.rows, [{extname:'postgis',nspname:'extensions'},{extname:'vector',nspname:'extensions'}]);
  evidence = { committedMigrationSmoke: 'passed', appliedInSeparateTransactions: names,
    freshConnectionRestrictedRoleRead: 'passed', extensionNamespaces: namespaces.rows, bootstrap, admission, refunds, finalization, chat, abuse, billing };
} finally {
  try {
    if (cleanupAllowed) {
      await admin.query('BEGIN');
      try {
        // Exact objects only; no schema/database DROP CASCADE or global resets.
        for(const signature of ['map_cities()','map_pois(text)','map_poi_detail(uuid)',
          'create_chat_conversation(text,uuid,uuid)','chat_history(text,uuid)',
          'admit_priced_chat_turn(text,uuid,text,text,text,integer,integer)','finalize_priced_chat_turn(uuid,jsonb)',
          'admit_chat_turn(text,uuid,text,text,text)','chat_operation(text,text)','chat_conversations(text)']){
          await admin.query('DROP FUNCTION IF EXISTS public.'+signature);
        }
        await admin.query('DROP FUNCTION IF EXISTS app.admit_chat_turn(text,uuid,text,text,text)');
        await admin.query('DROP TABLE IF EXISTS app.chat_credit_reservations');
        await admin.query('DROP TABLE IF EXISTS app.inference_attempts');
        await admin.query('DROP TABLE IF EXISTS app.chat_turns');
        await admin.query('DROP TABLE IF EXISTS app.provider_budget');
        await admin.query('DROP TABLE IF EXISTS app.ai_runtime_config');
        await admin.query('DROP FUNCTION IF EXISTS public.finalize_ai_operation(uuid,text,jsonb)');
        await admin.query('DROP FUNCTION IF EXISTS public.begin_ai_conversation_operation(text,text,text,text,uuid)');
        await admin.query('DROP FUNCTION IF EXISTS public.refund_ai_operation(uuid)');
        await admin.query('DROP FUNCTION IF EXISTS public.begin_ai_operation(text,text,text,text)');
        await admin.query('DROP FUNCTION IF EXISTS public.ensure_profile()');
        await admin.query('DROP FUNCTION IF EXISTS public.nearby_pois(double precision,double precision,integer,integer)');
        await admin.query('DROP TABLE IF EXISTS public.credit_entries');
        await admin.query('ALTER TABLE IF EXISTS app.ai_operations DROP CONSTRAINT IF EXISTS ai_operations_result_message_id_fkey');
        await admin.query('DROP TABLE IF EXISTS public.messages');
        await admin.query('DROP TABLE IF EXISTS app.ai_operations');
        await admin.query('DROP TABLE IF EXISTS public.conversations');
        await admin.query('DROP TABLE IF EXISTS public.profiles');
        await admin.query('DROP TABLE IF EXISTS app.deleted_subjects');
        await admin.query('DROP TABLE IF EXISTS app.action_prices');
        await admin.query('DROP TABLE IF EXISTS public.poi_photos');
        await admin.query('DROP TABLE IF EXISTS public.pois');
        await admin.query('DROP TABLE IF EXISTS public.cities');
        await admin.query('DROP FUNCTION IF EXISTS app.touch_updated_at()');
        await admin.query('DROP SCHEMA IF EXISTS app');
        await admin.query('DROP TABLE IF EXISTS auth."user"');
        await admin.query('DROP FUNCTION IF EXISTS auth.uid()');
        await admin.query('DROP SCHEMA IF EXISTS auth');
        for (const extension of ['vector', 'postgis']) {
          if (!originalExtensions.has(extension)) await admin.query(`DROP EXTENSION IF EXISTS ${extension}`);
        }
        if (fixtureExtensionsSchema) await admin.query('DROP SCHEMA extensions');
        for (const role of createdRoles) {
          await admin.query(`REVOKE USAGE ON SCHEMA public FROM ${role}`);
          await admin.query(`DROP ROLE ${role}`);
        }
        await admin.query('COMMIT');
        const clean = await admin.query(`SELECT
          to_regnamespace('app') IS NULL AND to_regnamespace('auth') IS NULL
          AND to_regclass('public.profiles') IS NULL AND to_regclass('public.credit_entries') IS NULL
          AND to_regclass('public.cities') IS NULL AND to_regclass('public.pois') IS NULL
          AND to_regclass('public.poi_photos') IS NULL
          AND to_regclass('public.messages') IS NULL AND to_regclass('public.conversations') IS NULL
          AND to_regprocedure('public.ensure_profile()') IS NULL
          AND to_regprocedure('public.begin_ai_operation(text,text,text,text)') IS NULL
          AND to_regprocedure('public.refund_ai_operation(uuid)') IS NULL
          AND to_regprocedure('public.finalize_ai_operation(uuid,text,jsonb)') IS NULL
          AND to_regprocedure('public.begin_ai_conversation_operation(text,text,text,text,uuid)') IS NULL
          AND to_regprocedure('public.nearby_pois(double precision,double precision,integer,integer)') IS NULL AS clean`);
        assert.equal(clean.rows[0].clean,true,'test fixture cleanup readback failed');
        assert.equal((await admin.query("SELECT to_regprocedure('app.admit_chat_turn(text,uuid,text,text,text)') IS NULL AND to_regclass('app.inference_attempts') IS NULL AND to_regclass('app.chat_credit_reservations') IS NULL AS clean")).rows[0].clean,true);
        for(const signature of ['map_cities()','map_pois(text)','map_poi_detail(uuid)',
          'create_chat_conversation(text,uuid,uuid)','chat_history(text,uuid)',
          'admit_priced_chat_turn(text,uuid,text,text,text,integer,integer)','finalize_priced_chat_turn(uuid,jsonb)',
          'admit_chat_turn(text,uuid,text,text,text)','chat_operation(text,text)','chat_conversations(text)']){
          assert.equal((await admin.query('SELECT to_regprocedure($1) IS NULL AS clean',['public.'+signature])).rows[0].clean,true);
        }
        assert.equal((await admin.query('SELECT count(*)::integer AS count FROM pg_roles WHERE rolname=ANY($1)',[createdRoles])).rows[0].count,0);
        const remainingExtensions=(await admin.query('SELECT extname FROM pg_extension')).rows.map((row)=>row.extname).sort();
        assert.deepEqual(remainingExtensions,[...originalExtensions].sort());
      } catch (error) {
        await admin.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await admin.end();
  }
}
const report = JSON.stringify({ ...evidence, cleanup: 'passed' }, null, 2);
await mkdir(new URL('../../artifacts/test-results/', import.meta.url), { recursive: true });
await writeFile(new URL('../../artifacts/test-results/committed-migrations.json', import.meta.url), report + '\n');
console.log(report);
