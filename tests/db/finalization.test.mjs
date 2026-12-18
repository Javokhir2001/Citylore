import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseSuite } from '../helpers/database.mjs';
const withDatabase=databaseSuite();

for (const terminal of ['refunded','failed','succeeded']) {
  test(`terminal ${terminal} cannot acquire a second durable result`,async()=>{
    await withDatabase(async client=>{
      const op=await seed(client);
      const input={conversation_id:op.conversation,content:'First'};
      await client.query('SET LOCAL ROLE service_role');
      let messageId=null;
      if(terminal==='refunded') await client.query('SELECT * FROM public.refund_ai_operation($1)',[op.id]);
      else if(terminal==='succeeded') messageId=(await finish(client,op.id,'succeeded',input)).rows[0].result_message_id;
      else { await client.query('RESET ROLE');await client.query("UPDATE app.ai_operations SET status='failed' WHERE id=$1",[op.id]);await client.query('SET LOCAL ROLE service_role'); }
      assert.deepEqual((await finish(client,op.id,'succeeded',{...input,content:'Late replacement'})).rows,
        [{operation_id:op.id,status:terminal,result_message_id:messageId,replay:true}]);
      await client.query('RESET ROLE');
      assert.deepEqual((await client.query('SELECT content FROM public.messages')).rows,terminal==='succeeded'?[{content:'First'}]:[]);
    });
  });
}

const finish=(client,id,status,result=null)=>client.query('SELECT * FROM public.finalize_ai_operation($1::uuid,$2,$3::jsonb)',
  [id,status,result===null?null:JSON.stringify(result)]);

async function seed(client,subject='owner-a',key='original') {
  await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[subject]);
  await client.query('SET LOCAL ROLE authenticated');
  await client.query('SELECT * FROM public.ensure_profile()');
  await client.query('RESET ROLE');
  const conversation=(await client.query('INSERT INTO public.conversations(owner_id) VALUES ($1) RETURNING id',[subject])).rows[0].id;
  await client.query('SET LOCAL ROLE service_role');
  const operation=(await client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5::uuid)',
    [subject,'chat_message',key,'resolved-input',conversation])).rows[0];
  await client.query('RESET ROLE');
  return {id:operation.operation_id,conversation,subject};
}

test('finalization cannot move an admitted operation into another conversation',async()=>{
  await withDatabase(async client=>{
    const op=await seed(client);
    const other=(await client.query('INSERT INTO public.conversations(owner_id) VALUES ($1) RETURNING id',[op.subject])).rows[0].id;
    await client.query('SET LOCAL ROLE service_role');
    await assert.rejects(finish(client,op.id,'succeeded',{conversation_id:other,content:'Wrong chat'}),
      error=>error.message==='OPERATION_CONTEXT_MISMATCH');
  });
});

test('failed finalization persists no output and remains refundable',async()=>{
  await withDatabase(async client=>{
    const op=await seed(client);
    await client.query('SET LOCAL ROLE service_role');
    assert.deepEqual((await finish(client,op.id,'failed')).rows,
      [{operation_id:op.id,status:'failed',result_message_id:null,replay:false}]);
    assert.equal((await finish(client,op.id,'failed')).rows[0].replay,true);
    assert.equal((await client.query('SELECT * FROM public.refund_ai_operation($1)',[op.id])).rows[0].refunded,true);
    await client.query('RESET ROLE');
    assert.deepEqual((await client.query('SELECT id FROM public.messages')).rows,[]);
    assert.equal((await client.query('SELECT last_message_at FROM public.conversations')).rows[0].last_message_at,null);
  });
});

test('success persists one assistant result and the operation pointer atomically',async()=>{
  await withDatabase(async client=>{
    const op=await seed(client);
    await client.query('SET LOCAL ROLE service_role');
    const result=(await finish(client,op.id,'succeeded',{conversation_id:op.conversation,content:'Grounded answer'})).rows[0];
    assert.equal(result.status,'succeeded');
    assert.equal(result.replay,false);
    assert.ok(result.result_message_id);
    await client.query('RESET ROLE');
    assert.deepEqual((await client.query('SELECT status,result_message_id FROM app.ai_operations WHERE id=$1',[op.id])).rows,
      [{status:'succeeded',result_message_id:result.result_message_id}]);
    assert.deepEqual((await client.query('SELECT owner_id,conversation_id,role,content,operation_id FROM public.messages')).rows,
      [{owner_id:op.subject,conversation_id:op.conversation,role:'assistant',content:'Grounded answer',operation_id:op.id}]);
    assert.equal((await client.query('SELECT credit_balance FROM public.profiles WHERE id=$1',[op.subject])).rows[0].credit_balance,19);
  });
});

test('conversation admission binds context before execution and rejects replay into another chat',async()=>{
  await withDatabase(async client=>{
    const op=await seed(client);
    const other=(await client.query('INSERT INTO public.conversations(owner_id) VALUES ($1) RETURNING id',[op.subject])).rows[0].id;
    await client.query('SET LOCAL ROLE service_role');
    const args=[op.subject,'chat_message','bound-key','bound-input',op.conversation];
    const result=(await client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5::uuid)',args)).rows[0];
    assert.equal(result.replay,false);
    assert.equal((await client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5::uuid)',args)).rows[0].replay,true);
    await client.query('SAVEPOINT wrong_context');
    await assert.rejects(client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5::uuid)',[...args.slice(0,4),other]),
      error=>error.message==='OPERATION_CONTEXT_MISMATCH');
    await client.query('ROLLBACK TO SAVEPOINT wrong_context');
    await client.query('RESET ROLE');
    assert.equal((await client.query('SELECT conversation_id FROM app.ai_operations WHERE id=$1',[result.operation_id])).rows[0].conversation_id,op.conversation);
  });
});

async function snapshot(client) {
  return (await client.query(`SELECT
    (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]') FROM public.profiles p) AS profiles,
    (SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o.id),'[]') FROM app.ai_operations o) AS operations,
    (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.id),'[]') FROM public.credit_entries e) AS ledger,
    (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.id),'[]') FROM public.messages m) AS messages,
    (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.id),'[]') FROM public.conversations c) AS conversations`)).rows;
}

async function rejectsWithoutMutation(client,run,message) {
  const before=await snapshot(client);
  await client.query('SET LOCAL ROLE service_role');
  await client.query('SAVEPOINT rejected_action');
  await assert.rejects(run(),error=>error.message===message);
  await client.query('ROLLBACK TO SAVEPOINT rejected_action');
  await client.query('RESET ROLE');
  assert.deepEqual(await snapshot(client),before);
}

test('deletion tombstone rejects finalization without persisting output',async()=>{
  await withDatabase(async client=>{
    const op=await seed(client);
    await client.query('INSERT INTO app.deleted_subjects(subject) VALUES ($1)',[op.subject]);
    await rejectsWithoutMutation(client,()=>finish(client,op.id,'succeeded',{conversation_id:op.conversation,content:'Late'}),'ACCOUNT_DELETING');
  });
});

for(const [label,status,result] of [
  ['null status',null,null],['invalid transition','refunded',null],['failed with output','failed',{content:'x'}],
  ['missing result','succeeded',null],['array result','succeeded',[]],['JSON null','succeeded','json-null'],
  ['empty content','succeeded',{content:''}],['blank content','succeeded',{content:'   '}],
  ['tabs only','succeeded',{content:'\t\t'}],['newlines only','succeeded',{content:'\n\r\n'}],
  ['mixed ASCII whitespace','succeeded',{content:' \t\r\n\f\v '}],
  ['missing content','succeeded',{}],['null content','succeeded',{content:null}],
  ['missing conversation','succeeded',{content:'x',conversation_id:undefined}],
  ['null conversation','succeeded',{content:'x',conversation_id:null}],
  ['non-text content','succeeded',{content:5}],['oversized content','succeeded',{content:'x'.repeat(32001)}],
  ['unknown field','succeeded',{content:'x',latitude:41}],['invalid conversation','succeeded',{content:'x',conversation_id:'not-a-uuid'}],
]) {
  test(`finalizer rejects ${label} without mutation`,async()=>{
    await withDatabase(async client=>{
      const op=await seed(client);
      const input=result==='json-null'?'null':Array.isArray(result)?result:result===null?null:{conversation_id:op.conversation,...result};
      const call=()=>result==='json-null'?client.query('SELECT * FROM public.finalize_ai_operation($1,$2,\'null\'::jsonb)',[op.id,status]):finish(client,op.id,status,input);
      await rejectsWithoutMutation(client,call,'INVALID_ARGUMENTS');
    });
  });
}

for(const corruption of ['missing pointer','wrong message operation','wrong owner','stray pending result']) {
  test(`inconsistent finalization state fails closed: ${corruption}`,async()=>{
    await withDatabase(async client=>{
      const op=await seed(client);
      const other=await seed(client,'owner-b');
      const input={conversation_id:op.conversation,content:'Original'};
      if(corruption==='stray pending result') {
        await client.query("INSERT INTO public.messages(conversation_id,owner_id,role,content,operation_id) VALUES ($1,$2,'assistant','stray',$3)",[op.conversation,op.subject,op.id]);
      } else {
        await client.query('SET LOCAL ROLE service_role');
        const result=(await finish(client,op.id,'succeeded',input)).rows[0];
        await client.query('RESET ROLE');
        if(corruption==='missing pointer') await client.query('UPDATE app.ai_operations SET result_message_id=NULL WHERE id=$1',[op.id]);
        if(corruption==='wrong message operation') await client.query('UPDATE public.messages SET operation_id=$1 WHERE id=$2',[other.id,result.result_message_id]);
        if(corruption==='wrong owner') await client.query('UPDATE public.messages SET owner_id=$1,conversation_id=$2 WHERE id=$3',[other.subject,other.conversation,result.result_message_id]);
      }
      await rejectsWithoutMutation(client,()=>finish(client,op.id,'succeeded',input),'FINALIZATION_INTEGRITY_ERROR');
    });
  });
}

for(const target of ['message','conversation','operation']) {
  test(`a late ${target} failure rolls back output and success together`,async()=>{
    await withDatabase(async client=>{
      const op=await seed(client);
      const table={message:'public.messages',conversation:'public.conversations',operation:'app.ai_operations'}[target];
      const event=target==='message'?'INSERT':'UPDATE';
      await client.query(`CREATE FUNCTION pg_temp.reject_finalization() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'SYNTHETIC_WRITE_FAILURE'; END; $$;
        CREATE TRIGGER reject_finalization BEFORE ${event} ON ${table} FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_finalization()`);
      await rejectsWithoutMutation(client,()=>finish(client,op.id,'succeeded',{conversation_id:op.conversation,content:'Result'}),'SYNTHETIC_WRITE_FAILURE');
    });
  });
}

for(const role of ['anon','authenticated']) {
  for(const fn of ['public.finalize_ai_operation(uuid,text,jsonb)','public.begin_ai_conversation_operation(text,text,text,text,uuid)']) {
    test(`${role} cannot execute ${fn}`,async()=>{
      await withDatabase(async client=>{
        const op=await seed(client);
        assert.equal((await client.query("SELECT has_schema_privilege($1,'public','USAGE') AS allowed",[role])).rows[0].allowed,true);
        assert.equal((await client.query("SELECT has_function_privilege($1,$2,'EXECUTE') AS allowed",[role,fn])).rows[0].allowed,false);
        await client.query(`SET LOCAL ROLE ${role}`);
        const call=fn.includes('finalize')?finish(client,op.id,'succeeded',{conversation_id:op.conversation,content:'forged'}):
          client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5)',[op.subject,'chat_message','forged','input',op.conversation]);
        await assert.rejects(call,error=>error.code==='42501' && error.message.includes('function'));
      });
    });
  }
}

test('owners can read only their conversations and messages; browser writes are denied',async()=>{
  await withDatabase(async client=>{
    const a=await seed(client),b=await seed(client,'owner-b');
    await client.query('SET LOCAL ROLE service_role');
    await finish(client,a.id,'succeeded',{conversation_id:a.conversation,content:'A private result'});
    await finish(client,b.id,'succeeded',{conversation_id:b.conversation,content:'B private result'});
    await client.query('RESET ROLE');
    await client.query("SELECT set_config('request.jwt.claim.sub','owner-a',true)");
    await client.query('SET LOCAL ROLE authenticated');
    assert.deepEqual((await client.query('SELECT id FROM public.conversations')).rows,[{id:a.conversation}]);
    assert.deepEqual((await client.query('SELECT content FROM public.messages')).rows,[{content:'A private result'}]);
    for(const sql of [
      "INSERT INTO public.conversations(owner_id) VALUES ('owner-b')",
      `INSERT INTO public.messages(conversation_id,owner_id,role,content) VALUES ('${a.conversation}','owner-a','assistant','forged')`,
      "UPDATE public.messages SET content='forged'",'DELETE FROM public.messages','DELETE FROM public.conversations',
    ]) {
      await client.query('SAVEPOINT client_write');
      await assert.rejects(client.query(sql),error=>error.code==='42501');
      await client.query('ROLLBACK TO SAVEPOINT client_write');
    }
    await client.query("SELECT set_config('request.jwt.claim.sub','owner-b',true)");
    assert.deepEqual((await client.query('SELECT content FROM public.messages')).rows,[{content:'B private result'}]);
  });
});

test('both new RPCs are restricted definers with an empty search_path',async()=>{
  await withDatabase(async client=>{
    for(const fn of ['public.finalize_ai_operation(uuid,text,jsonb)','public.begin_ai_conversation_operation(text,text,text,text,uuid)']) {
      const row=(await client.query('SELECT prosecdef,proconfig FROM pg_proc WHERE oid=$1::regprocedure',[fn])).rows[0];
      assert.equal(row.prosecdef,true);
      assert.ok(row.proconfig.includes('search_path=""'));
      assert.equal((await client.query("SELECT has_function_privilege('service_role',$1,'EXECUTE') AS allowed",[fn])).rows[0].allowed,true);
    }
  });
});

test('exact maximum Unicode content is retained and replay does not move timestamps',async()=>{
  await withDatabase(async client=>{
    const op=await seed(client);
    const content='界'.repeat(32000);
    await client.query('SET LOCAL ROLE service_role');
    await finish(client,op.id,'succeeded',{conversation_id:op.conversation,content});
    await client.query('RESET ROLE');
    const before=await snapshot(client);
    assert.equal((await client.query('SELECT content FROM public.messages')).rows[0].content,content);
    await client.query('SET LOCAL ROLE service_role');
    await finish(client,op.id,'succeeded',{conversation_id:op.conversation,content:'Must not replace persisted result'});
    await client.query('RESET ROLE');
    assert.deepEqual(await snapshot(client),before);
  });
});

test('admission refuses a foreign conversation without creating a debit',async()=>{
  await withDatabase(async client=>{
    const a=await seed(client),b=await seed(client,'owner-b');
    await rejectsWithoutMutation(client,()=>client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5)',
      [a.subject,'chat_message','foreign','input',b.conversation]),'CONVERSATION_NOT_FOUND');
  });
});

test('legacy unbound admission cannot be retrospectively attached to a conversation',async()=>{
  await withDatabase(async client=>{
    const op=await seed(client);
    await client.query('SET LOCAL ROLE service_role');
    const legacy=(await client.query('SELECT * FROM public.begin_ai_operation($1,$2,$3,$4)',[op.subject,'chat_message','legacy','legacy-input'])).rows[0];
    await client.query('RESET ROLE');
    await rejectsWithoutMutation(client,()=>client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5)',
      [op.subject,'chat_message','legacy','legacy-input',op.conversation]),'OPERATION_CONTEXT_MISMATCH');
    await rejectsWithoutMutation(client,()=>finish(client,legacy.operation_id,'succeeded',{conversation_id:op.conversation,content:'Legacy'}),'OPERATION_CONTEXT_MISMATCH');
  });
});

test('null and missing operation IDs cannot finalize',async()=>{
  await withDatabase(async client=>{
    await rejectsWithoutMutation(client,()=>finish(client,null,'failed'),'INVALID_ARGUMENTS');
    await rejectsWithoutMutation(client,()=>finish(client,'00000000-0000-0000-0000-000000000000','failed'),'OPERATION_NOT_FOUND');
  });
});

test('photo admission can finalize a text-only assistant result without metadata fabrication',async()=>{
  await withDatabase(async client=>{
    const op=await seed(client);
    await client.query('SET LOCAL ROLE service_role');
    const photo=(await client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5)',
      [op.subject,'photo_id','photo','validated-photo-version',op.conversation])).rows[0];
    assert.equal(photo.balance,17);
    await finish(client,photo.operation_id,'succeeded',{conversation_id:op.conversation,content:'Identification explanation'});
    await client.query('RESET ROLE');
    assert.deepEqual((await client.query('SELECT poi_id,poi_name_snapshot,photo_s3_key,audio_s3_key FROM public.messages')).rows,
      [{poi_id:null,poi_name_snapshot:null,photo_s3_key:null,audio_s3_key:null}]);
  });
});

for(const action of ['narration','unknown',null]) {
  test(`conversation admission rejects unsupported action ${action}`,async()=>{
    await withDatabase(async client=>{
      const op=await seed(client);
      await rejectsWithoutMutation(client,()=>client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5)',
        [op.subject,action,'unsupported','input',op.conversation]),'UNSUPPORTED_ACTION');
    });
  });
}

test('composite conversation owner FK rejects privileged cross-owner message insertion',async()=>{
  await withDatabase(async client=>{
    const a=await seed(client),b=await seed(client,'owner-b');
    await assert.rejects(client.query("INSERT INTO public.messages(conversation_id,owner_id,role,content) VALUES ($1,$2,'assistant','wrong owner')",
      [b.conversation,a.subject]),error=>error.code==='23503');
  });
});

for(const [label,key,fingerprint,missingConversation] of [
  ['null conversation','new','input',true],['null key',null,'input',false],
  ['blank key',' ','input',false],['long key','x'.repeat(201),'input',false],
  ['null fingerprint','new',null,false],['blank fingerprint','new',' ',false],
  ['long fingerprint','new','x'.repeat(201),false],
]) {
  test(`conversation wrapper rejects ${label} without mutation`,async()=>{
    await withDatabase(async client=>{
      const op=await seed(client);
      await rejectsWithoutMutation(client,()=>client.query('SELECT * FROM public.begin_ai_conversation_operation($1,$2,$3,$4,$5)',
        [op.subject,'chat_message',key,fingerprint,missingConversation?null:op.conversation]),'INVALID_ARGUMENTS');
    });
  });
}

test('accepted surrounding whitespace is preserved byte-for-byte',async()=>{
  await withDatabase(async client=>{
    const op=await seed(client);
    const content=' \t\nActual answer\r\f\v ';
    await client.query('SET LOCAL ROLE service_role');
    await finish(client,op.id,'succeeded',{conversation_id:op.conversation,content});
    await client.query('RESET ROLE');
    assert.equal((await client.query('SELECT content FROM public.messages')).rows[0].content,content);
  });
});

test('conversation/message schema closes the operation result FK cycle',async()=>{
  await withDatabase(async client=>{
    assert.deepEqual((await client.query(`SELECT to_regclass('public.conversations') IS NOT NULL AS conversations,
      to_regclass('public.messages') IS NOT NULL AS messages,
      EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='app' AND table_name='ai_operations'
      AND column_name='result_message_id') AS result_reference`)).rows,
    [{conversations:true,messages:true,result_reference:true}]);
  });
});
