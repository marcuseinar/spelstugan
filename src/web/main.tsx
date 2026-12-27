import '@fontsource-variable/familjen-grotesk';
import '@fontsource-variable/figtree';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { showLook } from './look';
import { startReporting } from './report';
import { startFillingScreen } from './screen';
import { startSound } from './sound';
import { startTelling } from './telling';
import './style.css';

startReporting();
startFillingScreen();
showLook();
startTelling();
startSound();
createRoot(document.getElementById('root') as HTMLElement).render(<App />);
