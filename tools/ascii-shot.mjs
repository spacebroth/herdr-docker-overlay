// A coarse text picture of a shot: enough to see where the blocks are when the image itself
// cannot be opened. Each cell is the brightest pixel in its block.
//   node tools/ascii-shot.mjs /tmp/shot.png [cols] [rows]
import { readPng } from "./shot-report.mjs";

const [, , file, colsArg, rowsArg] = process.argv;
const cols = Number(colsArg) || 110, rows = Number(rowsArg) || 50;
const png = readPng(file);
const cw = png.width / cols, ch = png.height / rows;
const ramp = " .:-=+*#%@";
let out = "";
for (let ry = 0; ry < rows; ry++) {
  let line = "";
  for (let rx = 0; rx < cols; rx++) {
    let best = 0;
    for (let y = Math.min(png.height - 1, Math.floor(ry * ch)); y < Math.min(png.height, Math.floor((ry + 1) * ch)); y += 2) {
      for (let x = Math.min(png.width - 1, Math.floor(rx * cw)); x < Math.min(png.width, Math.floor((rx + 1) * cw)); x += 2) {
        const [r, g, b] = png.rgb(x, y);
        const lum = (r * 0.3 + g * 0.6 + b * 0.1) / 255;
        if (lum > best) best = lum;
      }
    }
    line += ramp[Math.min(ramp.length - 1, Math.round(best * (ramp.length - 1)))];
  }
  out += `${String(ry).padStart(2)}|${line}\n`;
}
console.log(`${file} ${String(png.width)}×${String(png.height)}`);
console.log(out);
