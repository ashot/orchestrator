import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Session, SessionEvent, FileOperation } from './types';

export class CloudSyncService {
  private supabase: SupabaseClient | null = null;
  private userId: string | null = null;
  private syncEnabled: boolean = false;

  async initialize(supabaseUrl?: string, supabaseKey?: string) {
    if (!supabaseUrl || !supabaseKey) {
      console.log('Cloud sync not configured');
      return;
    }

    this.supabase = createClient(supabaseUrl, supabaseKey);
    this.syncEnabled = true;

    // Set up real-time subscriptions
    this.setupRealtimeSubscriptions();
  }

  async authenticate(email: string, password: string) {
    if (!this.supabase) throw new Error('Supabase not initialized');

    const { data, error } = await this.supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;
    
    this.userId = data.user?.id || null;
    return data;
  }

  async signUp(email: string, password: string) {
    if (!this.supabase) throw new Error('Supabase not initialized');

    const { data, error } = await this.supabase.auth.signUp({
      email,
      password
    });

    if (error) throw error;
    
    this.userId = data.user?.id || null;
    return data;
  }

  async signOut() {
    if (!this.supabase) return;
    
    await this.supabase.auth.signOut();
    this.userId = null;
  }

  async syncSession(session: Session) {
    if (!this.supabase || !this.syncEnabled || !this.userId) return;

    const { error } = await this.supabase
      .from('sessions')
      .upsert({
        ...session,
        user_id: this.userId,
        synced_at: new Date().toISOString()
      });

    if (error) {
      console.error('Error syncing session:', error);
    }
  }

  async syncEvent(event: SessionEvent) {
    if (!this.supabase || !this.syncEnabled || !this.userId) return;

    const { error } = await this.supabase
      .from('session_events')
      .upsert({
        ...event,
        user_id: this.userId,
        synced_at: new Date().toISOString()
      });

    if (error) {
      console.error('Error syncing event:', error);
    }
  }

  async syncOperation(operation: FileOperation) {
    if (!this.supabase || !this.syncEnabled || !this.userId) return;

    const { error } = await this.supabase
      .from('file_operations')
      .upsert({
        ...operation,
        user_id: this.userId,
        synced_at: new Date().toISOString()
      });

    if (error) {
      console.error('Error syncing operation:', error);
    }
  }

  async getSessions(): Promise<Session[]> {
    if (!this.supabase || !this.userId) return [];

    const { data, error } = await this.supabase
      .from('sessions')
      .select('*')
      .eq('user_id', this.userId)
      .order('lastActivity', { ascending: false });

    if (error) {
      console.error('Error fetching sessions:', error);
      return [];
    }

    return data || [];
  }

  async getSessionEvents(sessionId: string): Promise<SessionEvent[]> {
    if (!this.supabase || !this.userId) return [];

    const { data, error } = await this.supabase
      .from('session_events')
      .select('*')
      .eq('user_id', this.userId)
      .eq('sessionId', sessionId)
      .order('timestamp', { ascending: true });

    if (error) {
      console.error('Error fetching events:', error);
      return [];
    }

    return data || [];
  }

  private setupRealtimeSubscriptions() {
    if (!this.supabase || !this.userId) return;

    // Subscribe to session changes
    this.supabase
      .channel('sessions')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'sessions',
        filter: `user_id=eq.${this.userId}`
      }, (payload) => {
        console.log('Session change:', payload);
        // Emit event or update local store
      })
      .subscribe();

    // Subscribe to event changes
    this.supabase
      .channel('session_events')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'session_events',
        filter: `user_id=eq.${this.userId}`
      }, (payload) => {
        console.log('Event change:', payload);
        // Emit event or update local store
      })
      .subscribe();
  }

  isEnabled(): boolean {
    return this.syncEnabled;
  }

  getUserId(): string | null {
    return this.userId;
  }
}

// Create Supabase schema (run in Supabase SQL editor)
export const SUPABASE_SCHEMA = `
-- Sessions table
CREATE TABLE IF NOT EXISTS sessions (
  _id TEXT PRIMARY KEY,
  sessionId TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id),
  projectPath TEXT,
  projectName TEXT,
  createdAt BIGINT,
  lastActivity BIGINT,
  isActive BOOLEAN,
  unreadCount INTEGER,
  activeOn TEXT,
  summary TEXT,
  synced_at TIMESTAMP WITH TIME ZONE,
  UNIQUE(sessionId, user_id)
);

-- Session events table
CREATE TABLE IF NOT EXISTS session_events (
  _id TEXT PRIMARY KEY,
  sessionId TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id),
  timestamp BIGINT,
  type TEXT,
  content JSONB,
  toolName TEXT,
  toolInput JSONB,
  toolOutput JSONB,
  operationId TEXT,
  synced_at TIMESTAMP WITH TIME ZONE
);

-- File operations table
CREATE TABLE IF NOT EXISTS file_operations (
  _id TEXT PRIMARY KEY,
  operationId TEXT NOT NULL,
  sessionId TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id),
  timestamp BIGINT,
  type TEXT,
  filePath TEXT,
  oldContent TEXT,
  newContent TEXT,
  diff TEXT,
  synced_at TIMESTAMP WITH TIME ZONE,
  UNIQUE(operationId, user_id)
);

-- Enable Row Level Security
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE file_operations ENABLE ROW LEVEL SECURITY;

-- Create policies
CREATE POLICY "Users can only see their own sessions"
  ON sessions FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users can only see their own events"
  ON session_events FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users can only see their own operations"
  ON file_operations FOR ALL
  USING (auth.uid() = user_id);

-- Create indexes
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_lastActivity ON sessions(lastActivity DESC);
CREATE INDEX idx_events_session ON session_events(sessionId, timestamp);
CREATE INDEX idx_operations_session ON file_operations(sessionId, timestamp);
`;