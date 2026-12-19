import { scrubSecretFromText } from '../secrets';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function extractErrorDetail(body: string): string | null {
  const trimmed = body.trim();
  if (!trimmed) return null;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (isRecord(parsed)) {
      const errorValue = parsed.error;
      if (isRecord(errorValue) && typeof errorValue.message === 'string') {
        return errorValue.message;
      }
      if (typeof errorValue === 'string') return errorValue;
      if (typeof parsed.message === 'string') return parsed.message;
      if (typeof parsed.detail === 'string') return parsed.detail;
    }
  } catch {
    // Fall through to returning a short body excerpt.
  }

  return trimmed.slice(0, 300);
}

export function providerHttpError(
  label: string,
  status: number,
  body: string,
  secret?: string,
): Error {
  const detail = extractErrorDetail(body) ?? 'request failed';
  return new Error(scrubSecretFromText(`${label} error (${status}): ${detail}`, secret));
}

export function parseJsonBody<T>(body: string, label: string): T {
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new Error(`${label} returned a response that was not valid JSON.`);
  }
}
