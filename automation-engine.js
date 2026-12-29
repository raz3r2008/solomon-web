
const { chromium } = require('playwright');

let browser = null;
let context = null;
let page = null;

const DEFAULT_TIMEOUT = 30000;
const MAX_TEXT_LENGTH = 20000;

// ========================================
// BROWSER INITIALIZATION
// ========================================

async function launchBrowser() {
  try {
    if (browser && browser.isConnected() && page && !page.isClosed()) {
      return {
        success: true,
        message: 'Browser is already running.'
      };
    }

    browser = await chromium.launch({
      headless: false
    });

    context = await browser.newContext({
      viewport: {
        width: 1366,
        height: 900
      }
    });

    page = await context.newPage();
    page.setDefaultTimeout(DEFAULT_TIMEOUT);

    browser.on('disconnected', () => {
      browser = null;
      context = null;
      page = null;
    });

    return {
      success: true,
      message: 'Solomon browser launched.'
    };

  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

// ========================================
// ENSURE BROWSER IS READY
// ========================================

async function ensureBrowser() {
  if (!browser || !browser.isConnected() || !page || page.isClosed()) {
    const result = await launchBrowser();

    if (!result.success) {
      throw new Error(result.error);
    }
  }
}

// ========================================
// URL VALIDATION
// ========================================

function validateUrl(url) {
  if (typeof url !== 'string' || !url.trim()) {
    throw new Error('A valid URL is required.');
  }

  let parsed;

  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Invalid URL.');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP and HTTPS websites are allowed.');
  }

  return parsed.toString();
}

// ========================================
// OPEN WEBSITE
// ========================================

async function navigate(url) {
  try {
    await ensureBrowser();

    const safeUrl = validateUrl(url);

    await page.goto(safeUrl, {
      waitUntil: 'domcontentloaded',
      timeout: DEFAULT_TIMEOUT
    });

    return {
      success: true,
      url: page.url(),
      title: await page.title()
    };

  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

// ========================================
// READ WEBSITE CONTENT
// ========================================

async function readPage() {
  try {
    await ensureBrowser();

    const title = await page.title();
    const url = page.url();

    const content = await page.locator('body').innerText({
      timeout: DEFAULT_TIMEOUT
    });

    return {
      success: true,
      title,
      url,
      content: content.slice(0, MAX_TEXT_LENGTH)
    };

  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

// ========================================
// CLICK ELEMENT
// ========================================

async function click(selector) {
  try {
    await ensureBrowser();

    if (typeof selector !== 'string' || !selector.trim()) {
      throw new Error('A valid selector is required.');
    }

    await page.locator(selector).first().click();

    return {
      success: true,
      message: 'Element clicked successfully.'
    };

  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

// ========================================
// FILL INPUT FIELD
// ========================================

async function fill(selector, value) {
  try {
    await ensureBrowser();

    if (typeof selector !== 'string' || !selector.trim()) {
      throw new Error('A valid selector is required.');
    }

    if (typeof value !== 'string') {
      throw new Error('Input value must be text.');
    }

    await page.locator(selector).first().fill(value);

    return {
      success: true,
      message: 'Input filled successfully.'
    };

  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

// ========================================
// PRESS KEY
// ========================================

async function press(key) {
  try {
    await ensureBrowser();

    if (typeof key !== 'string' || !key.trim()) {
      throw new Error('A valid keyboard key is required.');
    }

    await page.keyboard.press(key);

    return {
      success: true,
      message: `Key ${key} pressed successfully.`
    };

  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

// ========================================
// GET BROWSER STATUS
// ========================================

function getStatus() {
  return {
    running: Boolean(
      browser &&
      browser.isConnected() &&
      page &&
      !page.isClosed()
    ),
    url: page && !page.isClosed() ? page.url() : null
  };
}

// ========================================
// CLOSE BROWSER
// ========================================

async function closeBrowser() {
  try {
    if (browser && browser.isConnected()) {
      await browser.close();
    }

    browser = null;
    context = null;
    page = null;

    return {
      success: true,
      message: 'Browser closed.'
    };

  } catch (error) {
    browser = null;
    context = null;
    page = null;

    return {
      success: false,
      error: error.message
    };
  }
}

// ========================================
// EXPORTS
// ========================================

module.exports = {
  launchBrowser,
  navigate,
  readPage,
  click,
  fill,
  press,
  getStatus,
  closeBrowser
};
