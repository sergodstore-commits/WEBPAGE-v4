'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { StoreHeader } from '@/components/store/StoreHeader';
import { StoreFooter } from '@/components/store/StoreFooter';
import { usePathname } from 'next/navigation';
import { Check, X } from 'lucide-react';
import { api } from '@/lib/client';
import type { CartItem, Product, Settings, User } from '@/lib/types';
import { Empty, availability } from './store/shared';
import { Cart, Account, OrderDetail } from './store/commerce/Commerce';
import { Catalog } from './store/catalog/Catalog';
import HomeHero from './store/home/HomeHero';
import '@/styles/store-home.css';
import { ProductDetail } from './store/product/ProductDetail';
import './store.css';
import '@/styles/store-foundation.css';
import '@/styles/store-interior.css';

const CART_KEY = 'sergod-store-cart-v1';
const emptySettings: Settings = {
  name: 'SERGOD STORE',
  description: '',
  address: '',
  hours: '',
  pickup_instructions: '',
  phone: '',
  email: '',
  reservation_minutes: 20,
  carriers: [],
};
export default function StoreApp({ pathname: pathnameProp }: { pathname?: string } = {}) {
  const livePath = usePathname(),
    pathname = pathnameProp || livePath || '/';
  const [settings, setSettings] = useState<Settings>(emptySettings),
    [user, setUser] = useState<User | null>(null),
    [authReady, setAuthReady] = useState(false),
    [cart, setCart] = useState<CartItem[]>([]),
    [cartReady, setCartReady] = useState(false),
    [toast, setToast] = useState('');
  const refreshUser = useCallback(async () => {
    try {
      setUser(await api<User | null>('/auth/me'));
    } catch {
      setUser(null);
    } finally {
      setAuthReady(true);
    }
  }, []);
  useEffect(() => {
    api<Settings>('/settings')
      .then(setSettings)
      .catch(() => {});
    refreshUser();
    try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      if (Array.isArray(saved))
        setCart(
          saved
            .filter(
              (x: CartItem) =>
                x &&
                typeof x.product_id === 'string' &&
                Number.isInteger(x.quantity) &&
                x.quantity > 0,
            )
            .map((x: CartItem) => ({
              product_id: x.product_id,
              quantity: Math.min(100, x.quantity),
            })),
        );
    } catch {}
    setCartReady(true);
  }, [refreshUser]);
  useEffect(() => {
    if (cartReady) localStorage.setItem(CART_KEY, JSON.stringify(cart));
  }, [cart, cartReady]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(id);
  }, [toast]);
  function add(p: Product, n = 1) {
    const existing = cart.find((i) => i.product_id === p.id)?.quantity || 0,
      limit = Math.min(
        100,
        p.available,
        p.kind === 'preorder' && p.max_per_customer ? p.max_per_customer : 100,
      );
    if (availability(p)) {
      const message = availability(p);
      setToast(message);
      return { success: false, message };
    }
    if (existing + n > limit) {
      const message = `Puedes añadir hasta ${limit} unidades de este artículo.`;
      setToast(message);
      return { success: false, message };
    }
    setCart((current) => {
      const found = current.find((i) => i.product_id === p.id);
      return found
        ? current.map((i) => (i.product_id === p.id ? { ...i, quantity: i.quantity + n } : i))
        : [...current, { product_id: p.id, quantity: n }];
    });
    const message = `${p.name} se añadió al carrito.`;
    setToast(message);
    return { success: true, message };
  }
  const count = cart.reduce((sum, i) => sum + i.quantity, 0);
  let content: ReactNode;
  const home = pathname === '/';
  if (home) content = <HomeHero />;
  else if (pathname === '/tienda') content = <Catalog add={add} />;
  else if (pathname.startsWith('/producto/'))
    content = <ProductDetail slug={pathname.split('/')[2]} add={add} />;
  else if (pathname === '/carrito')
    content = (
      <Cart
        cart={cart}
        setCart={setCart}
        settings={settings}
        user={user}
        ready={authReady && cartReady}
      />
    );
  else if (pathname.startsWith('/cuenta/pedidos/') || pathname.startsWith('/pedido/'))
    content = (
      <OrderDetail
        id={pathname.split('/').filter(Boolean).at(-1) || ''}
        user={user}
        ready={authReady}
        cart={cart}
        setCart={setCart}
      />
    );
  else if (pathname.startsWith('/cuenta'))
    content = (
      <Account pathname={pathname} user={user} ready={authReady} refreshUser={refreshUser} />
    );
  else
    content = (
      <Empty
        title="No encontramos esta página"
        body="Puedes volver al inicio o explorar los artículos disponibles."
      >
        <Link href="/" className="store-button">
          Volver al inicio
        </Link>
      </Empty>
    );
  return (
    <div className={`store-app ${home ? 'store-home' : 'store-interior'}`}>
      <StoreHeader
        pathname={pathname}
        user={user}
        count={count}
        paymentMode={settings.payment_mode}
      />
      <main className="store-main" id="contenido" tabIndex={-1}>
        {content}
      </main>
      {!home && <StoreFooter settings={settings} />}
      {toast && (
        <div className="store-toast" role="status">
          <Check size={18} />
          <span>{toast}</span>
          <button aria-label="Cerrar aviso" onClick={() => setToast('')}>
            <X size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
