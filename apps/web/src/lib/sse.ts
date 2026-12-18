// Incremental parser for the `data:` lines of a Server-Sent Events stream read through fetch
// (EventSource only supports GET, and the chat needs a POST body).
export const createSseParser = (onData: (data: string) => void) => {
  let buffer = '';
  const flush = (block: string) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n');
    if (data) onData(data);
  };
  return {
    push(chunk: string) {
      buffer += chunk;
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';
      blocks.forEach(flush);
    },
    end() {
      if (buffer.trim()) flush(buffer);
      buffer = '';
    },
  };
};
