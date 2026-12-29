'use strict';

// ============================================
// SOLOMON AI - INTELLIGENT TOOL ORCHESTRATOR
// ============================================

const TOOL_REGISTRY = {
  browserAutomation: {
    name: 'Browser Automation',
    available: true
  },
  chat: {
    name: 'General AI Chat',
    available: true
  },
  webSearch: {
    name: 'Web Search',
    available: true
  },
  imageSearch: {
    name: 'Image Search',
    available: true
  },
  photoSearch: {
    name: 'Photo Search',
    available: true
  },
  videoSearch: {
    name: 'Video Search',
    available: true
  },
  document: {
    name: 'Document Processing',
    available: true
  },
  office: {
    name: 'Office Productivity',
    available: true
  },
  coding: {
    name: 'Programming Assistant',
    available: true
  },
  knowledge: {
    name: 'Knowledge Memory',
    available: false
  },
  video: {
    name: 'Video Processing',
    available: false
  },
  music: {
    name: 'Music Generation',
    available: false
  },
  imageGeneration: {
    name: 'Image Generation',
    available: false
  },
  cad: {
    name: 'CAD and 3D Design',
    available: false
  }
};

// ============================================
// TEXT HELPERS
// ============================================

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function matches(text, patterns) {
  return patterns.some(pattern => pattern.test(text));
}

// ============================================
// TASK DETECTION
// ============================================

function analyzeRequest(message) {
  const text = normalizeText(message);

  if (!text) {
    return {
      success: false,
      task: 'general',
      tools: ['chat'],
      availableTools: ['chat'],
      unavailableTools: [],
      requiresResearch: false,
      requiresBrowser: false,
      requiresVideoSearch: false,
      message: 'Walang request na ma-analyze.'
    };
  }

  const detected = [];

  const intentPatterns = {
    browserAutomation: [
      /\b(open|launch|visit|navigate to|go to|access)\b.*\b(website|web page|browser|site|url|google|youtube|facebook)\b/,
      /\b(open|visit|go to|access)\s+https?:\/\//,
      /\b(browse|navigate|interact with|control)\b.*\b(website|web page|browser|site)\b/,
      /\b(read|extract|scrape)\b.*\b(this website|web page|website content|page content)\b/,
      /\b(click|press|select)\b.*\b(button|link|menu|element|tab)\b/,
      /\b(fill|type|enter|submit)\b.*\b(form|input|search box|text field|field)\b/,
      /\b(close|launch|start|stop)\b.*\b(browser|chromium)\b/,
      /\b(screenshot|capture)\b.*\b(website|web page|browser|screen)\b/,
      /\b(buksan|pumunta|magpunta|bisitahin)\b.*\b(website|web page|browser|site|google|youtube)\b/,
      /\b(basahin|kunin|i-extract)\b.*\b(website|web page|nilalaman ng page|laman ng website)\b/,
      /\b(i-click|pindutin|piliin)\b.*\b(button|link|menu)\b/,
      /\b(punan|lagyan|i-type|ilagay)\b.*\b(form|search box|input|field)\b/,
      /\b(buksan mo|puntahan mo)\b.*https?:\/\//,
      /\b(i-screenshot|kunan ng screenshot)\b/
    ],

    videoSearch: [
      /\b(search videos|find videos|video search|youtube|yt|watch|trailer|tutorial|gameplay|music video)\b/,
      /\b(maghanap ng video|hanapan ng video|panoorin|mapapanood)\b/
    ],

    imageSearch: [
      /\b(search images|find images|image search|internet images|wallpaper|larawan|litrato)\b/,
      /\b(maghanap ng images|maghanap ng larawan|pictures online)\b/
    ],

    photoSearch: [
      /\b(search photos|find photos|stock photos|unsplash)\b/,
      /\b(maghanap ng photos|litrato|stock images)\b/
    ],

    webSearch: [
      /\b(search|google|browse|look up|find online|research|investigate)\b/,
      /\b(latest|current|today|tonight|recent news|breaking news)\b/,
      /\b(verify|fact check|fact-check|sources|references|citations)\b/,
      /\b(magsaliksik|maghanap online|balita ngayon|pinakabago|i-check online)\b/
    ],

    document: [
      /\b(read|summarize|analyze|extract|convert)\b.*\b(pdf|docx|document|file)\b/,
      /\b(pdf|docx|word file|document)\b.*\b(read|summarize|analyze|edit|convert)\b/,
      /\b(basahin|ibuod|i-summarize|i-analyze)\b.*\b(pdf|document|file)\b/
    ],

    office: [
      /\b(excel|spreadsheet|powerpoint|pptx|word document)\b/,
      /\b(invoice|quotation|purchase order|payroll|attendance|inventory report)\b/,
      /\b(memo|business letter|meeting minutes|proposal|business report)\b/,
      /\b(gumawa ng report|gumawa ng presentation|gumawa ng spreadsheet)\b/
    ],

    coding: [
      /\b(code|coding|program|programming|debug|bug|script|source code)\b/,
      /\b(html|css|javascript|python|node\.js|electron|react|api)\b/,
      /\b(gumawa ng website|gumawa ng app|ayusin ang code|i-debug)\b/
    ],

    knowledge: [
      /\b(remember|memorize|save this knowledge|learn this|knowledge base)\b/,
      /\b(tandaan mo|i-save sa memory|matuto ka mula|idagdag sa knowledge)\b/
    ],

    video: [
      /\b(edit video|video editing|trim video|merge videos|create video)\b/,
      /\b(subtitles|video subtitles|video enhancement)\b/,
      /\b(i-edit ang video|gumawa ng video|pagsamahin ang videos)\b/
    ],

    music: [
      /\b(generate music|create music|make a song|compose music)\b/,
      /\b(instrumental|song lyrics|vocals|music generation)\b/,
      /\b(gumawa ng kanta|gumawa ng music|sumulat ng lyrics)\b/
    ],

    imageGeneration: [
      /\b(generate image|create image|draw|illustrate|image generation)\b/,
      /\b(edit image|restore photo|remove background|make a collage)\b/,
      /\b(gumawa ng larawan|iguhit|i-edit ang larawan|ayusin ang litrato)\b/
    ],

    cad: [
      /\b(cad|3d model|3d design|3d rendering|floor plan|blueprint)\b/,
      /\b(dxf|stl|technical drawing|mechanical design)\b/,
      /\b(gumawa ng floor plan|gumawa ng 3d model|technical drawing)\b/
    ]
  };

  for (const [tool, patterns] of Object.entries(intentPatterns)) {
    if (matches(text, patterns)) {
      detected.push(tool);
    }
  }

  if (detected.length === 0) {
    detected.push('chat');
  }

  // Avoid treating media searches as general web research unless explicitly asked.
  if (
    detected.includes('imageSearch') ||
    detected.includes('photoSearch') ||
    detected.includes('videoSearch')
  ) {
    if (!matches(text, intentPatterns.webSearch)) {
      const index = detected.indexOf('webSearch');
      if (index !== -1) {
        detected.splice(index, 1);
      }
    }
  }

  const availableTools = detected.filter(tool => TOOL_REGISTRY[tool]?.available);
  const unavailableTools = detected.filter(tool => !TOOL_REGISTRY[tool]?.available);

  return {
    success: true,
    task: detected[0] || 'chat',
    tools: detected,
    availableTools,
    unavailableTools,
    requiresResearch: detected.includes('webSearch'),
    requiresBrowser: detected.includes('browserAutomation'),
    requiresVideoSearch: detected.includes('videoSearch'),
    capabilities: detected.map(tool => ({
      id: tool,
      name: TOOL_REGISTRY[tool].name,
      available: TOOL_REGISTRY[tool].available
    }))
  };
}

// ============================================
// CAPABILITY INFORMATION
// ============================================

function getCapabilities() {
  return Object.entries(TOOL_REGISTRY).map(([id, tool]) => ({
    id,
    name: tool.name,
    available: tool.available
  }));
}

// ============================================
// EXPORTS
// ============================================

module.exports = {
  analyzeRequest,
  getCapabilities,
  TOOL_REGISTRY
};