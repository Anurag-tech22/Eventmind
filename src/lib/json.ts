import { err, ok, type Result } from './result';

function tryParse(text: string): Result<unknown> {
  try {
    return ok(JSON.parse(text));
  } catch {
    return err('Response was not valid JSON');
  }
}

/** Parses model output, tolerating Markdown code fences and surrounding prose. */
export function parseJsonLoose(text: string): Result<unknown> {
  const stripped = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  const direct = tryParse(stripped);
  if (direct.ok) return direct;
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start >= 0 && end > start) return tryParse(stripped.slice(start, end + 1));
  return direct;
}

/** Strictly parses a JSON string without stripping fences or surrounding prose. */
export function parseJsonStrict(text: string): Result<unknown> {
  return tryParse(text);
}
