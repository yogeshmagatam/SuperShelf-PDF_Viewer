import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import { DB_PATH } from './paths.js';

// Initial database structure. Holds no users, keys or secrets: the admin is
// bootstrapped from ADMIN_EMAIL/ADMIN_PASSWORD and API keys are created in the dashboard.
const initialData = () => ({
  documents: [],
  leads: [],
  users: [],
  sessions: [],
  analyticsEvents: [],
  apiKeys: [],
  settings: {}
});

class Database {
  constructor() {
    this.ensureDbExists();
  }

  ensureDbExists() {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
      fs.writeFileSync(DB_PATH, JSON.stringify(initialData(), null, 2), 'utf-8');
    }
  }

  read() {
    try {
      this.ensureDbExists();
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      return JSON.parse(raw);
    } catch (err) {
      // Never silently continue on an empty fallback: a later write would wipe the real data.
      console.error('Failed to read db', err);
      throw new Error('Database is unreadable');
    }
  }

  write(data) {
    // Write to a temp file then rename, so a crash mid-write can never leave a truncated db.json
    const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
      fs.renameSync(tmpPath, DB_PATH);
    } catch (err) {
      try { fs.rmSync(tmpPath, { force: true }); } catch { /* ignore */ }
      console.error('Failed to write db', err);
    }
  }

  // Helper methods
  getDocuments() {
    return this.read().documents;
  }

  getDocument(id) {
    return this.read().documents.find(d => d.id === id);
  }

  saveDocument(doc) {
    const data = this.read();
    const index = data.documents.findIndex(d => d.id === doc.id);
    if (index >= 0) {
      data.documents[index] = { ...data.documents[index], ...doc, updatedAt: new Date().toISOString() };
    } else {
      data.documents.unshift({
        ...doc,
        createdAt: doc.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    }
    this.write(data);
    return doc;
  }

  deleteDocument(id) {
    const data = this.read();
    data.documents = data.documents.filter(d => d.id !== id);
    this.write(data);
    return true;
  }

  getLeads(documentId = null) {
    const data = this.read();
    if (!documentId) return data.leads;
    return data.leads.filter(l => l.documentId === documentId);
  }

  saveLead(lead) {
    const data = this.read();
    const newLead = {
      id: 'lead_' + crypto.randomBytes(8).toString('hex'),
      ...lead,
      createdAt: new Date().toISOString()
    };
    data.leads.unshift(newLead);
    this.write(data);
    return newLead;
  }

  logAnalyticsEvent(event) {
    const data = this.read();
    const newEvent = {
      id: 'evt_' + crypto.randomBytes(8).toString('hex'),
      ...event,
      timestamp: new Date().toISOString()
    };
    data.analyticsEvents.push(newEvent);

    // Keep events capped at 50,000 for storage sanity
    if (data.analyticsEvents.length > 50000) {
      data.analyticsEvents = data.analyticsEvents.slice(-40000);
    }
    this.write(data);
    return newEvent;
  }

  getAnalyticsEvents(documentId = null) {
    const data = this.read();
    if (!documentId) return data.analyticsEvents;
    return data.analyticsEvents.filter(e => e.documentId === documentId);
  }

  getApiKeys() {
    return this.read().apiKeys;
  }

  saveApiKey(keyObj) {
    const data = this.read();
    data.apiKeys.push(keyObj);
    this.write(data);
    return keyObj;
  }

  deleteApiKey(id) {
    const data = this.read();
    data.apiKeys = data.apiKeys.filter(k => k.id !== id);
    this.write(data);
    return true;
  }

  getUsers() {
    const data = this.read();
    return data.users || [];
  }

  getUserByEmail(email) {
    if (!email) return null;
    const users = this.getUsers();
    return users.find(u => u.email.toLowerCase() === email.toLowerCase());
  }

  saveUser(user) {
    const data = this.read();
    if (!data.users) data.users = [];
    const index = data.users.findIndex(u => u.id === user.id || u.email.toLowerCase() === user.email.toLowerCase());
    if (index >= 0) {
      data.users[index] = { ...data.users[index], ...user };
    } else {
      data.users.push(user);
    }
    this.write(data);
    return user;
  }

  getUserById(id) {
    if (!id) return null;
    return this.getUsers().find(u => u.id === id) || null;
  }

  getSettings() {
    return this.read().settings || {};
  }

  /** Applies a mutation to the whole dataset in one read-modify-write. */
  update(mutator) {
    const data = this.read();
    const result = mutator(data);
    this.write(data);
    return result;
  }

  // Sessions are stored by the SHA-256 hash of their token, never the token itself.
  getSession(id) {
    return (this.read().sessions || []).find(s => s.id === id) || null;
  }

  saveSession(session) {
    return this.update(data => {
      const now = Date.now();
      data.sessions = (data.sessions || []).filter(s => Date.parse(s.expiresAt) > now);
      data.sessions.push(session);
      return session;
    });
  }

  deleteSession(id) {
    return this.update(data => {
      data.sessions = (data.sessions || []).filter(s => s.id !== id);
      return true;
    });
  }

  deleteSessionsForUser(userId) {
    return this.update(data => {
      data.sessions = (data.sessions || []).filter(s => s.userId !== userId);
      return true;
    });
  }
}

export const db = new Database();

