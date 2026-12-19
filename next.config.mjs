/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  serverExternalPackages: ['docx', 'puppeteer-core', '@sparticuz/chromium'],
  // Headless Chrome's compressed binary must ship with the PDF function.
  outputFileTracingIncludes: { '/api/pdf': ['./node_modules/@sparticuz/chromium/bin/**'] },
};
export default nextConfig;
