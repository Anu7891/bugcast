import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { PlantArt } from './PlantArt';

interface Product {
  id: string;
  name: string;
  note: string;
  price?: number;
  tone: string;
  leaf: string;
}

type Cart = Record<string, number>;

// BUG (planted): codes are stored upper-case but the lookup lower-cases the input,
// so every coupon throws a TypeError instead of being applied.
const COUPONS: Record<string, { percent: number }> = { GREEN10: { percent: 10 }, WELCOME: { percent: 15 } };

const money = (n: number) => `$${n.toFixed(2)}`;

export function DemoShop() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState<Cart>({});
  const [coupon, setCoupon] = useState('');
  const [discount, setDiscount] = useState(0);
  const [status, setStatus] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}products.json`)
      .then((r) => r.json() as Promise<Product[]>)
      .then((list) => {
        list.filter((p) => p.price === undefined).forEach((p) => console.warn(`[catalog] "${p.name}" has no price set`));
        setProducts(list);
      })
      .finally(() => setLoading(false));

    // BUG (planted): this endpoint doesn't exist and the rejection is never handled.
    // (Static hosts and the Vite dev server may answer with index.html, so check the type too.)
    fetch('/api/recommendations?for=home').then((r) => {
      if (!r.ok || !r.headers.get('content-type')?.includes('json')) {
        throw new Error(`Recommendations unavailable (${r.status} ${r.headers.get('content-type') ?? 'no content type'})`);
      }
      return r.json();
    });
  }, []);

  const lines = useMemo(
    () => products.filter((p) => cart[p.id]).map((p) => ({ product: p, qty: cart[p.id] })),
    [products, cart],
  );
  // BUG (planted): a missing price becomes NaN and poisons the total.
  const subtotal = lines.reduce((sum, l) => sum + (l.product.price as number) * l.qty, 0);
  const total = subtotal * (1 - discount / 100);
  const itemCount = lines.reduce((n, l) => n + l.qty, 0);

  const add = (id: string) => {
    setCart((c) => ({ ...c, [id]: (c[id] ?? 0) + 1 }));
    setStatus(null);
  };
  const change = (id: string, delta: number) =>
    setCart((c) => {
      const qty = (c[id] ?? 0) + delta;
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else next[id] = qty;
      return next;
    });

  const applyCoupon = (e: FormEvent) => {
    e.preventDefault();
    const code = coupon.trim().toLowerCase();
    const { percent } = COUPONS[code] as { percent: number }; // throws for every code
    setDiscount(percent);
  };

  const checkout = async () => {
    setCheckingOut(true);
    setStatus(null);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cart, coupon }),
      });
      if (!res.ok) {
        console.error(`[checkout] payment service responded ${res.status} ${res.statusText}`);
        setStatus({ tone: 'error', text: 'We couldn’t place your order. Please try again in a moment.' });
        return;
      }
      setStatus({ tone: 'ok', text: 'Order placed.' });
      setCart({});
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fbf9f4]">
      <DemoBanner />

      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
          <a href="#/" className="font-serif text-2xl tracking-tight text-[#2f4a33] italic" style={{ fontFamily: 'Georgia, serif' }}>
            Fernwood
          </a>
          <nav className="flex items-center gap-6 text-sm text-ink-soft">
            <a href="#/" className="text-ink">Plants</a>
            <span className="hidden sm:inline">Pots</span>
            <span className="hidden sm:inline">Care guides</span>
            <a href="#cart" className="flex items-center gap-2 rounded-md border border-line px-3 py-1.5 text-ink hover:bg-paper-dim">
              Cart
              <span className="min-w-5 rounded bg-[#2f4a33] px-1.5 text-center text-xs leading-5 text-white">{itemCount}</span>
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-10 px-5 py-10 lg:grid-cols-[1fr_20rem]">
        <section aria-labelledby="shop-heading">
          <div className="mb-6 flex items-end justify-between">
            <div>
              <h1 id="shop-heading" className="text-3xl tracking-tight text-[#2f4a33]" style={{ fontFamily: 'Georgia, serif' }}>
                Indoor plants
              </h1>
              <p className="mt-1 text-sm text-ink-soft">Potted, delivered, and easy to keep alive.</p>
            </div>
            <p className="text-sm text-ink-faint">{products.length} plants</p>
          </div>

          {loading ? (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3" aria-busy>
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="aspect-[4/5] animate-pulse rounded-md bg-paper-dim" />
              ))}
            </ul>
          ) : (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
              {products.map((p) => (
                <li key={p.id} className="group">
                  <div className="aspect-square overflow-hidden rounded-md bg-[#efe9dc] p-6 transition-colors group-hover:bg-[#e8e0cf]">
                    <PlantArt leaf={p.leaf} tone={p.tone} />
                  </div>
                  <div className="mt-3 flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-medium">{p.name}</h2>
                      <p className="text-xs text-ink-faint">{p.note}</p>
                    </div>
                    <p className="text-sm tabular-nums">{money(Number(p.price))}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => add(p.id)}
                    data-testid={`add-${p.id}`}
                    className="mt-3 w-full rounded-md border border-[#2f4a33] py-2 text-sm font-medium text-[#2f4a33] transition-colors hover:bg-[#2f4a33] hover:text-white"
                  >
                    Add to cart
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside id="cart" aria-labelledby="cart-heading" className="h-fit rounded-md border border-line bg-white p-5 lg:sticky lg:top-6">
          <h2 id="cart-heading" className="text-base font-semibold">Your cart</h2>

          {lines.length === 0 ? (
            <p className="mt-3 text-sm text-ink-faint">Nothing here yet. Add a plant or two.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line">
              {lines.map(({ product, qty }) => (
                <li key={product.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="min-w-0 truncate">{product.name}</span>
                  <span className="flex items-center gap-1">
                    <QtyButton label={`Remove one ${product.name}`} onClick={() => change(product.id, -1)}>−</QtyButton>
                    <span className="w-5 text-center tabular-nums">{qty}</span>
                    <QtyButton label={`Add one ${product.name}`} onClick={() => change(product.id, 1)}>+</QtyButton>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={applyCoupon} className="mt-4 flex gap-2">
            <label htmlFor="coupon" className="sr-only">Coupon code</label>
            <input
              id="coupon"
              value={coupon}
              onChange={(e) => setCoupon(e.target.value)}
              placeholder="Coupon code"
              className="min-w-0 flex-1 rounded-md border border-line px-3 py-2 text-sm outline-none focus:border-ink"
            />
            <button type="submit" className="rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-paper-dim">
              Apply
            </button>
          </form>

          <dl className="mt-5 space-y-1.5 border-t border-line pt-4 text-sm">
            <div className="flex justify-between text-ink-soft">
              <dt>Subtotal</dt>
              <dd className="tabular-nums">{money(subtotal)}</dd>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-ok">
                <dt>Discount</dt>
                <dd>−{discount}%</dd>
              </div>
            )}
            <div className="flex justify-between font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{money(total)}</dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={checkout}
            disabled={lines.length === 0 || checkingOut}
            data-testid="checkout"
            className="mt-5 w-full rounded-md bg-[#2f4a33] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#243a28] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {checkingOut ? 'Placing order…' : 'Checkout'}
          </button>

          {status && (
            <p role="status" className={`mt-3 text-sm ${status.tone === 'error' ? 'text-signal-dark' : 'text-ok'}`}>
              {status.text}
            </p>
          )}
        </aside>
      </main>
    </div>
  );
}

function QtyButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="size-7 rounded border border-line text-ink-soft hover:bg-paper-dim hover:text-ink">
      {children}
    </button>
  );
}

/** Explains the demo to visitors, styled as BugCast (not as the shop) so it reads as an overlay. */
function DemoBanner() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div data-bugcast-ignore className="bg-ink text-paper">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-2.5 text-sm">
        <span className="font-medium">
          <span className="text-signal">BugCast</span> demo
        </span>
        <span className="text-paper/70">
          This shop has a few planted bugs. Try a coupon code, add the String of Pearls, or check out, then press <b className="font-medium text-paper">Report bug</b>.
        </span>
        <span className="ml-auto flex items-center gap-4">
          <a href="#/reports" className="underline decoration-paper/30 underline-offset-4 hover:decoration-paper">Saved reports</a>
          <button type="button" onClick={() => setOpen(false)} className="text-paper/60 hover:text-paper" aria-label="Hide demo notice">
            Hide
          </button>
        </span>
      </div>
    </div>
  );
}
