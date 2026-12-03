export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function sendSuccess<T>(
  res: { status: (code: number) => { json: (body: unknown) => void } },
  statusCode: number,
  data: T
): void {
  res.status(statusCode).json({
    ok: true,
    data,
  });
}
