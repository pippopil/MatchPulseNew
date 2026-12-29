import { useEffect, useState } from 'react';
import { isNativeCapacitor } from '../utils/platform';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    let removeNativeListener: (() => void) | undefined;
    let cancelled = false;

    if (isNativeCapacitor()) {
      import('@capacitor/network')
        .then(async ({ Network }) => {
          const status = await Network.getStatus();
          if (!cancelled) setIsOnline(status.connected);
          const listener = await Network.addListener('networkStatusChange', (s) => {
            if (!cancelled) setIsOnline(s.connected);
          });
          removeNativeListener = () => {
            listener.remove().catch(() => {});
          };
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      removeNativeListener?.();
    };
  }, []);

  return isOnline;
}
