import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { triggerSafeReloadOnce } from './utils/lazyWithRetry';

// Vite 換版預載錯誤保護：當雲端已部署新版本、舊分頁 chunk 404 時自動安全重整
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  triggerSafeReloadOnce();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
