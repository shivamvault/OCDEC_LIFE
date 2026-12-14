import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx'

const savedTheme = localStorage.getItem('ocdec_theme');
const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
const shouldBeDark = savedTheme ? savedTheme === 'dark' : prefersDark;
document.documentElement.classList.toggle('dark', shouldBeDark);

const savedFontScale = localStorage.getItem('ocdec_font_scale');
const FONT_SCALES: Record<string, string> = { sm: '14px', md: '16px', lg: '17.5px', xl: '19px' };
if (savedFontScale && FONT_SCALES[savedFontScale]) {
  document.documentElement.style.fontSize = FONT_SCALES[savedFontScale];
}

window.addEventListener('error', (event) => {
  console.error('[OCDEC Global Error]', event.error || event.message);
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('[OCDEC Unhandled Rejection]', event.reason);
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
