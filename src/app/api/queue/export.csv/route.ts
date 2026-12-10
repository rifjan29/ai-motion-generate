import { NextResponse } from 'next/server';
import { getErrorStatusAndMessage, getStudioService } from '../../../../../server/studioService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const csv = await getStudioService().exportQueueCsv();
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="content_queue.csv"',
      },
    });
  } catch (err) {
    const { statusCode, message } = getErrorStatusAndMessage(err, 'Failed to export CSV.');
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}
