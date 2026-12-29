'use strict';

const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');

const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system',
  defaultLanguage: 'taglish',
  ollamaModel: 'gemma4:12b',
  enableMemoryInChat: true,
  enableDesktopNotifications: true,
  enableMobilePush: false,
  mobilePushProvider: 'ntfy', // 'none' | 'ntfy' | 'telegram'
  mobilePushTopicUrl: '',
  telegramBotToken: '',
  telegramChatId: ''
});

function escapeIcsText(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsUtc(dateInput) {
  const d = new Date(dateInput);
  const pad = n => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T` +
    `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

class SolomonStore {
  constructor(userDataDir) {
    this.dir = path.join(userDataDir, 'solomon-data');
    this.paths = {
      memories: path.join(this.dir, 'memories.json'),
      reminders: path.join(this.dir, 'reminders.json'),
      tasks: path.join(this.dir, 'tasks.json'),
      settings: path.join(this.dir, 'settings.json')
    };
  }

  async ensureDir() {
    await fs.mkdir(this.dir, { recursive: true });
  }

  async readJson(filePath, fallback) {
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (err) {
      if (err.code === 'ENOENT') return fallback;
      throw err;
    }
  }

  async writeJson(filePath, data) {
    await this.ensureDir();
    const tmp = `${filePath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, filePath);
  }

  // ---------------- MEMORIES ----------------
  async listMemories() {
    const list = await this.readJson(this.paths.memories, []);
    return Array.isArray(list) ? list : [];
  }

  async addMemory(text, category = 'general') {
    const clean = String(text || '').trim().slice(0, 600);
    if (!clean) throw new Error('Memory text is empty.');
    const list = await this.listMemories();
    const item = {
      id: randomUUID(),
      text: clean,
      category: String(category || 'general').slice(0, 40),
      createdAt: new Date().toISOString()
    };
    list.unshift(item);
    await this.writeJson(this.paths.memories, list.slice(0, 300));
    return item;
  }

  async removeMemory(id) {
    const list = await this.listMemories();
    const next = list.filter(m => m.id !== id);
    await this.writeJson(this.paths.memories, next);
    return next;
  }

  // ---------------- REMINDERS ----------------
  async listReminders() {
    const list = await this.readJson(this.paths.reminders, []);
    return Array.isArray(list) ? list : [];
  }

  async addReminder({ title, dueAt }) {
    const cleanTitle = String(title || '').trim().slice(0, 300);
    if (!cleanTitle) throw new Error('Reminder title is required.');
    const ts = new Date(dueAt).getTime();
    if (Number.isNaN(ts)) throw new Error('Invalid reminder date/time.');

    const list = await this.listReminders();
    const item = {
      id: randomUUID(),
      title: cleanTitle,
      dueAt: new Date(ts).toISOString(),
      done: false,
      notified: false,
      createdAt: new Date().toISOString()
    };
    list.push(item);
    list.sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
    await this.writeJson(this.paths.reminders, list);
    return item;
  }

  async toggleReminderDone(id, done) {
    const list = await this.listReminders();
    const next = list.map(r => (r.id === id ? { ...r, done: Boolean(done) } : r));
    await this.writeJson(this.paths.reminders, next);
    return next;
  }

  async markReminderNotified(id, notified = true) {
    const list = await this.listReminders();
    const next = list.map(r => (r.id === id ? { ...r, notified: Boolean(notified) } : r));
    await this.writeJson(this.paths.reminders, next);
    return next;
  }

  async snoozeReminder(id, minutes = 10) {
    const mins = Math.max(1, Math.min(10080, Number(minutes) || 10));
    const nextDue = new Date(Date.now() + mins * 60 * 1000).toISOString();
    const list = await this.listReminders();
    const next = list
      .map(r => (r.id === id ? { ...r, dueAt: nextDue, done: false, notified: false } : r))
      .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
    await this.writeJson(this.paths.reminders, next);
    return next;
  }

  async removeReminder(id) {
    const list = await this.listReminders();
    const next = list.filter(r => r.id !== id);
    await this.writeJson(this.paths.reminders, next);
    return next;
  }

  buildReminderIcs(reminder) {
    const start = new Date(reminder.dueAt || Date.now());
    const end = new Date(start.getTime() + 15 * 60 * 1000);
    const uid = `${reminder.id || randomUUID()}@solomon-ai.local`;
    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Solomon AI//Reminders//EN',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${formatIcsUtc(new Date())}`,
      `DTSTART:${formatIcsUtc(start)}`,
      `DTEND:${formatIcsUtc(end)}`,
      `SUMMARY:${escapeIcsText(reminder.title || 'Solomon Reminder')}`,
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');
  }

  // ---------------- SCHEDULED TASKS ----------------
  async listTasks() {
    const list = await this.readJson(this.paths.tasks, []);
    return Array.isArray(list) ? list : [];
  }

  async addTask({ name, type = 'notification', target = '', intervalMinutes = 60 }) {
    const cleanName = String(name || '').trim().slice(0, 200);
    if (!cleanName) throw new Error('Task name is required.');
    const mins = Math.max(1, Math.min(10080, Number(intervalMinutes) || 60));

    const list = await this.listTasks();
    const item = {
      id: randomUUID(),
      name: cleanName,
      type: ['notification', 'url', 'app'].includes(type) ? type : 'notification',
      target: String(target || '').trim().slice(0, 500),
      intervalMinutes: mins,
      enabled: true,
      lastRunAt: null,
      createdAt: new Date().toISOString()
    };
    list.unshift(item);
    await this.writeJson(this.paths.tasks, list);
    return item;
  }

  async toggleTask(id, enabled) {
    const list = await this.listTasks();
    const next = list.map(t => (t.id === id ? { ...t, enabled: Boolean(enabled) } : t));
    await this.writeJson(this.paths.tasks, next);
    return next;
  }

  async markTaskRun(id) {
    const list = await this.listTasks();
    const now = new Date().toISOString();
    const next = list.map(t => (t.id === id ? { ...t, lastRunAt: now } : t));
    await this.writeJson(this.paths.tasks, next);
    return next;
  }

  async removeTask(id) {
    const list = await this.listTasks();
    const next = list.filter(t => t.id !== id);
    await this.writeJson(this.paths.tasks, next);
    return next;
  }

  // ---------------- SETTINGS ----------------
  async getSettings() {
    const saved = await this.readJson(this.paths.settings, {});
    return { ...DEFAULT_SETTINGS, ...(saved && typeof saved === 'object' ? saved : {}) };
  }

  async saveSettings(patch = {}) {
    const current = await this.getSettings();
    const next = {
      ...current,
      theme: ['system', 'light', 'dark'].includes(patch.theme) ? patch.theme : current.theme,
      defaultLanguage: ['taglish', 'english', 'filipino'].includes(patch.defaultLanguage)
        ? patch.defaultLanguage
        : current.defaultLanguage,
      ollamaModel: String(patch.ollamaModel ?? current.ollamaModel).trim().slice(0, 120) || 'gemma4:12b',
      enableMemoryInChat:
        typeof patch.enableMemoryInChat === 'boolean'
          ? patch.enableMemoryInChat
          : current.enableMemoryInChat,
      enableDesktopNotifications:
        typeof patch.enableDesktopNotifications === 'boolean'
          ? patch.enableDesktopNotifications
          : current.enableDesktopNotifications,
      enableMobilePush:
        typeof patch.enableMobilePush === 'boolean'
          ? patch.enableMobilePush
          : current.enableMobilePush,
      mobilePushProvider: ['none', 'ntfy', 'telegram'].includes(patch.mobilePushProvider)
        ? patch.mobilePushProvider
        : current.mobilePushProvider,
      mobilePushTopicUrl: String(patch.mobilePushTopicUrl ?? current.mobilePushTopicUrl)
        .trim()
        .slice(0, 300),
      telegramBotToken: String(patch.telegramBotToken ?? current.telegramBotToken)
        .trim()
        .slice(0, 200),
      telegramChatId: String(patch.telegramChatId ?? current.telegramChatId)
        .trim()
        .slice(0, 100)
    };
    await this.writeJson(this.paths.settings, next);
    return next;
  }
}

async function sendMobilePush(title, body = '', settings = {}) {
  if (!settings?.enableMobilePush) {
    return { sent: false, reason: 'disabled' };
  }

  const provider = settings.mobilePushProvider || 'ntfy';
  if (provider === 'none') {
    return { sent: false, reason: 'provider_none' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    if (provider === 'ntfy') {
      const topicUrl = String(settings.mobilePushTopicUrl || '').trim();
      if (!topicUrl) return { sent: false, reason: 'missing_ntfy_url' };

      const parsed = new URL(topicUrl);
      if (!['https:', 'http:'].includes(parsed.protocol)) {
        return { sent: false, reason: 'invalid_ntfy_url' };
      }

      const res = await fetch(parsed.toString(), {
        method: 'POST',
        headers: {
          Title: String(title || 'Solomon Reminder').slice(0, 120),
          Priority: 'default',
          Tags: 'alarm_clock'
        },
        body: String(body || ''),
        signal: controller.signal
      });

      if (!res.ok) throw new Error(`ntfy HTTP ${res.status}`);
      return { sent: true, provider: 'ntfy' };
    }

    if (provider === 'telegram') {
      const token = String(settings.telegramBotToken || '').trim();
      const chatId = String(settings.telegramChatId || '').trim();
      if (!token || !chatId) return { sent: false, reason: 'missing_telegram_config' };

      const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `🔔 ${title}\n${body || ''}`.trim()
        }),
        signal: controller.signal
      });

      if (!res.ok) throw new Error(`Telegram HTTP ${res.status}`);
      return { sent: true, provider: 'telegram' };
    }

    return { sent: false, reason: 'unsupported_provider' };
  } catch (err) {
    return { sent: false, reason: 'error', error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  SolomonStore,
  DEFAULT_SETTINGS,
  sendMobilePush
};