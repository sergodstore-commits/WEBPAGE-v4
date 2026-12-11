import Link from 'next/link';
export default function NotFound() {
  return (
    <main className="initial-loading">
      <h1>Esta página ya no está disponible</h1>
      <p>Explora los productos y preventas de SERGOD STORE.</p>
      <Link href="/">Ir al catálogo</Link>
    </main>
  );
}
