/**
 * Paleta cálida de la app: fondo café/arena oscuro y suave,
 * acentos camel y cognac, y textos crema. El estilo glass se mantiene.
 */
export const colors = {
  bg: '#1A2B4C', // azul marino aclarado: fondo principal (original #050A16)
  bgSoft: 'rgba(36, 59, 98, 0.75)', // superficies
  accent: '#9ECEFF', // azul claro original: precios, estrellas, detalles
  accentStrong: '#2F6BEB', // azul original: botón principal
  info: '#6D9DF3', // información
  text: '#E8ECF4', // texto principal
  textDim: '#C3C9D6', // texto secundario (contraste AA sobre el fondo azul)
  textFaint: 'rgba(195, 201, 214, 0.85)', // etiquetas y textos de apoyo
  border: 'rgba(232, 236, 244, 0.14)',
  inputBg: 'rgba(255, 255, 255, 0.07)',
  danger: '#E2766B',
} as const;

/** Foto de la tienda, usada como fondo de la intro y de las pantallas de auth. */
export const INTRO_IMAGE = require('../assets/intro.png');

/** Rectángulo absoluto que cubre todo el contenedor padre. */
export const fill = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
} as const;
