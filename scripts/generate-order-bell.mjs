import { writeFileSync } from "node:fs";

const sampleRate = 22050;
const seconds = 5.4;
const samples = Math.round(sampleRate * seconds);
const buffer = Buffer.alloc(44 + samples * 2);
buffer.write("RIFF", 0);
buffer.writeUInt32LE(buffer.length - 8, 4);
buffer.write("WAVEfmt ", 8);
buffer.writeUInt32LE(16, 16);
buffer.writeUInt16LE(1, 20);
buffer.writeUInt16LE(1, 22);
buffer.writeUInt32LE(sampleRate, 24);
buffer.writeUInt32LE(sampleRate * 2, 28);
buffer.writeUInt16LE(2, 32);
buffer.writeUInt16LE(16, 34);
buffer.write("data", 36);
buffer.writeUInt32LE(samples * 2, 40);

for (let i = 0; i < samples; i++) {
  const time = i / sampleRate;
  const intoBell = time % 1.8;
  let signal = 0;
  if (intoBell < 0.8) {
    const frequency = 659 * Math.pow(440 / 659, Math.min(intoBell, 0.45) / 0.45);
    const envelope = Math.exp(Math.log(0.001 / 0.4) * intoBell / 0.8);
    signal = Math.sin(2 * Math.PI * frequency * intoBell) * envelope;
  }
  buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, signal)) * 32767), 44 + i * 2);
}

writeFileSync(new URL("../apps/owner/public/order-bell.wav", import.meta.url), buffer);
