import Link from 'next/link';
import { Demo } from './demo';

// A server component; the client part with the callbacks is <Demo>.
export default function Home() {
  return (
    <main>
      <h1>Tapframe next-basic</h1>
      <p>
        <Link href="/plain">Plain page</Link>
      </p>
      <Demo />
    </main>
  );
}
