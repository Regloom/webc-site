import { error } from '@sveltejs/kit';
import { todayIsoDate } from '#lib/invoices/calculations.js';
import { invoicesToCsv, sampleInvoicesCsv } from '#lib/invoices/csv.js';
import { getSyncDb } from '#lib/server/db/index.js';
import { createInvoiceRepositories } from '#lib/server/invoices/repositories.js';

export async function GET({ locals, url }) {
  if (!locals.user) error(401, 'Unauthorized');

  if (url.searchParams.get('sample') === '1') {
    return new Response(sampleInvoicesCsv(), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="invoices_sample.csv"',
        'X-Robots-Tag': 'noindex'
      }
    });
  }

  const repos = createInvoiceRepositories(getSyncDb());
  const userId = locals.user.id;
  const clientId = url.searchParams.get('clientId') || '';
  const sellerId = url.searchParams.get('sellerId') || '';
  const status = url.searchParams.get('status') || '';

  let list = await repos.listInvoices(userId);
  if (clientId && clientId !== 'all') {
    list = list.filter((row) => row.clientId === clientId);
  }
  if (sellerId && sellerId !== 'all') {
    list = list.filter((row) => row.sellerProfileId === sellerId);
  }
  if (status === 'unpaid') {
    list = list.filter((row) => row.status === 'draft' || row.status === 'issued');
  } else if (status && status !== 'all') {
    list = list.filter((row) => row.status === status);
  }

  let slug = 'all';
  if (clientId && clientId !== 'all') {
    const cl = await repos.getClient(userId, clientId);
    if (cl?.name) {
      slug = cl.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32) || 'client';
    }
  }

  const csv = invoicesToCsv(list);
  const filename = `invoices_${slug}_${todayIsoDate()}.csv`;

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'X-Robots-Tag': 'noindex'
    }
  });
}
