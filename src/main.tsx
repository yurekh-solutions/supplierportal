import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import './i18n/config';
import { installApiReadinessGate, ensureApiReady, API_BASE_URL } from '@/lib/apiUtils';

// Hold backend calls until the Render free tier instance is awake (sleeps after 15 min)
installApiReadinessGate();
// Start the wake-up while the page paints so the first data load is not delayed
void ensureApiReady(API_BASE_URL);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
