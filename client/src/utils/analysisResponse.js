export async function readAnalysisResponse(response, onStage) {
  if (!response.headers.get('Content-Type')?.includes('application/x-ndjson')) {
    return response.json();
  }

  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  let pending = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        const message = JSON.parse(line);
        if (message.stage) onStage(message.stage);
        if (message.result) return message.result;
        if (message.error) return { error: message.error };
      }
    }
    throw new Error('Analysis stream ended before the result arrived.');
  } finally {
    reader.releaseLock();
  }
}
