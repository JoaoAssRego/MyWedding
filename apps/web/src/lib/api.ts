// The only file that calls fetch. Every request goes to the same origin
// (/api/v1, proxied by Vite in development), so the httpOnly session cookie
// travels by itself and JavaScript never sees a token.

const BASE = "/api/v1";

export type Params = Record<string, string | number | boolean | null | undefined>;

export interface Meta {
  page: number;
  per: number;
  total: number;
}

export interface Page<T> {
  data: T[];
  meta?: Meta;
}

/** An error the API answered with: { error: { code, message, fields? } }. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string[]>;

  constructor(status: number, code: string, message: string, fields: Record<string, string[]> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function url(path: string, params?: Params): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== null && value !== undefined && value !== "") query.set(key, String(value));
  }
  const text = query.toString();
  return `${BASE}${path}${text ? `?${text}` : ""}`;
}

interface SendOptions {
  params?: Params;
  body?: unknown;
  form?: FormData;
}

async function send<T>(method: string, path: string, options: SendOptions = {}): Promise<{ data: T; meta?: Meta }> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const init: RequestInit = { method, headers, credentials: "same-origin" };
  if (options.form) {
    init.body = options.form;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(url(path, options.params), init);
  } catch {
    throw new ApiError(0, "network", "Não foi possível falar com o servidor. Verifique sua conexão.");
  }

  if (response.status === 204) return { data: undefined as T };

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string; fields?: Record<string, string[]> } } | null)
      ?.error;
    throw new ApiError(
      response.status,
      error?.code ?? "unknown",
      error?.message ?? "Algo deu errado. Tente de novo em instantes.",
      error?.fields,
    );
  }
  return payload as { data: T; meta?: Meta };
}

export const api = {
  get: <T>(path: string, params?: Params) => send<T>("GET", path, { params }).then((r) => r.data),
  /** A paginated list: the rows and { page, per, total }. */
  page: <T>(path: string, params?: Params) => send<T[]>("GET", path, { params }) as Promise<Page<T>>,
  post: <T>(path: string, body?: unknown) => send<T>("POST", path, { body: body ?? {} }).then((r) => r.data),
  put: <T>(path: string, body?: unknown) => send<T>("PUT", path, { body: body ?? {} }).then((r) => r.data),
  patch: <T>(path: string, body?: unknown) => send<T>("PATCH", path, { body: body ?? {} }).then((r) => r.data),
  delete: (path: string) => send<void>("DELETE", path).then(() => undefined),
  upload: <T>(path: string, form: FormData) => send<T>("POST", path, { form }).then((r) => r.data),
};

/** The message to show for anything a query or mutation can throw. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Algo deu errado. Tente de novo em instantes.";
}

/** The first message the API attached to a field, if any. */
export function fieldError(error: unknown, ...names: string[]): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  for (const name of names) {
    const message = error.fields[name]?.[0];
    if (message) return message;
  }
  return undefined;
}
