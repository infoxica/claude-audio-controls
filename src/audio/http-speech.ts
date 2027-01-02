/**
 * Claude serves Read aloud as a streaming HTTP response whose body carries
 * unmasked WebSocket frames (RFC 6455 section 5.2). Replay those frames as the
 * socket events ClaudePlayback already understands.
 */
export async function relaySpeech(body: ReadableStream<Uint8Array>, sink: EventTarget): Promise<void> {
  const reader = body.getReader();
  let pending = new Uint8Array(0);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const joined = new Uint8Array(pending.length + value.length);
      joined.set(pending); joined.set(value, pending.length);
      let at = 0;
      while (joined.length - at >= 2) {
        const head = joined[at], opcode = head & 15;
        let size = joined[at + 1], start = at + 2;
        // Fragmented, compressed, masked and 64-bit frames are not expected here.
        if ((head & 0xf0) !== 0x80 || size > 126) throw new Error('Unsupported speech frame');
        if (size === 126) {
          if (joined.length - at < 4) break;
          size = joined[at + 2] << 8 | joined[at + 3]; start = at + 4;
        }
        if (joined.length < start + size) break;
        const payload = joined.slice(start, start + size);
        at = start + size;
        if (opcode === 2) sink.dispatchEvent(new MessageEvent('message', { data: payload.buffer }));
        else if (opcode === 1) sink.dispatchEvent(new MessageEvent('message', { data: new TextDecoder().decode(payload) }));
        else if (opcode < 8 || opcode > 10) throw new Error('Unsupported speech frame');
      }
      pending = joined.slice(at);
    }
    sink.dispatchEvent(new Event('close'));
  } catch {
    sink.dispatchEvent(new Event('error'));
    void reader.cancel().catch(() => {});
  }
}

/** Express the HTTP speech endpoint as its socket URL so one matcher covers both. */
export function speechUrl(input: unknown): string {
  try {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.protocol === 'https:') url.protocol = 'wss:';
    return url.href;
  } catch { return ''; }
}
