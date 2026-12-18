/** Merchant CSV downloads carry only the fields displayed in that screen, not the tenant archive. */
type Cell = string | number;

const formulaStart = /^(?:[\t\r\n]|[\s\u0000-\u001f\u007f\ufeff]*[=+\-@＝＋－＠])/u;

export function merchantCsv(filename: string, rows: Cell[][]): Response {
  const csv = rows.map(row => row.map(cell => {
    const raw = String(cell);
    const safe = typeof cell === 'string' && formulaStart.test(raw) ? `'${raw}` : raw;
    return `"${safe.replaceAll('"', '""')}"`;
  }).join(',')).join('\r\n');
  return new Response(csv + '\r\n', {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
