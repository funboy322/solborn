/** Parses a model's JSON answer, tolerating a surrounding ``` fence. Null if not JSON. */
export function parseModelJson(raw: string): unknown | null {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/, '')
    .trim()
  try {
    return JSON.parse(stripped)
  } catch {
    return null
  }
}
