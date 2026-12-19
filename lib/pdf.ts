import 'server-only';

// Renders a page to PDF in headless Chrome (Vercel: @sparticuz/chromium; locally: a Chrome you point at
// with CHROME_PATH, or Playwright's). Photos are fetched and baked into the file.

export async function htmlToPdf(html: string): Promise<Buffer> {
  const puppeteer = (await import('puppeteer-core')).default;
  let executablePath = process.env.CHROME_PATH || '';
  let args: string[] = ['--no-sandbox', '--disable-dev-shm-usage'];
  if (!executablePath) {
    const chromium = (await import('@sparticuz/chromium')).default;
    executablePath = await chromium.executablePath();
    args = chromium.args;
  }
  const browser = await puppeteer.launch({ executablePath, args, headless: true, defaultViewport: { width: 816, height: 1056 } });
  try {
    const page = await browser.newPage();
    await page.emulateMediaType('print');
    // Give the photos and fonts time to load, but never hang the download on a slow archive.
    await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    await Promise.race([
      page.evaluate(async () => {
        document.querySelectorAll('img[loading="lazy"]').forEach((i) => i.removeAttribute('loading'));
        document.querySelectorAll('.reveal').forEach((e) => e.classList.add('on'));
        await Promise.all([...document.images].map((im) => (im.complete ? null : new Promise((r) => ((im.onload = r), (im.onerror = r))))));
        await (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
      }),
      new Promise((r) => setTimeout(r, 25_000)),
    ]);
    // Pictures that never loaded are dropped rather than printed as empty boxes.
    await page.evaluate(() =>
      document.querySelectorAll('img').forEach((im) => {
        if (im.naturalWidth) return;
        const pin = im.closest('.pin');
        if (pin) {
          pin.classList.add('noimg');
          if (pin.nextElementSibling?.classList.contains('credit')) pin.nextElementSibling.remove();
        }
        im.closest('.cover')?.classList.add('plain');
        (im.closest('figure') || im.closest('.pic') || im).remove();
      }),
    );
    const pdf = await page.pdf({ format: 'Letter', printBackground: true, preferCSSPageSize: true });
    return Buffer.from(pdf);
  } finally {
    await browser.close().catch(() => {});
  }
}
