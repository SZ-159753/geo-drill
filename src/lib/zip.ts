export interface ZipTextEntry {
  name: string;
  text: string;
}

const decoder = new TextDecoder('utf-8');

function u16(view: DataView, offset: number) {
  return view.getUint16(offset, true);
}

function u32(view: DataView, offset: number) {
  return view.getUint32(offset, true);
}

async function inflateRaw(data: Uint8Array) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持解压 Office 文件，请使用最新版 Chrome 或 Edge。');
  }
  const stream = new Blob([data.slice().buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readZipTextEntries(buffer: ArrayBuffer, matches: (name: string) => boolean): Promise<ZipTextEntry[]> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let eocd = -1;
  const min = Math.max(0, bytes.length - 65557);
  for (let offset = bytes.length - 22; offset >= min; offset -= 1) {
    if (u32(view, offset) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error('无法识别 ZIP 结构，请确认文件是有效的 .docx 或 .pptx。');
  const total = u16(view, eocd + 10);
  const centralOffset = u32(view, eocd + 16);
  const entries: Array<{ name: string; method: number; compressedSize: number; localOffset: number }> = [];
  let offset = centralOffset;
  for (let index = 0; index < total; index += 1) {
    if (u32(view, offset) !== 0x02014b50) break;
    const method = u16(view, offset + 10);
    const compressedSize = u32(view, offset + 20);
    const nameLength = u16(view, offset + 28);
    const extraLength = u16(view, offset + 30);
    const commentLength = u16(view, offset + 32);
    const localOffset = u32(view, offset + 42);
    const name = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLength));
    if (matches(name)) entries.push({ name, method, compressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }

  const result: ZipTextEntry[] = [];
  for (const entry of entries) {
    const local = entry.localOffset;
    if (u32(view, local) !== 0x04034b50) throw new Error(`ZIP 条目损坏：${entry.name}`);
    const nameLength = u16(view, local + 26);
    const extraLength = u16(view, local + 28);
    const dataStart = local + 30 + nameLength + extraLength;
    const compressed = bytes.slice(dataStart, dataStart + entry.compressedSize);
    let data: Uint8Array;
    if (entry.method === 0) data = compressed;
    else if (entry.method === 8) data = await inflateRaw(compressed);
    else throw new Error(`不支持的 ZIP 压缩方式：${entry.method}`);
    result.push({ name: entry.name, text: decoder.decode(data) });
  }
  return result;
}
