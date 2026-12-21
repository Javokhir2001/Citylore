import { ChatPanel } from '../../components/chat-panel';

export const metadata = { title: 'Stories' };
export default async function ChatPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const query=await searchParams;
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const poiId=typeof query.poi==='string'&&uuid.test(query.poi)?query.poi:undefined;
  const conversationId=typeof query.conversation==='string'&&uuid.test(query.conversation)?query.conversation:undefined;
  return <section data-immersive="chat" className="flex min-h-0 flex-1 flex-col gap-3 has-[[data-guest-chat]]:mx-auto has-[[data-guest-chat]]:w-full has-[[data-guest-chat]]:max-w-[760px]">
    <h1 className="text-xl font-medium tracking-tight">Your city guide</h1>
    <ChatPanel fresh={query.new==='1'} {...(poiId?{poiId}:{})} {...(conversationId?{conversationId}:{})}/>
  </section>;
}
