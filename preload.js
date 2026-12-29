'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('solomon', {

  calendar: {
    list: () => ipcRenderer.invoke('solomon:calendar:list'),
    add: (payload) => ipcRenderer.invoke('solomon:calendar:add', payload),
    update: (id, patch) => ipcRenderer.invoke('solomon:calendar:update', id, patch),
    snooze: (id, minutes = 5) => ipcRenderer.invoke('solomon:calendar:snooze', id, minutes),
    remove: (id) => ipcRenderer.invoke('solomon:calendar:remove', id),
    onAlarm: (cb) => {
      const listener = (_event, item) => cb(item);
      ipcRenderer.on('solomon:calendar:alarm', listener);
      return () => ipcRenderer.removeListener('solomon:calendar:alarm', listener);
    }
  }, // <-- mahalaga itong comma

  // ========================================
  // AI CHAT
  // ========================================
  sendMessage: (message) =>
    ipcRenderer.invoke('solomon:chat', message),

  // ========================================
  // OFFICE TOOLS
  // ========================================
  office: (action, payload = {}) =>
    ipcRenderer.invoke('solomon:office', action, payload),

  downloadAttachment: (attachmentId) =>
    ipcRenderer.invoke('solomon:downloadAttachment', attachmentId),

  // ========================================
  // WEB SEARCH
  // ========================================
  searchWeb: (query) =>
    ipcRenderer.invoke('solomon:searchWeb', query),

  // ========================================
  // IMAGE & VIDEO SEARCH
  // ========================================
  searchImages: (query) =>
    ipcRenderer.invoke('solomon:searchImages', query),

  searchPhotos: (query) =>
    ipcRenderer.invoke('solomon:searchPhotos', query),

  searchVideos: (query) =>
    ipcRenderer.invoke('solomon:searchVideos', query),

  trackPhotoUse: (downloadLocation) =>
    ipcRenderer.invoke('solomon:trackPhotoUse', downloadLocation),

  downloadImage: (imageUrl) =>
    ipcRenderer.invoke('solomon:downloadImage', imageUrl),

  // ========================================
  // BROWSER AUTOMATION
  // ========================================
  automation: (action, payload = {}) =>
    ipcRenderer.invoke('solomon:automation', action, payload),

  // ========================================
  // MEMORY, REMINDERS, TASKS & SETTINGS
  // ========================================
  store: {
    memories: {
      list: () => ipcRenderer.invoke('solomon:memories:list'),
      add: (text, category) => ipcRenderer.invoke('solomon:memories:add', text, category),
      remove: (id) => ipcRenderer.invoke('solomon:memories:remove', id)
    },
    reminders: {
      list: () => ipcRenderer.invoke('solomon:reminders:list'),
      add: (payload) => ipcRenderer.invoke('solomon:reminders:add', payload),
      toggle: (id, done) => ipcRenderer.invoke('solomon:reminders:toggle', id, done),
      snooze: (id, minutes = 10) => ipcRenderer.invoke('solomon:reminders:snooze', id, minutes),
      exportIcs: (id) => ipcRenderer.invoke('solomon:reminders:exportIcs', id),
      remove: (id) => ipcRenderer.invoke('solomon:reminders:remove', id)
    },
    tasks: {
      list: () => ipcRenderer.invoke('solomon:tasks:list'),
      add: (payload) => ipcRenderer.invoke('solomon:tasks:add', payload),
      toggle: (id, enabled) => ipcRenderer.invoke('solomon:tasks:toggle', id, enabled),
      runNow: (id) => ipcRenderer.invoke('solomon:tasks:runNow', id),
      remove: (id) => ipcRenderer.invoke('solomon:tasks:remove', id)
    },
    settings: {
      get: () => ipcRenderer.invoke('solomon:settings:get'),
      save: (patch) => ipcRenderer.invoke('solomon:settings:save', patch),
      testPush: (draftSettings = null) => ipcRenderer.invoke('solomon:settings:testPush', draftSettings)
    }
  },

  // ========================================
  // MY APPS
  // ========================================
  apps: {
    list: () =>
      ipcRenderer.invoke('solomon:apps:list'),

    add: () =>
      ipcRenderer.invoke('solomon:apps:add'),

    scan: () =>
      ipcRenderer.invoke('solomon:apps:scan'),

    getIcon: (appPath) =>
      ipcRenderer.invoke('solomon:apps:getIcon', appPath),

    addSelected: (selectedApps) =>
      ipcRenderer.invoke('solomon:apps:addSelected', selectedApps),

    remove: (appId) =>
      ipcRenderer.invoke('solomon:apps:remove', appId),

    open: (appId) =>
      ipcRenderer.invoke('solomon:apps:open', appId)
  }
});