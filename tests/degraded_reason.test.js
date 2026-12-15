import { describe, expect, it } from 'vitest';
import { friendlyDegradedReason } from '../server/pipeline.js';

describe('Degraded-mode reasons', () => {
  it('never leaks raw provider payloads', () => {
    const raw =
      'Groq HTTP 401: {"error":{"message":"Invalid API Key","type":"invalid_request_error","code":"invalid_api_key"}}';
    const reason = friendlyDegradedReason(raw);
    expect(reason).toBe(
      'The AI provider rejected the API key. Check it in Settings, or continue with rule-based mode.'
    );
    expect(reason).not.toMatch(/Groq|HTTP|invalid_api_key|\{/);
  });

  it('maps rate limits, timeouts, and outages to friendly messages', () => {
    expect(friendlyDegradedReason('Gemini HTTP 429: quota exceeded')).toMatch(/rate-limited/i);
    expect(friendlyDegradedReason('The request timed out')).toMatch(/took too long/i);
    expect(friendlyDegradedReason('Groq HTTP 503: unavailable')).toMatch(/temporarily unavailable/i);
    expect(friendlyDegradedReason('fetch failed')).toMatch(/Could not reach/i);
  });

  it('falls back to a generic reason for unknown errors', () => {
    const reason = friendlyDegradedReason('something odd happened');
    expect(reason).toBe('AI verification was unavailable, so analysis continued in rule-based mode.');
    expect(reason).not.toContain('something odd');
  });
});
