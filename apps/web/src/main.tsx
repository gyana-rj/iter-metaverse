import { createRoot } from 'react-dom/client';
import { Suspense, lazy } from 'react';
import { App } from './App.tsx';
import './index.css';

// Development only: production builds drop the editor entirely.
const Editor = import.meta.env.DEV && new URLSearchParams(location.search).get('edit') === '1' ? lazy(() => import('./edit/LayoutEditor.tsx')) : null;

function NoGraphics() {
  return (
    <main role="alert" className="grid h-full place-items-center p-4">
      <div className="glass w-full max-w-md rounded-2xl p-6">
        <h1 className="text-2xl font-semibold">ITER Campus cannot start here</h1>
        <p className="mt-3 text-sm">The campus is drawn in 3D with WebGL 2, and this browser does not offer it.</p>
        <p className="mt-3 text-sm">Try updating your browser, turning on hardware acceleration in its settings, or opening this page in Chrome, or on another device.</p>
        <button className="btn-main mt-5 w-full" onClick={() => location.reload()}>Try again</button>
      </div>
    </main>
  );
}

// Asked first, because without it three.js throws and the page stays empty.
const canDraw = !!document.createElement('canvas').getContext('webgl2');
createRoot(document.getElementById('root')!).render(!canDraw ? <NoGraphics /> : Editor ? <Suspense><Editor /></Suspense> : <App />);
