import { configureStore } from '@reduxjs/toolkit';
import { reducers, pushToast, dismissToast } from './slices.js';

export const store = configureStore({ reducer: reducers });

// Remember the chosen language on this phone/computer
let lastLang = store.getState().ui.lang;
document.documentElement.lang = lastLang;
store.subscribe(() => {
  const lang = store.getState().ui.lang;
  if (lang === lastLang) return;
  lastLang = lang;
  document.documentElement.lang = lang;
  try {
    localStorage.setItem('hm-lang', lang);
  } catch {
    /* ignore */
  }
});

/** Show a toast for a few seconds. type: info | success | error | warn */
export function toast(text, type = 'info', ms = 3500) {
  const action = store.dispatch(pushToast({ text, type }));
  setTimeout(() => store.dispatch(dismissToast(action.payload.id)), ms);
}
