import '@fontsource/k2d/thai-600.css';
import '@fontsource/k2d/latin-600.css';
import '@fontsource/k2d/thai-700.css';
import '@fontsource/k2d/latin-700.css';
import '@fontsource/k2d/thai-800.css';
import '@fontsource/k2d/latin-800.css';
import '@fontsource/ibm-plex-sans-thai/thai-400.css';
import '@fontsource/ibm-plex-sans-thai/latin-400.css';
import '@fontsource/ibm-plex-sans-thai/thai-600.css';
import '@fontsource/ibm-plex-sans-thai/latin-600.css';
import './ui/style.css';
import { Game } from './game.ts';
import { assets } from './render/assets.ts';

const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

async function boot(): Promise<void> {
  const b = byId('boot');
  try {
    await assets.loadModels();
    const game = new Game(byId('game'), byId('over'), byId('ui'));
    if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game;
    b.remove();
  } catch (e) {
    console.error(e);
    b.replaceChildren(Object.assign(document.createElement('p'), {
      textContent: 'เปิดเกมไม่ได้ เบราว์เซอร์นี้อาจไม่รองรับ WebGL 2 ลองอัปเดตเบราว์เซอร์หรือเปิดด้วย Chrome, Edge, Safari รุ่นใหม่',
    }));
  }
}
void boot();
