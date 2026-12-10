import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatDuration,
  formatRelativeTime,
  truncateHash,
} from '@/lib/formatters';

describe('lib/formatters', () => {
  it('formats byte sizes accurately', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1048576)).toBe('1.0 MB');
  });

  it('formats durations across units', () => {
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(135)).toBe('2m 15s');
    expect(formatDuration(7200)).toBe('2h 0m');
    expect(formatDuration(90000)).toBe('1d 1h');
  });

  it('formats relative timestamps and truncates hashes', () => {
    const now = Date.parse('2026-12-06T01:00:00Z');
    expect(formatRelativeTime(now - 30_000, now)).toBe('30s ago');
    expect(formatRelativeTime(now - 300_000, now)).toBe('5m ago');

    const digest = '0123456789abcdef0123456789abcdef';
    expect(truncateHash(digest, 6, 4)).toBe('012345…cdef');
  });
});
