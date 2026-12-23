import { createRoot } from 'react-dom/client';
import { Suspense, lazy } from 'react';
import { App } from './App.tsx';
import './index.css';

// Development only: production builds drop the editor entirely.
const Editor = import.meta.env.DEV && new URLSearchParams(location.search).get('edit') === '1' ? lazy(() => import('./edit/LayoutEditor.tsx')) : null;

createRoot(document.getElementById('root')!).render(Editor ? <Suspense><Editor /></Suspense> : <App />);
