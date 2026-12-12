// Same-origin JSON client. Every API error has { error: { code, message, fields?, retryable } }.
export class ApiFailure extends Error {
  constructor(public status: number, public code: string, message: string, public fields?: { field: string; message: string }[], public retryable = false) {
    super(message);
  }
}

export function newKey(prefix = 'k'): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return `${prefix}-${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}

export async function api<T = any>(method: string, path: string, body?: unknown, opts: { idempotencyKey?: string; signal?: AbortSignal; raw?: Blob; contentType?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;
  let payload: BodyInit | undefined;
  if (opts.raw) {
    payload = opts.raw;
    headers['content-type'] = opts.contentType ?? opts.raw.type;
  } else if (body !== undefined || method !== 'GET') {
    payload = JSON.stringify(body ?? {});
    headers['content-type'] = 'application/json';
  }
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: method === 'GET' ? undefined : payload, credentials: 'same-origin', signal: opts.signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiFailure(0, 'OFFLINE', navigator.onLine ? 'Could not reach HuhPerks. Check your connection and try again.' : 'You are offline. Reconnect and try again.', undefined, true);
  }
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const e = json?.error;
    throw new ApiFailure(res.status, e?.code ?? 'INTERNAL', e?.message ?? 'Something went wrong. Please try again.', e?.fields, e?.retryable ?? res.status >= 500);
  }
  return json as T;
}

export interface Me {
  user: { id: string; email: string; displayName: string } | null;
  shops: { tenantId: string; role: 'owner' | 'manager' | 'staff'; locationId: string | null; name: string }[];
}
