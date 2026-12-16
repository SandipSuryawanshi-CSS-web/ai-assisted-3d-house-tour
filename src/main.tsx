import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';

if (import.meta.env.DEV) {
  // test hook for tests/e2e/journey.mjs (dev server only, never in production builds)
  void Promise.all([import('./stores/editorStore'), import('./viewer/sceneIndex')]).then(([e, s]) => {
    (window as unknown as Record<string, unknown>).__apt = { editor: e.useEditor, index: s.mainIndex };
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
