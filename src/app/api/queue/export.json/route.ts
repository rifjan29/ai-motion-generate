import { NextResponse } from 'next/server';
import { getErrorStatusAndMessage, getStudioService } from '../../../../../server/studioService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const json = await getStudioService().exportQueueJson();
    return new NextResponse(json, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="content_queue.json"',
      },
    });
  } catch (err) {
    const { statusCode, message } = getErrorStatusAndMessage(err, 'Failed to export JSON.');
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}
