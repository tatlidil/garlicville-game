import './style.css';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { App as CapApp } from '@capacitor/app';
import { Store } from './services/storage.ts';
import { STORE_KEYS, loadState, settings } from './meta/state.ts';
import { setLang } from './i18n/index.ts';
import { sfx } from './audio/sfx.ts';
import { homeScreen } from './ui/menus.ts';

async function boot() {
  await Store.init(STORE_KEYS);
  loadState();
  await setLang(settings.lang);

  // Audio needs a user gesture on iOS.
  const unlock = () => sfx.unlock();
  addEventListener('pointerdown', unlock, { capture: true });
  addEventListener('touchend', unlock, { capture: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? sfx.suspend() : sfx.resume()));

  if (Capacitor.isNativePlatform()) {
    try {
      await StatusBar.setStyle({ style: Style.Dark });
    } catch {
      /* not available */
    }
    void CapApp.addListener('appStateChange', ({ isActive }) => (isActive ? sfx.resume() : sfx.suspend()));
  }

  if (import.meta.env.DEV || import.meta.env.VITE_GV_TEST === '1') {
    const { installTestHooks } = await import('./test-hooks.ts');
    installTestHooks();
  }

  homeScreen();
  document.body.classList.add('ready');
}

void boot();
