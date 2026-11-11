import { config } from '../config.js';

/**
 * Thin wrapper over the Anthropic Messages API for streamed answers.
 * Credentials come from the environment (ANTHROPIC_API_KEY, or ANTHROPIC_AUTH_TOKEN).
 *
 * Interface used by the assistant (so tests can substitute a fake):
 *   stream({ system, messages, maxTokens, signal, onText }) ->
 *     { text, stopReason, refusal, usage: { inputTokens, outputTokens } }
 */
export class AnthropicLlm {
  constructor({
    model = config.ai.model,
    effort = config.ai.effort,
    fallbacks = config.ai.fallbacks,
    clientOptions = {}
  } = {}) {
    this.model = model;
    this.effort = effort;
    this.fallbacks = fallbacks;
    this.clientOptions = clientOptions; // e.g. { baseURL, fetch } (tests)
    this._client = null;
  }

  async _getClient() {
    if (!this._client) {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      this._client = new Anthropic({ maxRetries: 2, timeout: 60_000, ...this.clientOptions });
    }
    return this._client;
  }

  async stream({ system, messages, maxTokens, signal, onText }) {
    const client = await this._getClient();

    const params = {
      model: this.model,
      max_tokens: maxTokens,
      system,
      messages,
      // Thinking is always on for this model; effort is the cost/quality control.
      output_config: { effort: this.effort }
    };
    if (this.fallbacks) {
      // If a safety classifier declines the request, the API re-runs it on a fallback model.
      params.betas = ['server-side-fallback-2026-07-01'];
      params.fallbacks = 'default';
    }

    const stream = client.beta.messages.stream(params, { signal });
    if (onText) stream.on('text', delta => onText(delta));
    const final = await stream.finalMessage();

    const text = final.content
      .filter(block => block.type === 'text')
      .map(block => block.text)
      .join('');

    return {
      text,
      stopReason: final.stop_reason,
      refusal: final.stop_reason === 'refusal',
      usage: {
        inputTokens:
          (final.usage?.input_tokens || 0) +
          (final.usage?.cache_read_input_tokens || 0) +
          (final.usage?.cache_creation_input_tokens || 0),
        outputTokens: final.usage?.output_tokens || 0
      }
    };
  }
}
