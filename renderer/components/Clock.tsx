import { useEffect, useState } from 'react';

/** Console-style clock in the top-right corner. */
export function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Tick on the minute boundary, then every minute.
    let t = window.setTimeout(function tick() {
      setNow(new Date());
      t = window.setTimeout(tick, 60_000 - (Date.now() % 60_000));
    }, 60_000 - (Date.now() % 60_000));
    return () => window.clearTimeout(t);
  }, []);
  return <div className="clock">{now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div>;
}
