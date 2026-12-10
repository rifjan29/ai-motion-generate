import { NextResponse } from 'next/server';
import { getErrorStatusAndMessage, getStudioService } from '../../../../../../server/studioService';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ contentId: string }> }
) {
  try {
    const { contentId } = await context.params;
    const body = await req.json();
    const result = getStudioService().updateWorkerJobStatus(contentId, body);
    return NextResponse.json(result);
  } catch (err) {
    const { statusCode, message } = getErrorStatusAndMessage(err, 'Failed to update worker status.');
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}
