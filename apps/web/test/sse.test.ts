import { describe, expect, it } from 'vitest';
import { createSseParser } from '../src/lib/sse';

describe('createSseParser', () => {
  it('emits complete events across arbitrary chunk boundaries', () => {
    const out: string[] = [];
    const parser = createSseParser((d) => out.push(d));
    parser.push('data: {"a":1}\n\nda');
    parser.push('ta: {"b":2}\r\n\r\n');
    parser.push('event: x\ndata: {"c":3}');
    expect(out).toEqual(['{"a":1}', '{"b":2}']);
    parser.end();
    expect(out).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
  });

  it('ignores blocks without data lines', () => {
    const out: string[] = [];
    const parser = createSseParser((d) => out.push(d));
    parser.push(': keep-alive\n\n');
    parser.end();
    expect(out).toEqual([]);
  });
});
