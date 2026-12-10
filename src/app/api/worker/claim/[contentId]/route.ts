import { NextResponse } from 'next/server';
import { getErrorStatusAndMessage, getStudioService } from '../../../../../../server/studioService';

export const dynamic = 'force-dynamic';

export async function POST(
  _req: Request,
  context: { params: Promise<{ contentId: string }> }
) {
  try {
    const { contentId } = await context.params;
    const result = getStudioService().claimWorkerJob(contentId);
    return NextResponse.json(result);
  } catch (err) {
    const { statusCode, message } = getErrorStatusAndMessage(err, 'Failed to claim pending job.');
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}
