'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { cities } from '@/data/cities';

const field = 'mt-2 w-full border border-ink/20 bg-paper px-3 py-2.5 text-[15px] focus:border-ink focus:outline-none';
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** QR codes that open the invite form with a source tag (?src=…), so every request shows where it came from. */
export default function Maker() {
  const [city, setCity] = useState('');
  const [label, setLabel] = useState('poster');
  const [page, setPage] = useState('/join');
  const [svg, setSvg] = useState('');
  const src = [slug(city), slug(label)].filter(Boolean).join('-') || 'qr';
  const url = `https://www.byoc.global${page}?src=${src}`;

  useEffect(() => {
    QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#0B0A09', light: '#FFFFFF' } }).then(setSvg);
  }, [url]);

  const download = async (kind: 'svg' | 'png') => {
    const a = document.createElement('a');
    a.download = `byoc-qr-${src}.${kind}`;
    a.href = kind === 'svg' ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : await QRCode.toDataURL(url, { width: 1200, margin: 2 });
    a.click();
  };

  return (
    <div className="grid gap-10 md:grid-cols-[1fr_360px]">
      <div className="space-y-5">
        <label className="block text-[14px] font-medium">
          City
          <select id="qr-city" value={city} onChange={(e) => setCity(e.target.value)} className={field}>
            <option value="">No city</option>
            {cities.map((c) => <option key={c.name}>{c.name}</option>)}
          </select>
        </label>
        <label className="block text-[14px] font-medium">
          Where it will be used
          <input id="qr-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="poster, table-card, monshaat-sep" className={field} />
        </label>
        <label className="block text-[14px] font-medium">
          Opens
          <select id="qr-page" value={page} onChange={(e) => setPage(e.target.value)} className={field}>
            <option value="/join">Request an invite</option>
            <option value="/">Homepage</option>
            <option value="/opportunities">Opportunities</option>
            <option value="/events">Gatherings</option>
          </select>
        </label>
        <p className="break-all text-[14px] text-ink/60">{url}</p>
        <div className="flex gap-3">
          <button type="button" onClick={() => download('png')} className="rounded-full bg-ink px-5 py-2.5 text-[14px] font-medium text-paper hover:bg-cherry">Download PNG</button>
          <button type="button" onClick={() => download('svg')} className="rounded-full border border-ink/30 px-5 py-2.5 text-[14px] font-medium hover:border-ink">Download SVG (for print)</button>
        </div>
      </div>
      <div className="bg-white p-4" dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
}
