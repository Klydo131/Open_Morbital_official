// SPDX-License-Identifier: AGPL-3.0-or-later
// Small files made on the spot, so that no music has to be kept in the repository.

/** A silent WAV the browser can really play. */
export function wav(seconds: number): Buffer {
  const rate = 8000, data = seconds * rate, b = Buffer.alloc(44 + data, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(data, 40);
  return b;
}

/** An MP3 that carries only its tags: title, artist, album and a one-dot cover. */
export function taggedMp3(title: string, artist: string, album: string): Buffer {
  const frame = (id: string, body: Buffer) => { const h = Buffer.alloc(10); h.write(id); h.writeUInt32BE(body.length, 4); return Buffer.concat([h, body]); };
  const words = (id: string, value: string) => frame(id, Buffer.concat([Buffer.from([0]), Buffer.from(value, 'latin1')]));
  const dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpJ3QAAAABJRU5ErkJggg==', 'base64');
  const tags = Buffer.concat([words('TIT2', title), words('TPE1', artist), words('TALB', album), frame('APIC', Buffer.concat([Buffer.from('\0image/png\0\x03\0', 'latin1'), dot]))]);
  const size = [21, 14, 7, 0].map((s) => (tags.length >> s) & 127);
  return Buffer.concat([Buffer.from([73, 68, 51, 3, 0, 0, ...size]), tags, Buffer.alloc(64)]);
}
