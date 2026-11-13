import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { initSentry, Sentry } from './lib/sentry.js';
import './styles/index.css';

initSentry();

function Crashed() {
  return (
    <div style={{ padding: '4rem 1rem', textAlign: 'center', fontFamily: 'Inter, sans-serif' }}>
      <h1 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Something went wrong</h1>
      <p style={{ color: '#6c6c6c', marginTop: '0.5rem' }}>
        The problem has been reported. Reloading the page usually fixes it.
      </p>
      <button
        onClick={() => window.location.reload()}
        style={{ marginTop: '1rem', padding: '0.5rem 1rem', borderRadius: 8, background: '#4caf50', color: '#0c0c0d' }}
      >
        Reload
      </button>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Sentry.ErrorBoundary fallback={<Crashed />}>
      <App />
    </Sentry.ErrorBoundary>
  </React.StrictMode>
);
