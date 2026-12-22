import { unicodeLength } from '../../lib/chat-pricing.ts';
import type { ChatContext } from '../core/chat.ts';
export type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;
export type Provider = (context: ChatContext, signal: AbortSignal) => AsyncIterable<string>;
export type Admission = { operation_id: string; status: string; replay: boolean; context?: ChatContext;
  billing?:{max_answer_chars:number;reserved_credits:number;question_characters:number} };
export function chatStream(admission: Admission, conversation: string, rpc: Rpc, provider: Provider, requestSignal: AbortSignal): Response {
  const controller = new AbortController();
  const signal = AbortSignal.any([requestSignal, controller.signal, AbortSignal.timeout(25000)]);
  let closed = false;
  const body = new ReadableStream<Uint8Array>({
    async start(output) {
      const emit = (type: string, payload: Record<string,unknown> = {}) => {
        if (!closed) output.enqueue(new TextEncoder().encode(JSON.stringify({type,...payload})+'\n'));
      };
      try {
        emit('op',{id:admission.operation_id});
        if (admission.replay) { emit('recovery',{status:admission.status}); return; }
        if (!admission.context || signal.aborted) throw new Error('ABORTED');
        let content = '';let limited=false;
        for await (const token of provider(admission.context, signal)) {
          signal.throwIfAborted();
          if (typeof token !== 'string' || new TextEncoder().encode(content+token).length>32000) throw new Error('OUTPUT_LIMIT');
          let accepted=token;
          if(admission.billing){
            unicodeLength(content+token);
            accepted=Array.from(token).slice(0,admission.billing.max_answer_chars-unicodeLength(content)).join('');
          }
          content += accepted;
          if(accepted)emit('token',{text:accepted});
          if(admission.billing&&unicodeLength(content)>=admission.billing.max_answer_chars){limited=true;controller.abort();break;}
        }
        if(limited)requestSignal.throwIfAborted();else signal.throwIfAborted();
        if (!content.trim()) throw new Error('EMPTY_RESULT');
        const result = await (admission.billing
          ?rpc('finalize_priced_chat_turn',{p_operation_id:admission.operation_id,p_result_msg:{conversation_id:conversation,content}})
          :rpc('finalize_ai_operation',{p_operation_id:admission.operation_id,p_new_status:'succeeded',p_result_msg:{conversation_id:conversation,content}})) as {status:string;result_message_id:string;charged_credits?:number}[];
        if (!Array.isArray(result) || result[0]?.status!=='succeeded' || !result[0]?.result_message_id) throw new Error('NOT_COMMITTED');
        emit('done',{messageId:result[0].result_message_id});
      } catch {
        if (!admission.replay) {
          // Do not mark failed before refund; refund itself is atomic and terminal.
          // An ambiguous successful commit must never be compensated: DB refund
          // returns the existing succeeded state without changing its ledger.
          try { await rpc('refund_ai_operation',{p_operation_id:admission.operation_id}); } catch { /* owner recovery expires pending */ }
        }
        emit('error',{code:'GENERATION_INTERRUPTED'});
      } finally {
        if (!closed) {closed=true;output.close();}
      }
    },
    cancel() { closed=true;controller.abort(); },
  });
  return new Response(body,{headers:{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'private, no-store',vary:'Cookie','x-content-type-options':'nosniff'}});
}
