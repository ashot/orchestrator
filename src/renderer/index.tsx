import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './global.css';

console.log('Renderer process starting...');

window.addEventListener('DOMContentLoaded', () => {
  console.log('DOM loaded, mounting React app...');
  const container = document.getElementById('root');
  if (container) {
    console.log('Root element found, creating React root...');
    const root = createRoot(container);
    root.render(<App />);
    console.log('React app rendered');
  } else {
    console.error('Root element not found!');
  }
});

window.addEventListener('error', (e) => {
  console.error('Global error:', e.error);
});