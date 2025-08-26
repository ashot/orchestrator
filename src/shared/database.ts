import PouchDB from 'pouchdb';
import PouchDBFind from 'pouchdb-find';
import { Session, SessionEvent, FileOperation } from './types';

PouchDB.plugin(PouchDBFind);

export class Database {
  private sessionsDB: PouchDB.Database<Session>;
  private eventsDB: PouchDB.Database<SessionEvent>;
  private operationsDB: PouchDB.Database<FileOperation>;
  private remoteDB?: PouchDB.Database;
  private syncHandler?: PouchDB.Replication.Sync<{}>;

  constructor(prefix: string = 'claude-orchestrator') {
    this.sessionsDB = new PouchDB<Session>(`${prefix}-sessions`);
    this.eventsDB = new PouchDB<SessionEvent>(`${prefix}-events`);
    this.operationsDB = new PouchDB<FileOperation>(`${prefix}-operations`);
    
    this.createIndexes();
  }

  private async createIndexes() {
    await this.eventsDB.createIndex({
      index: { fields: ['sessionId', 'timestamp'] }
    });
    
    await this.operationsDB.createIndex({
      index: { fields: ['sessionId', 'timestamp'] }
    });
    
    await this.sessionsDB.createIndex({
      index: { fields: ['lastActivity'] }
    });
  }

  async enableSync(remoteUrl: string, credentials?: { username: string; password: string }) {
    const options = credentials ? {
      auth: credentials
    } : {};
    
    this.remoteDB = new PouchDB(remoteUrl, options);
    
    this.syncHandler = PouchDB.sync(
      [this.sessionsDB, this.eventsDB, this.operationsDB],
      this.remoteDB,
      {
        live: true,
        retry: true
      }
    );
    
    return this.syncHandler;
  }

  disableSync() {
    if (this.syncHandler) {
      this.syncHandler.cancel();
      this.syncHandler = undefined;
    }
    this.remoteDB = undefined;
  }

  async addSession(session: Omit<Session, '_id'>) {
    const doc = {
      ...session,
      _id: session.sessionId
    };
    return await this.sessionsDB.put(doc);
  }

  async updateSession(sessionId: string, updates: Partial<Session>) {
    const session = await this.sessionsDB.get(sessionId);
    const updated = { ...session, ...updates };
    return await this.sessionsDB.put(updated);
  }

  async getSession(sessionId: string) {
    return await this.sessionsDB.get(sessionId);
  }

  async getAllSessions() {
    const result = await this.sessionsDB.find({
      selector: { lastActivity: { $gt: 0 } },
      sort: [{ lastActivity: 'desc' }]
    });
    return result.docs;
  }

  async addEvent(event: Omit<SessionEvent, '_id'>) {
    const doc = {
      ...event,
      _id: `${event.sessionId}_${event.timestamp}_${Math.random()}`
    };
    return await this.eventsDB.put(doc);
  }

  async getSessionEvents(sessionId: string, limit?: number) {
    const result = await this.eventsDB.find({
      selector: { sessionId },
      sort: [{ timestamp: 'asc' }],
      limit
    });
    return result.docs;
  }

  async addOperation(operation: Omit<FileOperation, '_id'>) {
    const doc = {
      ...operation,
      _id: operation.operationId
    };
    return await this.operationsDB.put(doc);
  }

  async getSessionOperations(sessionId: string) {
    const result = await this.operationsDB.find({
      selector: { sessionId },
      sort: [{ timestamp: 'asc' }]
    });
    return result.docs;
  }

  watchChanges(callback: (change: any) => void) {
    const changes = this.sessionsDB.changes({
      since: 'now',
      live: true,
      include_docs: true
    });
    
    changes.on('change', callback);
    
    return () => changes.cancel();
  }

  watchEvents(sessionId: string, callback: (event: SessionEvent) => void) {
    const changes = this.eventsDB.changes({
      since: 'now',
      live: true,
      include_docs: true,
      filter: (doc) => doc.sessionId === sessionId
    });
    
    changes.on('change', (change) => {
      if (change.doc) {
        callback(change.doc as SessionEvent);
      }
    });
    
    return () => changes.cancel();
  }
}