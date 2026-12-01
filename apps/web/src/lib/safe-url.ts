/** Returns the URL only when it is plain http(s); anything else (javascript:, data:) is dropped. */
export function safeHttpUrl(value: string): string | undefined {
  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:' ? value : undefined
  } catch {
    return undefined
  }
}
