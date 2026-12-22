import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { isNativeCapacitor } from './utils/platform';

// Регистрируем Service Worker только в production веб-сборке / PWA.
// Внутри нативного Android APK (Capacitor) бандл уже упакован локально,
// а в dev-режиме SW отключаем во избежание конфликтов с превью и кэширования старой версии.
if (import.meta.env.PROD && !isNativeCapacitor()) {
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
