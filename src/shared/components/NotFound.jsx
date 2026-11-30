import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: '100vh',
        paddingTop: '120px',
        textAlign: 'center',
        background: 'var(--bg, #09090b)',
        color: 'var(--text-3, #71717a)',
        fontFamily: 'Inter, sans-serif',
      }}
    >
      <h1 style={{ color: 'var(--text, #fafafa)', fontSize: '22px', marginBottom: '8px' }}>
        Page not found
      </h1>
      <p>
        Nothing lives at this address.{' '}
        <Link to="/knowledge" style={{ color: 'var(--blue, #3b82f6)' }}>
          Go to the Knowledge Base
        </Link>
      </p>
    </main>
  );
}
