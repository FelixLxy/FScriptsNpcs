import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { game } from './store/game';

if (import.meta.env.DEV) (window as unknown as { __game: typeof game }).__game = game;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
