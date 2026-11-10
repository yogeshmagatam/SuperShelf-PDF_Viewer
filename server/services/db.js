import fs from 'fs';
import path from 'path';

import { DB_PATH } from './paths.js';

// Initial default database structure
const initialData = {
  documents: [],
  leads: [],
  users: [
    {
      id: 'usr_admin_default',
      name: 'SuperShelf Admin',
      email: 'admin@supershelf.io',
      passwordHash: 'supershelf2026',
      role: 'admin',
      createdAt: new Date().toISOString()
    }
  ],
  analyticsEvents: [],
  apiKeys: [
    {
      id: 'key_live_default_demo_supershelf',
      name: 'Default Production Key',
      key: 'ss_live_' + Buffer.from('default_super_shelf_key_2026').toString('hex').slice(0, 32),
      secret: 'ss_sec_' + Buffer.from('super_shelf_master_secret_2026').toString('hex'),
      createdAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString()
    }
  ],
  settings: {
    secretKey: 'supershelf_hmac_master_secret_key_prod_v1',
    allowedOrigins: ['*'],
    cdnDomain: 'cdn.supershelf.io'
  }
};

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
      fs.writeFileSync(DB_PATH, JSON.stringify(initialData, null, 2), 'utf-8');
    }
  }

  read() {
    try {
      this.ensureDbExists();
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      return JSON.parse(raw);
    } catch (err) {
      console.error('Failed to read db, returning fallback', err);
      return initialData;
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
      id: 'lead_' + Math.random().toString(36).substring(2, 10),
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
      id: 'evt_' + Math.random().toString(36).substring(2, 11),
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

  getSettings() {
    return this.read().settings;
  }
}

export const db = new Database();

