import { mapRequest } from '../../../../server/map/api';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => mapRequest(request, true);
