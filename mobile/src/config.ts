import { NativeModules } from 'react-native';

/**
 * Host desde el que Metro sirve la app en desarrollo (p. ej. 192.168.1.112).
 * Metro corre en la misma máquina que el backend, así que esa IP siempre es la
 * correcta, incluso si la IP de la PC cambia al reiniciar o cambiar de red.
 * Devuelve null si no hay Metro (build de producción).
 */
function getDevHost(): string | null {
  const sourceCode = (
    NativeModules as {
      SourceCode?: { scriptURL?: string; getConstants?: () => { scriptURL?: string } };
    }
  )?.SourceCode;
  const scriptURL = sourceCode?.scriptURL ?? sourceCode?.getConstants?.()?.scriptURL;
  if (!scriptURL) return null;
  const match = /^https?:\/\/([^:/]+)/.exec(scriptURL);
  return match ? match[1] : null;
}

/** Puerto del backend (`npm run dev` dentro de backend/). */
const BACKEND_PORT = 3000;

/** Respaldo para builds de producción (cuando no hay Metro). */
const FALLBACK_API_URL = 'http://192.168.1.112:3000';

const devHost = __DEV__ ? getDevHost() : null;

export const API_URL = devHost ? `http://${devHost}:${BACKEND_PORT}` : FALLBACK_API_URL;

/**
 * País para los impuestos nacionales (IVA/IGV/Sales Tax) y el envío.
 * Ver la tabla completa en src/shop/pricing.ts
 */
export const COUNTRY_CODE = 'CO';

/**
 * Módulo Vista (probador con IA). Está bloqueado mientras no funcione de forma
 * estable: no aparece en la barra de navegación ni en la ficha del producto.
 * Cambia a `true` para reactivarlo.
 */
export const VISTA_ENABLED = false;
