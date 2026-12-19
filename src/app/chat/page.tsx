import { ChatPanel } from '../../components/chat-panel';
import { PageHeading } from '../../components/page-heading';

export const metadata = { title: 'Stories' };
export default async function ChatPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const query=await searchParams;
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const poiId=typeof query.poi==='string'&&uuid.test(query.poi)?query.poi:undefined;
  const conversationId=typeof query.conversation==='string'&&uuid.test(query.conversation)?query.conversation:undefined;
  return <>
    <PageHeading eyebrow="Explore / Chat" title="Every place has a story." description="Bring a question. Leave with a different perspective."/>
    <ChatPanel {...(poiId?{poiId}:{})} {...(conversationId?{conversationId}:{})}/>
  </>;
}
