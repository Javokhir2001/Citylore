import { chatRequest } from '../../../../server/chat/api';
export const runtime = 'nodejs';
export const GET = (request: Request) => chatRequest(request, 'history');
