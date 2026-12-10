import { NextResponse } from 'next/server';
import { getErrorStatusAndMessage, getStudioService } from '../../../../../server/studioService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const result = await getStudioService().getNextWorkerJob();
    return NextResponse.json(result);
  } catch (err) {
    const { statusCode, message } = getErrorStatusAndMessage(err, 'Failed to fetch next pending job.');
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}
