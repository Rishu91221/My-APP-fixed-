import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { checkBrowserSupport, renderUnsupportedPage } from '@/lib/browserSupport';
import './index.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Fatal startup error: DOM container #root was not found.');
}

const support = checkBrowserSupport();
if (!support.ok) {
  renderUnsupportedPage(support.reason);
} else {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}