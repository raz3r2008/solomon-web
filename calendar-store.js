'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class CalendarStore {
  constructor(userDataDir) {
    this.dir = path.join(userDataDir, 'solomon-data');
    this.file = path.join(this.dir, 'calendar-events.json');
    fs.mkdirSync(this.dir, { recursive: true });
    if (!fs.existsSync(this.file)) {
      this.writeAll([]);
    }
  }

  readAll() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  writeAll(items) {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(items, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  listSorted() {
    return this.readAll().sort((a, b) => {
      if (Boolean(b.pinned) !== Boolean(a.pinned)) {
        return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      }
      const aKey = `${a.date || '9999-99-99'}T${a.time || '99:99'}`;
      const bKey = `${b.date || '9999-99-99'}T${b.time || '99:99'}`;
      return aKey.localeCompare(bKey);
    });
  }

  add(payload = {}) {
    const items = this.readAll();
    const item = {
      id: crypto.randomUUID(),
      date: String(payload.date || '').trim(),
      time: String(payload.time || '09:00').trim(),
      title: String(payload.title || 'Untitled Event').trim(),
      note: String(payload.note || '').trim(),
      pinned: Boolean(payload.pinned),
      alarmEnabled: payload.alarmEnabled !== false,
      triggered: false,
      done: false,
      createdAt: new Date().toISOString()
    };
    items.push(item);
    this.writeAll(items);
    return item;
  }

  update(id, patch = {}) {
    const items = this.readAll();
    const idx = items.findIndex((x) => x.id === id);
    if (idx === -1) return null;
    const dateOrTimeChanged = Boolean(patch.date || patch.time);
    items[idx] = {
      ...items[idx],
      ...patch,
      triggered: dateOrTimeChanged ? false : (patch.triggered ?? items[idx].triggered)
    };
    this.writeAll(items);
    return items[idx];
  }

  snooze(id, minutes = 5) {
    const items = this.readAll();
    const idx = items.findIndex((x) => x.id === id);
    if (idx === -1) return null;
    const base = new Date(`${items[idx].date}T${items[idx].time}:00`);
    const next = new Date((Number.isNaN(base.getTime()) ? Date.now() : base.getTime()) + minutes * 60000);
    const yyyy = next.getFullYear();
    const mm = String(next.getMonth() + 1).padStart(2, '0');
    const dd = String(next.getDate()).padStart(2, '0');
    const hh = String(next.getHours()).padStart(2, '0');
    const min = String(next.getMinutes()).padStart(2, '0');
    items[idx].date = `${yyyy}-${mm}-${dd}`;
    items[idx].time = `${hh}:${min}`;
    items[idx].triggered = false;
    this.writeAll(items);
    return items[idx];
  }

  remove(id) {
    const items = this.readAll().filter((x) => x.id !== id);
    this.writeAll(items);
    return items;
  }

  dueEvents(now = new Date()) {
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const today = `${yyyy}-${mm}-${dd}`;
    const nowHM = `${hh}:${min}`;

    return this.readAll().filter((item) => {
      if (!item.alarmEnabled || item.done || item.triggered) return false;
      if (!item.date || !item.time) return false;
      if (item.date < today) return true;
      return item.date === today && item.time <= nowHM;
    });
  }
}

module.exports = { CalendarStore };