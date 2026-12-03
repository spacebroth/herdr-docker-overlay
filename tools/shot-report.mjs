// Reads a `herdr-app shot` PNG and prints what the window is made of, without opening the
// image: its size, the most common colours, and a column/row profile of what is not the
// background. Enough to tell a blank render from a drawn one, and to see where the two
// columns and the header sit.
//
//   node tools/shot-report.mjs /tmp/my-shot.png
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

// The PNG's pixels, as rows of RGB triples (alpha dropped: the shot is the window, opaque).
export function readPng(path) {
  const d = readFileSync(path);
  if (d.subarray(0, 8).toString("binary") !== "\u0089PNG\r\n\u001a\n") throw new Error("not a PNG");
  let i = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (i < d.length) {
    const len = d.readUInt32BE(i);
    const type = d.subarray(i + 4, i + 8).toString("binary");
    const data = d.subarray(i + 8, i + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") idat.push(data);
    i += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`bit depth ${String(bitDepth)} is not read here`);
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`colour type ${String(colorType)} is not read here`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = [];
  let prev = Buffer.alloc(stride);
  let off = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[off++];
    const line = Buffer.from(raw.subarray(off, off + stride));
    off += stride;
    if (filter === 1) for (let x = channels; x < stride; x++) line[x] = (line[x] + line[x - channels]) & 255;
    else if (filter === 2) for (let x = 0; x < stride; x++) line[x] = (line[x] + prev[x]) & 255;
    else if (filter === 3) for (let x = 0; x < stride; x++) {
      const a = x >= channels ? line[x - channels] : 0;
      line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255;
    } else if (filter === 4) for (let x = 0; x < stride; x++) {
      const a = x >= channels ? line[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      line[x] = (line[x] + pr) & 255;
    }
    out.push(line);
    prev = line;
  }
  const rgb = (x, y) => {
    // A caller that walks past the edge gets the last pixel rather than an error: a report
    // tool must not fall over on an off-by-one.
    const cx = Math.min(width - 1, Math.max(0, Math.floor(x)));
    const cy = Math.min(height - 1, Math.max(0, Math.floor(y)));
    const row = out[cy], o = cx * channels;
    return [row[o], row[o + 1], row[o + 2]];
  };
  return { width, height, rgb, channels };
}

const key = ([r, g, b]) => `${String(r)},${String(g)},${String(b)}`;
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

// Colours by how many pixels they take, sampled every `step` px.
function palette(png, step = 2) {
  const counts = new Map();
  for (let y = 0; y < png.height; y += step) {
    for (let x = 0; x < png.width; x += step) {
      const k = key(png.rgb(x, y));
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

// Where the picture is not the page's background: the window's own rect.
function contentRect(png, background) {
  let [x0, y0, x1, y1] = [png.width, png.height, -1, -1];
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if (dist(png.rgb(x, y), background) > 10) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
  }
  return { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

// For each x, how many pixels differ from the background: a column of text or a divider
// shows, and two regions with a gap between them are two columns.
function columnProfile(png, background, rect, step = 4) {
  const out = [];
  for (let x = rect.x; x < rect.x + rect.width; x += step) {
    let n = 0;
    for (let y = rect.y; y < rect.y + rect.height; y += step) if (dist(png.rgb(x, y), background) > 14) n++;
    out.push({ x: x - rect.x, n });
  }
  return out;
}

// For each y, the same.
function rowProfile(png, background, rect, step = 4) {
  const out = [];
  for (let y = rect.y; y < rect.y + rect.height; y += step) {
    let n = 0;
    for (let x = rect.x; x < rect.x + rect.width; x += step) if (dist(png.rgb(x, y), background) > 14) n++;
    out.push({ y: y - rect.y, n });
  }
  return out;
}

// Runs of columns with nothing drawn, wide enough to be a border or a gap rather than a
// space between two letters.
function gaps(profile, minRun = 24) {
  const out = [];
  let start = null;
  for (const p of profile) {
    if (p.n === 0) { start ??= p.x; }
    else if (start !== null) { if (p.x - start >= minRun) out.push([start, p.x]); start = null; }
  }
  return out;
}

if (process.argv[2]) {
  const png = readPng(process.argv[2]);
  const pal = palette(png);
  const background = (pal[0]?.[0] ?? "0,0,0").split(",").map(Number);
  const rect = contentRect(png, background);
  console.log(`image ${String(png.width)}×${String(png.height)}`);
  console.log(`top colours: ${pal.slice(0, 6).map(([k, n]) => `${k}=${String(n)}`).join("  ")}`);
  console.log(`window rect: x${String(rect.x)} y${String(rect.y)} ${String(rect.width)}×${String(rect.height)}`);
  const cols = columnProfile(png, background, rect);
  const rows = rowProfile(png, background, rect);
  console.log(`empty column runs ≥24px: ${JSON.stringify(gaps(cols))}`);
  console.log(`empty row runs ≥24px: ${JSON.stringify(gaps(rows, 12))}`);
  // A rough "is anything drawn" measure: how much of the window is not its background.
  const inked = cols.reduce((n, p) => n + p.n, 0) / Math.max(1, cols.length);
  console.log(`average drawn rows per column: ${inked.toFixed(1)}`);
}
