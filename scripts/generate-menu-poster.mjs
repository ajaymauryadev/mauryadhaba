import QRCode from "qrcode";
import sharp from "sharp";
import { deflateSync } from "node:zlib";
import { writeFile } from "node:fs/promises";

const url = "https://mauryadhaba.pages.dev/";
const width = 2480;
const height = 3508;
const output = "apps/customer/public";
const qr = await QRCode.toBuffer(url, {
  type: "png",
  width: 1600,
  margin: 4,
  errorCorrectionLevel: "H",
  color: { dark: "#000000", light: "#ffffffff" },
});
await writeFile(`${output}/menu-qr.png`, qr);

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="2480" height="3508" fill="#fff"/>
  <rect x="70" y="70" width="2340" height="3368" rx="54" fill="none" stroke="#000" stroke-width="14"/>
  <rect x="90" y="90" width="2300" height="375" rx="36" fill="#000"/>
  <text x="1240" y="255" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif" font-size="122" font-weight="bold">MAURYA BHOJNALAYA</text>
  <text x="1240" y="368" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif" font-size="65">SCAN TO OPEN THE MENU</text>
  <rect x="370" y="525" width="1740" height="1740" rx="42" fill="#fff" stroke="#000" stroke-width="8"/>
  <rect x="285" y="2290" width="1910" height="158" rx="79" fill="#fff" stroke="#000" stroke-width="7"/>
  <text x="355" y="2398" font-family="Arial,sans-serif" font-size="82" fill="#000">+</text>
  <text x="470" y="2395" font-family="Arial,sans-serif" font-size="64" fill="#000">Google</text>
  <g transform="translate(1745 2330)" fill="none" stroke="#000" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">
    <rect x="10" y="0" width="28" height="60" rx="14"/><path d="M0 42a24 24 0 0 0 48 0M24 66v20M10 86h28"/>
  </g>
  <g transform="translate(1890 2320)" fill="none" stroke="#000" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">
    <path d="M9 31V18a10 10 0 0 1 10-10h14M75 31V18A10 10 0 0 0 65 8H52M9 52v13a10 10 0 0 0 10 10h14M75 52v13a10 10 0 0 1-10 10H52"/>
    <circle cx="42" cy="42" r="16"/><circle cx="67" cy="17" r="4" fill="#000" stroke="none"/>
  </g>
  <text x="1240" y="2560" text-anchor="middle" fill="#000" font-family="Arial,sans-serif" font-size="80" font-weight="bold">How to scan with Google Lens</text>
  <g font-family="Arial,sans-serif" font-size="58" fill="#000">
    <text x="300" y="2680"><tspan font-weight="bold">1.</tspan> Open the Google app on your phone.</text>
    <text x="300" y="2790"><tspan font-weight="bold">2.</tspan> Tap the Lens icon shown above.</text>
    <text x="300" y="2900"><tspan font-weight="bold">3.</tspan> Point the camera at this QR code.</text>
    <text x="300" y="3010"><tspan font-weight="bold">4.</tspan> Tap the link that appears.</text>
  </g>
  <rect x="220" y="3090" width="2040" height="200" rx="30" fill="#fff" stroke="#000" stroke-width="6"/>
  <text x="1240" y="3220" text-anchor="middle" fill="#000" font-family="Arial,sans-serif" font-size="79" font-weight="bold">mauryadhaba.pages.dev</text>
  <text x="1240" y="3370" text-anchor="middle" fill="#000" font-family="Arial,sans-serif" font-size="46">If the QR does not scan, type this address in your browser.</text>
</svg>`;
const poster = await sharp(Buffer.from(svg))
  .composite([{ input: qr, left: 440, top: 595 }])
  .greyscale()
  .png()
  .withMetadata({ density: 300 })
  .toBuffer();
await writeFile(`${output}/menu-poster.png`, poster);

const pixels = await sharp(poster).greyscale().raw().toBuffer();
const compressed = deflateSync(pixels, { level: 9 });
const pageWidth = 595.28;
const pageHeight = 841.89;
const objects = [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`,
  `<< /Length 44 >>\nstream\nq\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Im0 Do\nQ\nendstream`,
];
const content = `${pageWidth} 0 0 ${pageHeight} 0 0 cm`;
objects[3] = `<< /Length ${Buffer.byteLength(`q\n${content}\n/Im0 Do\nQ\n`)} >>\nstream\nq\n${content}\n/Im0 Do\nQ\nendstream`;
const chunks = [Buffer.from("%PDF-1.4\n%\xff\xff\xff\xff\n", "latin1")];
const offsets = [0];
for (let index = 0; index < 5; index++) {
  offsets.push(Buffer.concat(chunks).length);
  chunks.push(Buffer.from(`${index + 1} 0 obj\n`, "ascii"));
  if (index === 4) {
    chunks.push(Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`, "ascii"));
    chunks.push(compressed, Buffer.from("\nendstream\n", "ascii"));
  } else chunks.push(Buffer.from(objects[index] + "\n", "ascii"));
  chunks.push(Buffer.from("endobj\n", "ascii"));
}
const xref = Buffer.concat(chunks).length;
chunks.push(Buffer.from(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(value => `${String(value).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, "ascii"));
await writeFile(`${output}/menu-poster.pdf`, Buffer.concat(chunks));
console.log(`Generated QR and A4 poster for ${url}`);
