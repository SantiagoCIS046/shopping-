import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

export type CartItem = {
  productId: string;
  name: string;
  price: number;
  size: string;
  quantity: number;
};

/** Datos reales del servidor para ajustar una línea del carrito. */
export type CartSync = {
  productId: string;
  size: string;
  price: number;
  available: number; // unidades con stock; 0 = agotada o ya no existe
};

type CartContextValue = {
  items: CartItem[];
  /** Prendas guardadas para después (fuera del total). */
  saved: CartItem[];
  add: (item: Omit<CartItem, 'quantity'>) => void;
  remove: (productId: string, size: string) => void;
  setQuantity: (productId: string, size: string, quantity: number) => void;
  /** Cambia la talla de una línea; si ya existe esa talla, suma las cantidades. */
  changeSize: (productId: string, size: string, newSize: string) => void;
  /** Mueve una línea del carrito a "Guardados". */
  saveForLater: (productId: string, size: string) => void;
  /** Mueve una línea de "Guardados" al carrito. */
  moveToCart: (productId: string, size: string) => void;
  removeSaved: (productId: string, size: string) => void;
  /** Vuelve a poner líneas (p. ej. para deshacer una eliminación). */
  restore: (lines: CartItem[]) => void;
  clear: () => void;
  sync: (updates: CartSync[]) => void;
  total: number;
  count: number;
};

const CartContext = createContext<CartContextValue | null>(null);

const CART_KEY = 'shopping.cart.v1';
const SAVED_KEY = 'shopping.saved.v1';

const sameLine = (a: { productId: string; size: string }, b: { productId: string; size: string }) =>
  a.productId === b.productId && a.size === b.size;

/** Suma una línea a la lista; si ya existe esa talla, acumula la cantidad (máx. 99). */
function mergeLine(list: CartItem[], line: CartItem): CartItem[] {
  const found = list.find((i) => sameLine(i, line));
  if (!found) return [...list, line];
  return list.map((i) => (i === found ? { ...i, quantity: Math.min(99, i.quantity + line.quantity) } : i));
}

/**
 * Carrito del usuario y lista de guardados. Se guardan en el almacenamiento
 * seguro del dispositivo para que no se pierdan al cerrar la app.
 */
export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [saved, setSaved] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Restaura el carrito y los guardados
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [cart, later] = await Promise.all([
          SecureStore.getItemAsync(CART_KEY),
          SecureStore.getItemAsync(SAVED_KEY),
        ]);
        if (!cancelled && cart) {
          const parsed = JSON.parse(cart);
          if (Array.isArray(parsed)) setItems(parsed as CartItem[]);
        }
        if (!cancelled && later) {
          const parsed = JSON.parse(later);
          if (Array.isArray(parsed)) setSaved(parsed as CartItem[]);
        }
      } catch {
        // Sin datos guardados
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persiste cada cambio
  useEffect(() => {
    if (!loaded) return;
    SecureStore.setItemAsync(CART_KEY, JSON.stringify(items)).catch(() => undefined);
  }, [items, loaded]);

  useEffect(() => {
    if (!loaded) return;
    SecureStore.setItemAsync(SAVED_KEY, JSON.stringify(saved)).catch(() => undefined);
  }, [saved, loaded]);

  const value = useMemo<CartContextValue>(() => {
    const add: CartContextValue['add'] = (item) =>
      setItems((prev) => {
        const found = prev.find((i) => sameLine(i, item));
        if (found) {
          return prev.map((i) =>
            i === found ? { ...i, quantity: Math.min(99, i.quantity + 1) } : i,
          );
        }
        return [...prev, { ...item, quantity: 1 }];
      });

    const remove: CartContextValue['remove'] = (productId, size) =>
      setItems((prev) => prev.filter((i) => !sameLine(i, { productId, size })));

    const setQuantity: CartContextValue['setQuantity'] = (productId, size, quantity) => {
      if (quantity < 1) {
        remove(productId, size);
        return;
      }
      setItems((prev) =>
        prev.map((i) =>
          sameLine(i, { productId, size }) ? { ...i, quantity: Math.min(99, quantity) } : i,
        ),
      );
    };

    const changeSize: CartContextValue['changeSize'] = (productId, size, newSize) =>
      setItems((prev) => {
        const line = prev.find((i) => sameLine(i, { productId, size }));
        if (!line || size === newSize) return prev;
        const existing = prev.find((i) => sameLine(i, { productId, size: newSize }));
        if (existing) {
          return prev
            .filter((i) => i !== line)
            .map((i) =>
              i === existing ? { ...i, quantity: Math.min(99, i.quantity + line.quantity) } : i,
            );
        }
        return prev.map((i) => (i === line ? { ...i, size: newSize } : i));
      });

    const saveForLater: CartContextValue['saveForLater'] = (productId, size) => {
      const line = items.find((i) => sameLine(i, { productId, size }));
      if (!line) return;
      setItems((prev) => prev.filter((i) => !sameLine(i, { productId, size })));
      setSaved((prev) => mergeLine(prev.filter((i) => !sameLine(i, line)), line));
    };

    const moveToCart: CartContextValue['moveToCart'] = (productId, size) => {
      const line = saved.find((i) => sameLine(i, { productId, size }));
      if (!line) return;
      setSaved((prev) => prev.filter((i) => !sameLine(i, { productId, size })));
      setItems((prev) => mergeLine(prev, line));
    };

    const removeSaved: CartContextValue['removeSaved'] = (productId, size) =>
      setSaved((prev) => prev.filter((i) => !sameLine(i, { productId, size })));

    const restore: CartContextValue['restore'] = (lines) =>
      setItems((prev) => lines.reduce((acc, line) => mergeLine(acc, line), prev));

    const clear: CartContextValue['clear'] = () => setItems([]);

    // Actualiza precio y tope de cantidad con lo que dice el servidor.
    // Devuelve el mismo estado si nada cambió, para no re-renderizar en vano.
    const sync: CartContextValue['sync'] = (updates) =>
      setItems((prev) => {
        let changed = false;
        const next = prev.map((i) => {
          const u = updates.find((x) => sameLine(x, i));
          if (!u) return i;
          const quantity = u.available > 0 ? Math.min(i.quantity, u.available) : i.quantity;
          if (u.price === i.price && quantity === i.quantity) return i;
          changed = true;
          return { ...i, price: u.price, quantity };
        });
        return changed ? next : prev;
      });

    const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const count = items.reduce((sum, i) => sum + i.quantity, 0);

    return {
      items,
      saved,
      add,
      remove,
      setQuantity,
      changeSize,
      saveForLater,
      moveToCart,
      removeSaved,
      restore,
      clear,
      sync,
      total,
      count,
    };
  }, [items, saved]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart debe usarse dentro de <CartProvider>');
  return ctx;
}
