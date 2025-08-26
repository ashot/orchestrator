import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './src/renderer/App';
import './src/renderer/global.css';

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<App />);
}