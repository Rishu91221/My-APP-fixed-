/** Splits an Ogg page into its packets (RFC 3533 lacing). Our stream puts one packet per page. */
export function oggPackets(page: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  let pos = 0;
  while (pos + 27 <= page.length) {
    // "OggS" capture pattern
    if (page[pos] !== 0x4f || page[pos + 1] !== 0x67 || page[pos + 2] !== 0x67 || page[pos + 3] !== 0x53) break;
    const segments = page[pos + 26] ?? 0;
    const tableStart = pos + 27;
    let dataStart = tableStart + segments;
    let packetLen = 0;
    for (let i = 0; i < segments; i++) {
      const lace = page[tableStart + i] ?? 0;
      packetLen += lace;
      if (lace < 255) {
        out.push(page.slice(dataStart, dataStart + packetLen));
        dataStart += packetLen;
        packetLen = 0;
      }
    }
    pos = dataStart;
  }
  return out;
}

export function startsWithAscii(bytes: Uint8Array, text: string): boolean {
  if (bytes.length < text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[i] !== text.charCodeAt(i)) return false;
  }
  return true;
}
