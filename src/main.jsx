import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { store } from './store/index.js';
import { startAuthSync, startHotelSync } from './services/sync.js';
import { isConfigured } from './firebase.js';
import App from './App.jsx';
import './styles.css';

async function boot() {
  if (isConfigured) {
    await startHotelSync();
    startAuthSync();
  }

  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <Provider store={store}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </Provider>
    </React.StrictMode>
  );
}
boot();

// Lets phones install the app ("Add to Home screen"). Only in the built/deployed app.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
