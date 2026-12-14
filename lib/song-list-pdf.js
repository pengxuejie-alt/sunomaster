import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 32;
const MARGIN_TOP = 40;
const MARGIN_BOTTOM = 42;
const FONT_CANDIDATES = [
  path.join(HERE, "fonts", "simhei.ttf"),
  "C:\\Windows\\Fonts\\simhei.ttf",
  "C:\\Windows\\Fonts\\simfang.ttf",
];
const COLUMNS = [
  { key: "index", title: "序号", width: 32 },
  { key: "name", title: "歌曲名称", width: 120 },
  { key: "lyricist", title: "词作者", width: 70 },
  { key: "composer", title: "曲作者", width: 70 },
  { key: "lyricsRight", title: "词权利", width: 52 },
  { key: "tuneRight", title: "曲权利", width: 52 },
  { key: "performerRight", title: "表演者权", width: 64 },
  { key: "tapeRight", title: "录音制品权", width: 71 },
];
const TEXT = rgb(0.12, 0.12, 0.12);
const LINE = rgb(0.75, 0.75, 0.75);
const HEADER = rgb(0.94, 0.94, 0.94);

function fontFile() {
  const found = FONT_CANDIDATES.find((item) => fs.existsSync(item));
  if (!found) throw new Error("这台电脑没有中文字体，清单排不出来");
  return found;
}

function glyphs(font, text) {
  let out = "";
  for (const ch of String(text || "").replace(/[\r\n\t]+/g, " ")) {
    if (ch === " ") {
      out += out.endsWith(" ") ? "" : " ";
      continue;
    }
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += " ";
    }
  }
  return out.trim();
}

function wrap(font, text, size, width) {
  const value = glyphs(font, text);
  if (!value) return [""];
  const lines = [];
  let line = "";
  for (const ch of value) {
    const next = line + ch;
    if (line && font.widthOfTextAtSize(next, size) > width) {
      lines.push(line);
      line = ch === " " ? "" : ch;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function rowHeight(lines, size) {
  return Math.max(size + 8, lines.reduce((max, item) => Math.max(max, item.length), 1) * (size + 2) + 8);
}

function cellLines(font, row, size) {
  return COLUMNS.map((column) => wrap(font, row[column.key], size, column.width - 6));
}

function drawRow(page, font, lines, yTop, size, fill) {
  const height = rowHeight(lines, size);
  let x = MARGIN_X;
  COLUMNS.forEach((column, index) => {
    if (fill) {
      page.drawRectangle({
        x,
        y: yTop - height,
        width: column.width,
        height,
        color: fill,
      });
    }
    page.drawRectangle({
      x,
      y: yTop - height,
      width: column.width,
      height,
      borderColor: LINE,
      borderWidth: 0.4,
    });
    const content = lines[index];
    content.forEach((line, lineIndex) => {
      page.drawText(line, {
        x: x + 3,
        y: yTop - 4 - size - lineIndex * (size + 2),
        size,
        font,
        color: TEXT,
      });
    });
    x += column.width;
  });
  return height;
}

export async function songListPdf(rows) {
  const source = Array.isArray(rows) ? rows : [];
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(fs.readFileSync(fontFile()), { subset: true });
  const size = 8;
  let page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN_TOP;

  const title = "授权作品及授权权利清单";
  const titleSize = 16;
  page.drawText(title, {
    x: (PAGE_WIDTH - font.widthOfTextAtSize(title, titleSize)) / 2,
    y: y - titleSize,
    size: titleSize,
    font,
    color: TEXT,
  });
  y -= titleSize + 16;
  const caption = "本清单为《授权书》附件";
  page.drawText(caption, {
    x: (PAGE_WIDTH - font.widthOfTextAtSize(caption, 10)) / 2,
    y: y - 10,
    size: 10,
    font,
    color: TEXT,
  });
  y -= 28;

  const header = cellLines(font, Object.fromEntries(COLUMNS.map((column) => [column.key, column.title])), size);
  const paintHeader = () => {
    y -= drawRow(page, font, header, y, size, HEADER);
  };
  paintHeader();

  source.forEach((row, index) => {
    const lines = cellLines(font, {
      index: String(index + 1),
      name: row.name,
      lyricist: row.lyricist,
      composer: row.composer,
      lyricsRight: row.lyricsRight,
      tuneRight: row.tuneRight,
      performerRight: row.performerRight,
      tapeRight: row.tapeRight,
    }, size);
    const height = rowHeight(lines, size);
    if (y - height < MARGIN_BOTTOM) {
      page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN_TOP;
      paintHeader();
    }
    y -= drawRow(page, font, lines, y, size);
  });

  const pages = pdf.getPages();
  pages.forEach((item, index) => {
    const label = `${index + 1} / ${pages.length}`;
    item.drawText(label, {
      x: (PAGE_WIDTH - font.widthOfTextAtSize(label, size)) / 2,
      y: 18,
      size,
      font,
      color: TEXT,
    });
  });
  return Buffer.from(await pdf.save());
}

export async function appendPdfs(buffers) {
  const parts = buffers.filter((item) => item?.length);
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  try {
    const merged = await PDFDocument.create();
    for (const part of parts) {
      const doc = await PDFDocument.load(part);
      const copied = await merged.copyPages(doc, doc.getPageIndices());
      copied.forEach((page) => merged.addPage(page));
    }
    return Buffer.from(await merged.save());
  } catch {
    return parts[0];
  }
}
