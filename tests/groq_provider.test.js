import { describe, it, expect, vi, afterEach } from 'vitest';
import { listProviderModels, testGroqConnection } from '../server/aiProvider.js';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('Groq provider detection', () => {
  it('lists chat models and excludes audio/embedding models', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: [
          { id: 'llama-3.3-70b-versatile' },
          { id: 'openai/gpt-oss-20b' },
          { id: 'whisper-large-v3' },
          { id: 'text-embedding-3-small' }
        ]
      })
    }));

    const result = await listProviderModels({ provider: 'groq', apiKey: 'gsk_test_1234567890' });

    expect(result.ok).toBe(true);
    expect(result.models.map((model) => model.id)).toEqual([
      'llama-3.3-70b-versatile',
      'openai/gpt-oss-20b'
    ]);
  });

  it('verifies a reasoning model even when visible content is empty', async () => {
    let sentBody = null;
    globalThis.fetch = vi.fn(async (url, options) => {
      sentBody = JSON.parse(options.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: '', reasoning: 'hidden reasoning' }, finish_reason: 'length' }]
        })
      };
    });

    const result = await testGroqConnection({
      apiKey: 'gsk_test_1234567890',
      model: 'openai/gpt-oss-20b'
    });

    expect(result.ok).toBe(true);
    expect(sentBody.max_completion_tokens).toBeGreaterThan(8);
    expect(sentBody.max_tokens).toBeUndefined();
  });

  it('surfaces the provider error message instead of a generic empty response', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ error: { message: 'Invalid API Key' } })
    }));

    const result = await testGroqConnection({
      apiKey: 'gsk_invalid_1234567890',
      model: 'llama-3.3-70b-versatile'
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe(400);
    expect(result.error).toBe('Invalid API Key');
  });
});
