import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { isNativeCapacitor } from './utils/platform';

// Регистрируем Service Worker только в веб-браузере / PWA.
// Внутри нативного Android APK (Capacitor) бандл уже упакован локально,
// поэтому SW отключаем во избежание кэширования старой версии после обновления APK.
if (!isNativeCapacitor()) {
  try {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Игнорируем в средах без поддержки Service Worker (например, file://)
      },
    });
  } catch {
    // Безопасный fallback
  }
}

createRoot(document.getElementById('root')!).render(<App />);
