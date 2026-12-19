import { chatRequest } from '../../../server/chat/api';
export const runtime = 'nodejs';
export const maxDuration = 60;
export const POST = (request: Request) => chatRequest(request, 'send');
