import QRCode from "qrcode";
import sharp from "sharp";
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
  color: { dark: "#123e2e", light: "#ffffffff" },
});
await writeFile(`${output}/menu-qr.png`, qr);

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="2480" height="3508" fill="#fffdf8"/>
  <rect x="70" y="70" width="2340" height="3368" rx="54" fill="none" stroke="#165c3d" stroke-width="14"/>
  <rect x="90" y="90" width="2300" height="375" rx="36" fill="#165c3d"/>
  <text x="1240" y="255" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif" font-size="122" font-weight="bold">MAURYA BHOJNALAYA</text>
  <text x="1240" y="368" text-anchor="middle" fill="#e4f4e9" font-family="Arial,sans-serif" font-size="65">SCAN TO OPEN THE MENU</text>
  <rect x="370" y="525" width="1740" height="1740" rx="42" fill="#fff" stroke="#d9e9dd" stroke-width="9"/>
  <text x="1240" y="2415" text-anchor="middle" fill="#165c3d" font-family="Arial,sans-serif" font-size="86" font-weight="bold">How to scan with Google Lens</text>
  <g font-family="Arial,sans-serif" font-size="61" fill="#173b2b">
    <text x="300" y="2555"><tspan font-weight="bold">1.</tspan> Open the Google app on your phone.</text>
    <text x="300" y="2685"><tspan font-weight="bold">2.</tspan> Tap the Lens camera icon in the search bar.</text>
    <text x="300" y="2815"><tspan font-weight="bold">3.</tspan> Point your camera at this QR code.</text>
    <text x="300" y="2945"><tspan font-weight="bold">4.</tspan> Tap the link that appears.</text>
  </g>
  <rect x="220" y="3060" width="2040" height="210" rx="30" fill="#eaf5ee"/>
  <text x="1240" y="3190" text-anchor="middle" fill="#165c3d" font-family="Arial,sans-serif" font-size="79" font-weight="bold">mauryadhaba.pages.dev</text>
  <text x="1240" y="3360" text-anchor="middle" fill="#49665a" font-family="Arial,sans-serif" font-size="48">If the QR does not scan, type this address in your browser.</text>
</svg>`;
const poster = await sharp(Buffer.from(svg))
  .composite([{ input: qr, left: 440, top: 595 }])
  .png()
  .withMetadata({ density: 300 })
  .toBuffer();
await writeFile(`${output}/menu-poster.png`, poster);

const jpeg = await sharp(poster).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer();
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
    chunks.push(Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, "ascii"));
    chunks.push(jpeg, Buffer.from("\nendstream\n", "ascii"));
  } else chunks.push(Buffer.from(objects[index] + "\n", "ascii"));
  chunks.push(Buffer.from("endobj\n", "ascii"));
}
const xref = Buffer.concat(chunks).length;
chunks.push(Buffer.from(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(value => `${String(value).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, "ascii"));
await writeFile(`${output}/menu-poster.pdf`, Buffer.concat(chunks));
console.log(`Generated QR and A4 poster for ${url}`);
