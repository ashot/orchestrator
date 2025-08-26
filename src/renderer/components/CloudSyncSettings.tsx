import React, { useState } from 'react';
import { useClerk, useUser } from '@clerk/clerk-react';
import { useSessionStore } from '../store/sessionStore';
import './CloudSyncSettings.css';

export function CloudSyncSettings() {
  const { isSignedIn, user } = useUser();
  const { signIn, signOut } = useClerk();
  const [couchDbUrl, setCouchDbUrl] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const store = useSessionStore();

  const handleEnableSync = async () => {
    if (!isSignedIn) {
      // Redirect to Clerk sign-in
      signIn?.redirectToSignIn();
      return;
    }

    if (!couchDbUrl) {
      alert('Please enter a CouchDB URL');
      return;
    }

    setIsSyncing(true);
    try {
      // Enable sync with user credentials
      const credentials = {
        username: user?.primaryEmailAddress?.emailAddress,
        password: user?.id // In production, use proper auth token
      };
      
      await store.enableSync(couchDbUrl, credentials);
      alert('Cloud sync enabled!');
    } catch (error) {
      console.error('Failed to enable sync:', error);
      alert('Failed to enable sync. Check your CouchDB URL.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDisableSync = () => {
    store.disableSync();
    alert('Cloud sync disabled');
  };

  return (
    <div className="cloud-sync-settings">
      <h3>Cloud Sync Settings</h3>
      
      {!isSignedIn ? (
        <div className="auth-section">
          <p>Sign in to enable cloud sync</p>
          <button onClick={() => signIn?.redirectToSignIn()}>
            Sign In with Clerk
          </button>
        </div>
      ) : (
        <div className="sync-section">
          <p>Signed in as: {user?.primaryEmailAddress?.emailAddress}</p>
          
          <div className="form-group">
            <label htmlFor="couchdb-url">CouchDB URL:</label>
            <input
              id="couchdb-url"
              type="text"
              value={couchDbUrl}
              onChange={(e) => setCouchDbUrl(e.target.value)}
              placeholder="https://your-couchdb-instance.com"
            />
          </div>

          <div className="sync-actions">
            <button onClick={handleEnableSync} disabled={isSyncing}>
              {isSyncing ? 'Enabling...' : 'Enable Sync'}
            </button>
            <button onClick={handleDisableSync}>
              Disable Sync
            </button>
            <button onClick={() => signOut()}>
              Sign Out
            </button>
          </div>
        </div>
      )}

      <div className="sync-info">
        <h4>Benefits of Cloud Sync:</h4>
        <ul>
          <li>Access sessions from multiple devices</li>
          <li>Sync with cloud/VPC instances</li>
          <li>Enable Slack integration</li>
          <li>Automatic backup of sessions</li>
        </ul>
      </div>
    </div>
  );
}