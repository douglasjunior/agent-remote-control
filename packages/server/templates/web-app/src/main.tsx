import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';

import { App } from '@/App';
import '@/index.css';

if (import.meta.env.DEV) {
  void import('react-grab');
}

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('The root element with id "root" is missing from index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
