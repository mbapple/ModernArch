import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { LibrarySnapshot } from '../shared/types';
import '../shared/api';

// Placeholder screen for M1: proves the main ↔ renderer data path. Real UI lands in M2.
function App() {
  const [snap, setSnap] = useState<LibrarySnapshot>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    window.modernarch.snapshot().then(setSnap, (e: Error) => setError(e.message));
  }, []);

  if (error) return <pre>{error}</pre>;
  if (!snap) return <p>Loading…</p>;
  return (
    <main style={{ fontFamily: 'system-ui', color: '#e8eaf0', padding: 32 }}>
      <h1>ModernArch</h1>
      <p style={{ opacity: 0.6 }}>{snap.root}</p>
      {snap.warnings.map((w) => (
        <p key={w} style={{ color: '#f5a524' }}>{w}</p>
      ))}
      <h2>Recently Played ({snap.recent.length})</h2>
      <h2>Favorites ({snap.favorites.length})</h2>
      <h2>Collections</h2>
      <ul>
        {snap.collections.map((c) => (
          <li key={c.name}>
            {c.displayName} <small style={{ opacity: 0.5 }}>{c.kind} · {c.count}</small>
          </li>
        ))}
      </ul>
    </main>
  );
}

document.body.style.background = '#0b0d12';
document.body.style.margin = '0';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
