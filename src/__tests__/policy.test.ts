// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, it } from 'vitest';
import page from '../../index.html?raw';
import vercel from '../../vercel.json';

it('the page and the host send the same security policy', () => {
  const inPage = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(page)![1];
  const header = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy')!.value;
  expect(header).toBe(`${inPage}; frame-ancestors 'none'`); // this last one works only as a header
});
it('no other site is needed to run', () => {
  const code = Object.values(import.meta.glob('../**/*.{ts,tsx,css}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>).join('\n');
  expect(code).not.toMatch(new RegExp(['cdn.js' + 'delivr', 'unpkg' + '.com', 'google' + 'apis', 'gsta' + 'tic'].join('|')));
});
