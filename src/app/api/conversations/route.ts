import { chatRequest } from '../../../server/chat/api';
export const runtime = 'nodejs';
export const GET = (request: Request) => chatRequest(request, 'list');
export const POST = (request: Request) => chatRequest(request, 'create');
