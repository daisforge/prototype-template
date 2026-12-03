import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProviders } from './AppProviders';
import Screen, { meta } from 'virtual:dais-prototype';
import { PrototypeShell } from './PrototypeShell';
import './assets/fonts/fonts.css';
import './styles.css';

document.title = meta.title;
createRoot(document.getElementById('root')!).render(
  <StrictMode><AppProviders><PrototypeShell><Screen /></PrototypeShell></AppProviders></StrictMode>,
);
