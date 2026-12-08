import Link from 'next/link';
import { Tapframe } from '@tapframe/react';
import { RUNTIME_ORIGIN } from '../runtime';

// <Tapframe> used straight from a server component (no callbacks): works because the package is
// marked 'use client'.
export default function Plain() {
  return (
    <main>
      <h1>Plain page</h1>
      <p>
        <Link href="/">Home</Link>
      </p>
      <Tapframe src="/demo.tapframe" runtimeOrigin={RUNTIME_ORIGIN} style={{ maxWidth: 360 }} />
    </main>
  );
}
