/** Parses the JSON body a mocked fetch was called with. Test-only helper. */
export function parseRequestBody(init: RequestInit | undefined): unknown {
  if (typeof init?.body !== 'string') {
    throw new Error('Expected the request body to be a JSON string');
  }
  return JSON.parse(init.body);
}
