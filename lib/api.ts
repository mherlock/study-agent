// Small helpers shared by every route in app/api.
export async function readBody<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function fail(err: unknown) {
  if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
  console.error(err);
  return Response.json({ error: "Internal error" }, { status: 500 });
}

export function need<T>(value: T | undefined | null, name: string): T {
  if (value === undefined || value === null || value === "") throw new HttpError(400, `Missing ${name}`);
  return value;
}
