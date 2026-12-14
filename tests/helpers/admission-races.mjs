import assert from 'node:assert/strict';
import { testDatabase } from '../../scripts/testing/database.mjs';
import { waitForAdvisoryWaiters } from './locks.mjs';

const capture = promise => promise.then(value => ({value}), error => ({error}));
const begin = (client,subject,key='same-key',fingerprint='resolved-input') =>
  client.query('SELECT * FROM public.begin_ai_operation($1,$2,$3,$4)',[subject,'chat_message',key,fingerprint]);

async function actor(transactional=false) {
  const client=testDatabase();
  try {
    await client.connect();
    // Set session identity before BEGIN so rollback cannot restore the admin role.
    await client.query('SET ROLE service_role');
    if (transactional) await client.query('BEGIN');
    return {client,pid:(await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid};
  } catch (error) { await client.end(); throw error; }
}

async function seed(admin,subject,credits=20) {
  // Explicit synthetic wallets; real managed-identity signup is tested separately.
  await admin.query('INSERT INTO public.profiles(id,email,credit_balance) VALUES ($1,$2,$3)',[subject,subject+'@example.test',credits]);
  await admin.query("INSERT INTO public.credit_entries(id,owner_id,delta,reason) VALUES ($1,$2,$3,'signup_grant')",['SIGNUP#'+subject,subject,credits]);
}

async function assertWallet(admin,subject,balance,operations) {
  assert.equal((await admin.query('SELECT credit_balance FROM public.profiles WHERE id=$1',[subject])).rows[0].credit_balance,balance);
  assert.deepEqual((await admin.query('SELECT sum(delta)::integer AS balance,count(*)::integer AS entries FROM public.credit_entries WHERE owner_id=$1',[subject])).rows[0],
    {balance,entries:operations+1});
  assert.equal((await admin.query('SELECT count(*)::integer AS n FROM app.ai_operations WHERE owner_id=$1',[subject])).rows[0].n,operations);
}

async function queuedAdmissions(admin,subject,requests) {
  const actors=[],pending=[];
  try {
    for (let i=0;i<requests.length;i++) actors.push(await actor());
    await admin.query('BEGIN');
    await admin.query('SELECT pg_advisory_xact_lock(hashtextextended($1,42))',[subject]);
    for (const [i,request] of requests.entries()) pending.push(capture(begin(actors[i].client,subject,...request)));
    await waitForAdvisoryWaiters(admin,actors.map(a=>a.pid));
    await admin.query('COMMIT');
    return await Promise.all(pending);
  } finally {
    await admin.query('ROLLBACK');
    await Promise.all(pending);
    await Promise.all(actors.map(a=>a.client.end()));
  }
}

export async function admissionCommitChecks(admin) {
  await seed(admin,'admission-same');
  const same=await queuedAdmissions(admin,'admission-same',[['same-key'],['same-key']]);
  for (const result of same) assert.equal(result.error,undefined);
  const results=same.map(r=>r.value.rows[0]);
  assert.deepEqual(results.map(r=>r.replay).sort(),[false,true]);
  assert.equal(results[0].operation_id,results[1].operation_id);
  for (const result of results) assert.equal(result.balance,19);
  await assertWallet(admin,'admission-same',19,1);

  await seed(admin,'admission-mismatch');
  const mismatch=await queuedAdmissions(admin,'admission-mismatch',[['same-key','input-a'],['same-key','input-b']]);
  assert.equal(mismatch.filter(r=>r.value).length,1);
  assert.equal(mismatch.find(r=>r.error)?.error.message,'IDEMPOTENCY_KEY_REUSED');
  assert.equal(mismatch.find(r=>r.value).value.rows[0].replay,false);
  await assertWallet(admin,'admission-mismatch',19,1);

  await seed(admin,'admission-spends',1);
  const spends=await queuedAdmissions(admin,'admission-spends',[['key-a'],['key-b']]);
  assert.equal(spends.filter(r=>r.value).length,1);
  assert.equal(spends.find(r=>r.error)?.error.message,'INSUFFICIENT_CREDITS');
  await assertWallet(admin,'admission-spends',0,1);

  await seed(admin,'admission-rollback');
  const rollback=await actor(true);
  try {
    assert.equal((await begin(rollback.client,'admission-rollback')).rows[0].balance,19);
    await rollback.client.query('ROLLBACK');
    await assertWallet(admin,'admission-rollback',20,0);
    assert.equal((await rollback.client.query('SELECT current_user AS role')).rows[0].role,'service_role');
    // Rolled-back keys are available for a genuinely fresh admission.
    assert.equal((await begin(rollback.client,'admission-rollback')).rows[0].replay,false);
    await assertWallet(admin,'admission-rollback',19,1);
  } finally {
    await rollback.client.query('ROLLBACK');
    await rollback.client.end();
  }

  await seed(admin,'admission-deleting');
  const blocked=await actor();
  let waiting;
  try {
    // Synthetic deletion writer implements the documented lock protocol only.
    await admin.query('BEGIN');
    await admin.query("SELECT pg_advisory_xact_lock(hashtextextended('admission-deleting',42))");
    await admin.query("INSERT INTO app.deleted_subjects(subject) VALUES ('admission-deleting')");
    waiting=capture(begin(blocked.client,'admission-deleting'));
    await waitForAdvisoryWaiters(admin,[blocked.pid]);
    await admin.query('COMMIT');
    assert.equal((await waiting).error?.message,'ACCOUNT_DELETING');
    await assertWallet(admin,'admission-deleting',20,0);
  } finally {
    await admin.query('ROLLBACK');
    if (waiting) await waiting;
    await blocked.client.end();
  }

  await seed(admin,'admission-winning');
  let creator,deleter,lock;
  try {
    creator=await actor(true);
    const operation=(await begin(creator.client,'admission-winning')).rows[0];
    deleter=testDatabase();
    await deleter.connect();
    await deleter.query('BEGIN');
    const pid=(await deleter.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    lock=capture(deleter.query("SELECT pg_advisory_xact_lock(hashtextextended('admission-winning',42))"));
    await waitForAdvisoryWaiters(admin,[pid]);
    await creator.client.query('COMMIT');
    assert.equal((await lock).error,undefined);
    // Once deletion gets the lock, admitted work is visible in its drain set.
    assert.deepEqual((await deleter.query("SELECT id,status FROM app.ai_operations WHERE owner_id='admission-winning'")).rows,
      [{id:operation.operation_id,status:'pending'}]);
    await assertWallet(deleter,'admission-winning',19,1);
    await deleter.query("INSERT INTO app.deleted_subjects(subject) VALUES ('admission-winning')");
    await deleter.query('COMMIT');
    await assert.rejects(begin(creator.client,'admission-winning'),error=>error.message==='ACCOUNT_DELETING');
    await assertWallet(admin,'admission-winning',19,1);
  } finally {
    if (creator) await creator.client.query('ROLLBACK');
    if (lock) await lock;
    if (deleter) { await deleter.query('ROLLBACK'); await deleter.end(); }
    await creator?.client.end();
  }
  return {concurrentSameKey:'passed',concurrentFingerprintMismatch:'passed',
    concurrentDistinctSpends:'passed',transactionRollback:'passed',
    deletionWinning:'passed',admissionWinningLockLifetime:'passed'};
}
