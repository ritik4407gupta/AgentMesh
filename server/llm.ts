import { GoogleGenAI } from '@google/genai';
import type { BrainProvider } from '../src/shared/types.js';

let geminiClient: GoogleGenAI | null = null;

function getGemini(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

function groqModels(): string[] {
  const list = (process.env.GROQ_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  return list.length ? list : ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
}

// Rejects replies that are missing required fields, so the next model is tried instead of crashing later.
function assertShape(data: unknown, schema: any, path = 'response'): void {
  if (schema.type === 'object') {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`AI reply: ${path} is not an object.`);
    for (const key of schema.required ?? []) assertShape((data as any)[key], schema.properties[key], `${path}.${key}`);
  } else if (schema.type === 'array') {
    if (!Array.isArray(data)) throw new Error(`AI reply: ${path} is not a list.`);
    data.forEach((item, i) => assertShape(item, schema.items, `${path}[${i}]`));
  } else if (typeof data !== schema.type) {
    throw new Error(`AI reply: ${path} is missing or not a ${schema.type}.`);
  }
}

export function getBrainAvailability() {
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const groqConfigured = Boolean(process.env.GROQ_API_KEY?.trim());
  let activeBrainLabel = 'Unconfigured';
  if (geminiConfigured && groqConfigured) activeBrainLabel = 'Gemini + Groq';
  else if (geminiConfigured) activeBrainLabel = 'Gemini (gemini-helium)';
  else if (groqConfigured) activeBrainLabel = `Groq (${groqModels()[0]})`;
  return { geminiConfigured, groqConfigured, activeBrainLabel };
}

interface CallJsonOptions {
  systemInstruction: string;
  userPrompt: string;
  schema: Record<string, unknown>;
  mode: BrainProvider;
  agentPreference: 'gemini' | 'groq';
}

export interface LlmResult<T> {
  data: T;
  brainUsed: string;
  latencyMs: number;
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

async function callGeminiJson<T>(
  systemInstruction: string,
  userPrompt: string,
  schema: Record<string, unknown>,
): Promise<{ data: T; brainUsed: string }> {
  const ai = getGemini();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: userPrompt,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty response payload.');
  }
  const parsed = JSON.parse(stripJsonFences(text)) as T;
  assertShape(parsed, schema);
  return { data: parsed, brainUsed: 'Gemini · gemini-helium' };
}

async function callGroqJson<T>(
  systemInstruction: string,
  userPrompt: string,
  schema: Record<string, unknown>,
  model: string,
): Promise<{ data: T; brainUsed: string }> {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) {
    throw new Error('GROQ_API_KEY is not configured on the server.');
  }

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `${systemInstruction}\nRespond with valid JSON only, matching this JSON Schema exactly: ${JSON.stringify(schema)}` },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Groq API error (${res.status}): ${errText.slice(0, 240)}`);
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = json.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('Groq returned an empty completion.');
  }
  const parsed = JSON.parse(stripJsonFences(content)) as T;
  assertShape(parsed, schema);
  return { data: parsed, brainUsed: `Groq · ${model}` };
}

export async function runAgentJson<T>(opts: CallJsonOptions): Promise<LlmResult<T>> {
  const start = Date.now();
  const { geminiConfigured, groqConfigured } = getBrainAvailability();

  const tryOrder: ('gemini' | 'groq')[] = [];
  if (opts.mode === 'gemini') {
    tryOrder.push('gemini');
  } else if (opts.mode === 'groq') {
    tryOrder.push('groq');
  } else {
    if (opts.agentPreference === 'groq' && groqConfigured) {
      tryOrder.push('groq');
      if (geminiConfigured) tryOrder.push('gemini');
    } else {
      if (geminiConfigured) tryOrder.push('gemini');
      if (groqConfigured) tryOrder.push('groq');
    }
  }

  if (tryOrder.length === 0) {
    throw new Error(
      'No AI provider key is configured on the server. Set GEMINI_API_KEY (or optional GROQ_API_KEY) in Settings > Secrets.',
    );
  }

  let lastError: unknown = null;
  const attempts = tryOrder.flatMap((provider) =>
    provider === 'gemini'
      ? [() => callGeminiJson<T>(opts.systemInstruction, opts.userPrompt, opts.schema)]
      : groqModels().map((model) => () => callGroqJson<T>(opts.systemInstruction, opts.userPrompt, opts.schema, model)),
  );
  for (const attempt of attempts) {
    try {
      const result = await attempt();
      return {
        data: result.data,
        brainUsed: result.brainUsed,
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      lastError = err;
    }
  }

  const msg = lastError instanceof Error ? lastError.message : 'All configured AI providers failed.';
  throw new Error(msg);
}
