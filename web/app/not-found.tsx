// Next's built-in 404 uses inline styles, which `style-src 'self'` blocks.
export default function NotFound() {
  return (
    <main>
      <h1>Página não encontrada</h1>
    </main>
  );
}
