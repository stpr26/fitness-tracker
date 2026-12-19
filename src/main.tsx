import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/cairo/400.css';
import '@fontsource/cairo/600.css';
import '@fontsource/cairo/700.css';
import '@fontsource/cairo/800.css';
import './index.css';
import App from './App';
import { requestPersistentStorage } from './lib/db';
import { startAutoSync } from './lib/sync';
import { startCatalogSync } from './lib/catalog';

requestPersistentStorage();
startAutoSync();
startCatalogSync();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
