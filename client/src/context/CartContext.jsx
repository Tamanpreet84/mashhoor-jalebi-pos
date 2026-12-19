import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const CART_STORAGE_KEY = 'mhj_customer_cart_v1';
const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  }, [items]);

  const addItem = (product, qty = 1) => {
    const safeQty = Math.max(1, Math.floor(Number(qty) || 1));
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.menu_item_id === product.id);
      if (idx >= 0) {
        return prev.map((i, k) =>
          k === idx
            ? {
                ...i,
                price: Number(product.price),
                name: product.name,
                name_pa: product.name_pa,
                name_te: product.name_te,
                name_hi: product.name_hi,
                image_url: product.image_url,
                quantity: i.quantity + safeQty,
              }
            : i
        );
      }
      return [
        ...prev,
        {
          menu_item_id: product.id,
          name: product.name,
          name_pa: product.name_pa || '',
          name_te: product.name_te || '',
          name_hi: product.name_hi || '',
          price: Number(product.price),
          unit_label: product.unit_label || '',
          image_url: product.image_url || '/images/jalebi-platter.jpg',
          quantity: safeQty,
        },
      ];
    });
  };

  const updateQty = (menuItemId, delta) => {
    setItems((prev) =>
      prev
        .map((i) =>
          i.menu_item_id === menuItemId ? { ...i, quantity: i.quantity + delta } : i
        )
        .filter((i) => i.quantity > 0)
    );
  };

  const removeItem = (menuItemId) => {
    setItems((prev) => prev.filter((i) => i.menu_item_id !== menuItemId));
  };

  const clearCart = () => setItems([]);

  const summary = useMemo(() => {
    const subtotal = items.reduce((acc, i) => acc + Number(i.price) * Number(i.quantity), 0);
    const totalCount = items.reduce((acc, i) => acc + Number(i.quantity), 0);
    return {
      subtotal: Math.round((subtotal + Number.EPSILON) * 100) / 100,
      totalCount,
    };
  }, [items]);

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        updateQty,
        removeItem,
        clearCart,
        subtotal: summary.subtotal,
        totalCount: summary.totalCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
