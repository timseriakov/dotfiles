import { createRequire } from "node:module";
import { randomInt } from "node:crypto";
import { deflateSync } from "node:zlib";

// Kitty's row/column diacritics, up to Tuigram's 40 × 20 cell bubble limit.
const marks = String.fromCodePoint(
  0x305,
  0x30d,
  0x30e,
  0x310,
  0x312,
  0x33d,
  0x33e,
  0x33f,
  0x346,
  0x34a,
  0x34b,
  0x34c,
  0x350,
  0x351,
  0x352,
  0x357,
  0x35b,
  0x363,
  0x364,
  0x365,
  0x366,
  0x367,
  0x368,
  0x369,
  0x36a,
  0x36b,
  0x36c,
  0x36d,
  0x36e,
  0x36f,
  0x483,
  0x484,
  0x485,
  0x486,
  0x487,
  0x592,
  0x593,
  0x594,
  0x595,
  0x597,
);
const wrap = (cmd) => `\x1bPtmux;\x1b\x1b_G${cmd}\x1b\x1b\\\x1b\\`;
let nextId = randomInt(1, 0x1000000);

function upload(image, id, cols, rows) {
  const { data, width, height } = image.raw();
  const pixels = deflateSync(data, { level: 1 }).toString("base64");
  let header = `a=T,U=1,C=1,f=32,o=z,i=${id},s=${width},v=${height},c=${cols},r=${rows},`;
  let output = "";
  for (let i = 0; i < pixels.length; i += 4096) {
    const more = i + 4096 < pixels.length ? 1 : 0;
    output += wrap(`${header}q=2,m=${more};${pixels.slice(i, i + 4096)}`);
    header = "";
  }
  return Buffer.from(output);
}

// Only the relaunched child loads OpenTUI with Node FFI enabled.
if (
  process.env.TUIGRAM_RELAUNCHED === "1" &&
  process.argv[1]?.endsWith("/bin/tuigram.js")
) {
  const { ImageRenderable, RGBA } = await import(
    createRequire(process.argv[1]).resolve("@opentui/core")
  );
  const original = ImageRenderable.prototype.renderSelf;
  const placements = new WeakMap();
  ImageRenderable.prototype.renderSelf = function (buffer) {
    const { image } = this;
    const session = this._ctx.nativeSession;
    if (!image || this.protocol !== "auto" || !session?.write)
      return original.call(this, buffer);
    const { width, height } = this.getFittedSize(
      this._paintWidth,
      this._paintHeight,
    );
    if (!width || !height || width > marks.length || height > marks.length)
      return original.call(this, buffer);

    let prev = placements.get(this);
    if (!prev) {
      prev = {
        remove() {
          if (this.id && !session.disposed && !session.error) {
            session.write(Buffer.from(wrap(`a=d,d=I,i=${this.id},q=2`)));
          }
        },
      };
      placements.set(this, prev);
      this.once("destroyed", () => prev.remove());
    }
    if (
      prev.image !== image ||
      prev.width !== width ||
      prev.height !== height
    ) {
      const id = nextId;
      nextId = (id % 0xffffff) + 1;
      const bytes = upload(image, id, width, height);
      if (bytes.length > session.maxAtomicWriteBytes)
        return original.call(this, buffer);
      if (!session.write(bytes)) {
        session.idle().then(
          () => !this.isDestroyed && this.requestRender(),
          () => {},
        );
        return original.call(this, buffer);
      }
      prev.remove();
      const lines = Array.from({ length: height }, (_, row) => {
        let line = "";
        for (let col = 0; col < width; col++)
          line += `\u{10eeee}${marks[row]}${marks[col]}`;
        return line;
      });
      Object.assign(prev, {
        id,
        image,
        width,
        height,
        lines,
        color: RGBA.fromInts(id >> 16, (id >> 8) & 255, id & 255),
      });
    }
    // Only the upload bypasses tmux. The cells scroll and clip like ordinary text.
    const x = this._screenX + Math.floor((this._paintWidth - width) / 2);
    const y = this._screenY + Math.floor((this._paintHeight - height) / 2);
    prev.lines.forEach((line, row) =>
      buffer.drawText(line, x, y + row, prev.color),
    );
  };
}
