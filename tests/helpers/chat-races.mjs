import assert from 'node:assert/strict';
import {testDatabase} from '../../scripts/testing/database.mjs';
const poi='00000000-0000-4000-8000-000000000001';
export async function chatCommitChecks(admin){
  await admin.query('UPDATE app.ai_runtime_config SET disabled=false,daily_cap=1');
  const actors=[];
  try{
    for(let i=0;i<2;i++){
      const owner='chat-race-'+i;
      await admin.query('INSERT INTO public.profiles(id,email,credit_balance) VALUES($1,$2,2)',[owner,owner+'@example.test']);
      await admin.query("INSERT INTO public.credit_entries(id,owner_id,delta,reason) VALUES($1,$2,2,'signup_grant')",['SIGNUP#'+owner,owner]);
      const c=testDatabase();await c.connect();await c.query('SET ROLE service_role');
      const id=`20000000-0000-4000-8000-00000000000${i}`;
      await c.query('SELECT public.create_chat_conversation($1,$2,$3)',[owner,poi,id]);
      actors.push({c,owner,id,key:'concurrent-turn-000'+i});
    }
    const admit=a=>a.c.query('SELECT public.admit_chat_turn($1,$2,$3,$4,$5)',[a.owner,a.id,a.key,'fingerprint','Why?']);
    const results=await Promise.allSettled(actors.map(admit));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    const loser=results.find(r=>r.status==='rejected');
    assert.equal(loser.reason.message,'PROVIDER_BUDGET_EXHAUSTED');
    const index=results.findIndex(r=>r.status==='fulfilled');const winner=actors[index];
    const op=results[index].value.rows[0].admit_chat_turn.operation_id;
    assert.equal((await admit(winner)).rows[0].admit_chat_turn.replay,true);
    assert.equal((await admin.query('SELECT reserved_units FROM app.provider_budget')).rows[0].reserved_units,1);
    assert.equal((await admin.query('SELECT credit_balance FROM public.profiles WHERE id=$1',[actors[1-index].owner])).rows[0].credit_balance,2);
    await admin.query("UPDATE app.chat_turns SET expires_at=clock_timestamp()-interval '1 second' WHERE operation_id=$1",[op]);
    // Race owner-recovery against result persistence using independent sessions.
    const recovery=testDatabase();await recovery.connect();await recovery.query('SET ROLE service_role');
    try{
      await Promise.all([
        recovery.query('SELECT public.chat_operation($1,$2)',[winner.owner,winner.key]),
        winner.c.query('SELECT * FROM public.finalize_ai_operation($1,$2,$3::jsonb)',[op,'succeeded',JSON.stringify({conversation_id:winner.id,content:'A durable answer'})]),
      ]);
    }finally{await recovery.end();}
    const state=(await admin.query(`SELECT o.status,p.credit_balance,
      (SELECT sum(delta)::int FROM public.credit_entries WHERE owner_id=p.id) ledger,
      (SELECT count(*)::int FROM public.messages WHERE operation_id=o.id AND role='assistant') answers
      FROM app.ai_operations o JOIN public.profiles p ON p.id=o.owner_id WHERE o.id=$1`,[op])).rows[0];
    assert.ok(['succeeded','refunded'].includes(state.status));
    assert.equal(state.credit_balance,state.status==='succeeded'?1:2);assert.equal(state.ledger,state.credit_balance);
    assert.equal(state.answers,state.status==='succeeded'?1:0);
    return {crossOwnerBudgetCap:'passed',replayReservesNothing:'passed',recoveryVersusFinalize:'passed'};
  }finally{await Promise.all(actors.map(a=>a.c.end()));}
}
