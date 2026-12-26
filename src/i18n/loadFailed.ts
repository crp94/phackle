// Shown when the language bundle itself cannot be downloaded, which is the one
// moment the copy catalog is not there to translate anything.
import type { Locale } from '../engine/types';

export const LOAD_FAILED: { lang: Locale; text: string; reload: string }[] = [
  { lang: 'en', text: 'P-hackle could not load. Check your connection and try again.', reload: 'Reload' },
  { lang: 'it', text: 'Non è stato possibile caricare P-hackle. Controlla la connessione e riprova.', reload: 'Ricarica' },
  { lang: 'es', text: 'No se ha podido cargar P-hackle. Comprueba la conexión e inténtalo de nuevo.', reload: 'Recargar' },
];
