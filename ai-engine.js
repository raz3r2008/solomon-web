'use strict';

const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434/api/chat';

const CONFIG = {
  onlineTimeout: 60000,
  ollamaTimeout: 120000,

  maxHistoryMessages: 10,
  maxHistoryItemLength: 8000,
  maxHistoryTotalLength: 30000,

  maxUserMessageLength: 16000,
  maxSystemPromptLength: 12000,

  onlineMaxTokens: 4096,
  ollamaMaxTokens: 1200
};

// ========================================
// GENERAL HELPERS
// ========================================

function safeString(value, maxLength = 10000) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function getTimeoutError(provider, seconds) {
  return new Error(
    `${provider} request timed out after ${seconds} seconds.`
  );
}

function extractText(content) {
  if (typeof content === 'string') {
    return content.trim();
  }

  if (Array.isArray(content)) {
    return content
      .map(part => {
        if (typeof part === 'string') return part;
        if (typeof part?.text === 'string') return part.text;
        return '';
      })
      .join('')
      .trim();
  }

  return '';
}

// ========================================
// TASK DETECTION
// ========================================

function detectTaskMode(message) {
  const text = String(message || '').toLowerCase();

  if (
    /\b(code|coding|program|programming|javascript|python|html|css|debug|bug|function|script|api|electron)\b/i.test(text)
  ) {
    return 'coding';
  }

  if (
    /\b(pdf|word|excel|spreadsheet|powerpoint|document|invoice|report|memo|proposal|resume|letter)\b/i.test(text)
  ) {
    return 'office';
  }

  if (
    /\b(research|fact.check|verify|sources|references|historical accuracy|compare|analysis|statistics|latest|news)\b/i.test(text)
  ) {
    return 'research';
  }

  if (
    /\b(image|picture|photo|video|music|song|audio|drawing|design|3d|cad|illustration)\b/i.test(text)
  ) {
    return 'creative';
  }

  return 'general';
}

function getTemperatureForTask(taskMode) {
  switch (taskMode) {
    case 'coding':
    case 'office':
      return 0.2;
    case 'research':
      return 0.3;
    case 'creative':
      return 0.7;
    default:
      return 0.4;
  }
}

// ========================================
// CLEAN CONVERSATION HISTORY
// ========================================

function cleanHistory(history = []) {
  if (!Array.isArray(history)) return [];

  const validHistory = history
    .filter(item =>
      item &&
      ['user', 'assistant'].includes(item.role) &&
      typeof item.content === 'string' &&
      item.content.trim()
    )
    .slice(-CONFIG.maxHistoryMessages)
    .map(item => ({
      role: item.role,
      content: safeString(
        item.content,
        CONFIG.maxHistoryItemLength
      )
    }));

  const result = [];
  let totalLength = 0;

  for (let i = validHistory.length - 1; i >= 0; i--) {
    const item = validHistory[i];

    if (
      totalLength + item.content.length >
      CONFIG.maxHistoryTotalLength
    ) {
      continue;
    }

    result.unshift(item);
    totalLength += item.content.length;
  }

  return result;
}

// ========================================
// REQUEST WITH TIMEOUT
// ========================================

async function fetchWithTimeout(url, options, timeoutMs, provider) {
  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw getTimeoutError(provider, timeoutMs / 1000);
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

// ========================================
// ONLINE AI PROVIDERS (GROQ + FREE ROTATION)
// ========================================

function normalizeChatCompletionsUrl(baseUrl) {
  const normalized = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!normalized) return '';
  return normalized.endsWith('/chat/completions')
    ? normalized
    : `${normalized}/chat/completions`;
}

function getOnlineProviders() {
  const providers = [];

  if (process.env.AI_BASE_URL && process.env.AI_API_KEY && process.env.AI_MODEL) {
    try {
      const parsed = new URL(process.env.AI_BASE_URL);
      if (['https:', 'http:'].includes(parsed.protocol)) {
        providers.push({
          name: process.env.AI_PROVIDER_NAME || 'Groq',
          endpoint: normalizeChatCompletionsUrl(process.env.AI_BASE_URL),
          apiKey: process.env.AI_API_KEY.trim(),
          model: process.env.AI_MODEL.trim(),
          extraHeaders: {},
          isGroq: /groq\.com/i.test(process.env.AI_BASE_URL)
        });
      }
    } catch {
      throw new Error('Invalid AI_BASE_URL configuration.');
    }
  }

  if (process.env.GEMINI_API_KEY) {
    providers.push({
      name: 'Gemini',
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      apiKey: process.env.GEMINI_API_KEY.trim(),
      model: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
      extraHeaders: {},
      isGroq: false
    });
  }

  if (process.env.CEREBRAS_API_KEY) {
    providers.push({
      name: 'Cerebras',
      endpoint: 'https://api.cerebras.ai/v1/chat/completions',
      apiKey: process.env.CEREBRAS_API_KEY.trim(),
      model: (process.env.CEREBRAS_MODEL || 'llama-3.3-70b').trim(),
      extraHeaders: {},
      isGroq: false
    });
  }

  if (process.env.OPENROUTER_API_KEY) {
    const models = (process.env.OPENROUTER_MODELS || 'openrouter/free')
      .split(',')
      .map(m => m.trim())
      .filter(Boolean);

    for (const model of models) {
      providers.push({
        name: `OpenRouter:${model}`,
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: process.env.OPENROUTER_API_KEY.trim(),
        model,
        extraHeaders: {
          'HTTP-Referer': 'https://solomon-ai.local',
          'X-Title': 'Solomon AI'
        },
        isGroq: false
      });
    }
  }

  return providers;
}

async function sendOpenAICompatibleRequest(provider, messages, taskMode, includeToolChoice) {
  const payload = {
    model: provider.model,
    messages,
    temperature: getTemperatureForTask(taskMode),
    max_completion_tokens: CONFIG.onlineMaxTokens,
    stream: false
  };

  if (provider.isGroq) {
    payload.reasoning_effort = 'low';
  }

  if (includeToolChoice) {
    payload.tool_choice = 'none';
  }

  const response = await fetchWithTimeout(
    provider.endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
        ...provider.extraHeaders
      },
      body: JSON.stringify(payload)
    },
    CONFIG.onlineTimeout,
    provider.name
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `${provider.name} HTTP ${response.status}: ${errorText.slice(0, 400)}`
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(`${provider.name} returned an invalid JSON response.`);
  }

  const choice = data.choices?.[0];
  const content = extractText(choice?.message?.content);

  if (!content) {
    const finishReason = choice?.finish_reason || 'unknown';
    throw new Error(
      `${provider.name} returned an empty response. Finish reason: ${finishReason}.`
    );
  }

  return content;
}

async function requestOnline(messages, taskMode) {
  const providers = getOnlineProviders();

  if (!providers.length) {
    throw new Error('Online AI is not configured.');
  }

  const errors = [];

  for (const provider of providers) {
    try {
      const content = await sendOpenAICompatibleRequest(
        provider,
        messages,
        taskMode,
        true
      );
      return { content, providerName: provider.name };
    } catch (firstError) {
      const unsupportedToolChoice =
        /tool_choice|unknown parameter|unrecognized/i.test(firstError.message);

      if (unsupportedToolChoice) {
        try {
          const content = await sendOpenAICompatibleRequest(
            provider,
            messages,
            taskMode,
            false
          );
          return { content, providerName: provider.name };
        } catch (retryError) {
          errors.push(`${provider.name}: ${retryError.message}`);
        }
      } else {
        errors.push(`${provider.name}: ${firstError.message}`);
      }
    }
  }

  throw new Error(errors.join(' | '));
}

// ========================================
// OFFLINE AI - OLLAMA
// ========================================

async function requestOllama(messages, taskMode) {
  const endpoint =
    process.env.OLLAMA_URL || DEFAULT_OLLAMA_URL;

  const model =
    process.env.OLLAMA_MODEL || 'gemma4:12b';

  let parsedEndpoint;

  try {
    parsedEndpoint = new URL(endpoint);
  } catch {
    throw new Error('Invalid OLLAMA_URL configuration.');
  }

  if (!['http:', 'https:'].includes(parsedEndpoint.protocol)) {
    throw new Error('OLLAMA_URL must use HTTP or HTTPS.');
  }

  const response = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        think: false,
        options: {
          temperature: getTemperatureForTask(taskMode),
          top_p: 0.85,
          repeat_penalty: 1.1,
          num_predict: CONFIG.ollamaMaxTokens
        }
      })
    },
    CONFIG.ollamaTimeout,
    'Ollama'
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Ollama HTTP ${response.status}: ${errorText.slice(0, 300)}`
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Ollama returned an invalid JSON response.');
  }

  const content = extractText(data.message?.content);

  if (!content) {
    throw new Error('Ollama returned an empty response.');
  }

  return content;
}

// ========================================
// MAIN CHAT ENGINE
// ========================================

async function chat({
  message,
  history = [],
  systemPrompt = 'You are Solomon AI. Respond naturally in Filipino or Taglish.'
} = {}) {
  if (typeof message !== 'string' || !message.trim()) {
    throw new Error('A valid message is required.');
  }

  const cleanMessage = safeString(
    message,
    CONFIG.maxUserMessageLength
  );

  const cleanSystemPrompt = safeString(
    systemPrompt,
    CONFIG.maxSystemPromptLength
  );

  const taskMode = detectTaskMode(cleanMessage);

  const messages = [
    {
      role: 'system',
      content: cleanSystemPrompt ||
        'You are Solomon AI. Respond naturally in Filipino or Taglish.'
    },
    ...cleanHistory(history),
    {
      role: 'user',
      content: cleanMessage
    }
  ];

  // ======================================
  // 1. TRY ONLINE AI FIRST
  // ======================================

  try {
    const { content, providerName } = await requestOnline(messages, taskMode);

    return {
      success: true,
      content,
      provider: providerName,
      fallback: false,
      taskMode
    };
  } catch (onlineError) {
    console.error(
      'Solomon online AI error:',
      onlineError.message
    );

    // ====================================
    // 2. AUTOMATIC OLLAMA FALLBACK
    // ====================================

    try {
      const content = await requestOllama(messages, taskMode);

      return {
        success: true,
        content,
        provider: 'ollama',
        fallback: true,
        fallbackReason: onlineError.message,
        taskMode
      };
    } catch (localError) {
      console.error(
        'Solomon local AI error:',
        localError.message
      );

      throw new Error(
        `Online AI unavailable: ${onlineError.message}. ` +
        `Local AI unavailable: ${localError.message}`
      );
    }
  }
}

// ========================================
// EXPORT
// ========================================

module.exports = {
  chat,
  detectTaskMode
};