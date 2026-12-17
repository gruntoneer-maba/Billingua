/**
 * Builds a compact ICC v2 sRGB display profile in code, so the PDF/A output intent needs no binary asset.
 * Primaries are the Bradford-adapted (D50) sRGB colorants; the tone curves are 1024-point sRGB tables.
 */
export function srgbIcc(): Uint8Array {
  const s15 = (v: number) => Math.round(v * 65536);
  const tags: { sig: string; data: Uint8Array }[] = [];
  const be = (n: number, bytes: number) => {
    const a = new Uint8Array(bytes);
    for (let i = bytes - 1; i >= 0; i--) {
      a[i] = n & 0xff;
      n = Math.floor(n / 256);
    }
    return a;
  };
  const ascii = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
  const cat = (...parts: Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  };
  const s15be = (v: number) => be(s15(v) >>> 0, 4);
  const xyz = (x: number, y: number, z: number) => cat(ascii('XYZ '), be(0, 4), s15be(x), s15be(y), s15be(z));
  const desc = (t: string) => cat(ascii('desc'), be(0, 4), be(t.length + 1, 4), ascii(t), new Uint8Array(1), be(0, 4), be(0, 4), be(0, 2), new Uint8Array(1), new Uint8Array(67));
  const text = (t: string) => cat(ascii('text'), be(0, 4), ascii(t), new Uint8Array(1));
  const n = 1024;
  const curve = new Uint8Array(12 + n * 2);
  curve.set(ascii('curv'));
  curve.set(be(n, 4), 8);
  for (let i = 0; i < n; i++) {
    const v = i / (n - 1);
    const lin = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    curve.set(be(Math.round(lin * 65535), 2), 12 + i * 2);
  }
  tags.push({ sig: 'desc', data: desc('sRGB IEC61966-2.1 (Billingua)') });
  tags.push({ sig: 'cprt', data: text('No copyright, use freely') });
  tags.push({ sig: 'wtpt', data: xyz(0.9642, 1.0, 0.8249) });
  tags.push({ sig: 'rXYZ', data: xyz(0.4361, 0.2225, 0.0139) });
  tags.push({ sig: 'gXYZ', data: xyz(0.3851, 0.7169, 0.0971) });
  tags.push({ sig: 'bXYZ', data: xyz(0.1431, 0.0606, 0.7141) });
  tags.push({ sig: 'rTRC', data: curve });
  tags.push({ sig: 'gTRC', data: curve });
  tags.push({ sig: 'bTRC', data: curve });

  const pad4 = (x: number) => (x + 3) & ~3;
  const tableSize = 4 + tags.length * 12;
  let offset = pad4(128 + tableSize);
  const table: Uint8Array[] = [be(tags.length, 4)];
  const blobs: Uint8Array[] = [];
  const seen = new Map<Uint8Array, number>();
  for (const t of tags) {
    let off = seen.get(t.data);
    if (off === undefined) {
      off = offset;
      seen.set(t.data, off);
      const padded = new Uint8Array(pad4(t.data.length));
      padded.set(t.data);
      blobs.push(padded);
      offset += padded.length;
    }
    table.push(ascii(t.sig), be(off, 4), be(t.data.length, 4));
  }
  const size = offset;
  const header = cat(
    be(size, 4),
    ascii('lcms'),
    be(0x02100000, 4),
    ascii('mntr'),
    ascii('RGB '),
    ascii('XYZ '),
    be(2026, 2), be(1, 2), be(1, 2), be(0, 2), be(0, 2), be(0, 2),
    ascii('acsp'),
    ascii('APPL'),
    be(0, 4), // flags
    be(0, 4), // manufacturer
    be(0, 4), // model
    be(0, 8), // attributes
    be(0, 4), // rendering intent: perceptual
    s15be(0.9642), s15be(1.0), s15be(0.8249),
    ascii('lcms'),
    new Uint8Array(16 + 28),
  );
  const head = cat(header, ...table);
  const gap = new Uint8Array(pad4(head.length) - head.length);
  return cat(head, gap, ...blobs);
}
