// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The C interface of the module: opens a RAW, hands out its metadata and its unpacked mosaic, and nothing else.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <memory>

#include <emscripten/em_js.h>
#include <emscripten/emscripten.h>

#include "libraw/libraw.h"

// The file stays in the caller's memory; LibRaw reads it piece by piece from Module.source.
EM_JS(void, copy_source, (int offset, void *target, int length), {
  HEAPU8.set(Module['source'].subarray(offset, offset + length), target);
});

namespace {

// The order is the contract with ERROR_CODES in src/raw/decoder/module.ts.
enum Result { OK, NOT_RAW, UNSUPPORTED_CAMERA, DAMAGED, OUT_OF_MEMORY };

constexpr int WINDOW_BYTES = 1 << 16;
constexpr int NUMBER_CHARS = 24;
constexpr int XTRANS_FILTERS = 9;
constexpr int XTRANS_SIZE = 6;
constexpr int BAYER_MIN_FILTERS = 1000;
constexpr int BAYER_SIZE = 2;
constexpr int LIGHT_SOURCES = 256;
constexpr int MAX_METADATA = 2048;
constexpr int MAX_RAW_MB = 512;
constexpr float NO_EXPOSURE_BIAS = -999.f;
constexpr unsigned NO_DYNAMIC_RANGE = 0xffff;

/** Reads the caller's bytes; small reads go through a window so that a byte costs no call into JavaScript. */
class SourceStream : public LibRaw_abstract_datastream {
public:
  explicit SourceStream(int length) : length_(length) {}

  int valid() override { return 1; }
  INT64 size() override { return length_; }
  INT64 tell() override { return position_; }
  int eof() override { return position_ >= length_; }

  int seek(INT64 offset, int whence) override {
    const INT64 base = whence == SEEK_CUR ? position_ : whence == SEEK_END ? length_ : 0;
    position_ = int(std::clamp<INT64>(base + offset, 0, length_));
    return 0;
  }

  int read(void *target, size_t size, size_t count) override {
    if (size == 0) return 0;
    const int wanted = int(std::min<uint64_t>(uint64_t(size) * count, length_ - position_));
    if (wanted > WINDOW_BYTES) {
      copy_source(position_, target, wanted);
    } else if (wanted > 0) {
      fill(wanted);
      memcpy(target, window_ + (position_ - windowStart_), wanted);
    }
    position_ += wanted;
    return int((wanted + size - 1) / size);
  }

  int get_char() override {
    if (eof()) return -1;
    fill(1);
    return window_[position_++ - windowStart_];
  }

  char *gets(char *line, int capacity) override {
    if (capacity < 1 || eof()) return nullptr;
    int used = 0;
    while (used < capacity - 1 && !eof()) {
      const char next = char(get_char());
      line[used++] = next;
      if (next == '\n') break;
    }
    line[used] = 0;
    return line;
  }

  int scanf_one(const char *format, void *value) override {
    char text[NUMBER_CHARS + 1] = {};
    const int start = position_;
    read(text, 1, NUMBER_CHARS);
    const int found = sscanf(text, format, value);
    const int skipped = int(strspn(text, " \t\r\n"));
    position_ = found > 0 ? std::min(length_, start + skipped + int(strcspn(text + skipped, " \t\r\n"))) : start;
    return found;
  }

private:
  void fill(int wanted) {
    if (position_ >= windowStart_ && position_ + wanted <= windowStart_ + windowLength_) return;
    windowStart_ = position_;
    windowLength_ = std::min(WINDOW_BYTES, length_ - position_);
    copy_source(windowStart_, window_, windowLength_);
  }

  int length_;
  int position_ = 0;
  int windowStart_ = 0;
  int windowLength_ = 0;
  unsigned char window_[WINDOW_BYTES];
};

class Decoder : public LibRaw {
public:
  Decoder() {
    imgdata.rawparams.max_raw_memory_mb = MAX_RAW_MB;
    set_dataerror_handler([](void *damaged, const char *, INT64) { *static_cast<bool *>(damaged) = true; }, &damaged);
    // Right after this hook LibRaw moves crop and margins to the next repeat of the pattern; keep the file's own.
    callbacks.post_identify_cb = [](void *self) {
      auto *decoder = static_cast<Decoder *>(static_cast<LibRaw *>(self));
      decoder->fileSizes = decoder->imgdata.sizes;
    };
  }

  bool damaged = false;
  libraw_image_sizes_t fileSizes = {};
  double metadata[MAX_METADATA];
};

std::unique_ptr<Decoder> decoder;

Result resultOf(int code) {
  switch (code) {
    case LIBRAW_SUCCESS: return OK;
    case LIBRAW_FILE_UNSUPPORTED: return NOT_RAW;
    case LIBRAW_UNSUFFICIENT_MEMORY:
    case LIBRAW_TOO_BIG:
    case LIBRAW_MEMPOOL_OVERFLOW: return OUT_OF_MEMORY;
    default: return DAMAGED;
  }
}

/** The side of the repeating colour pattern, 0 for a sensor without one. */
int patternSize(const LibRaw &raw) {
  const unsigned filters = raw.imgdata.idata.filters;
  return filters == XTRANS_FILTERS ? XTRANS_SIZE : filters > BAYER_MIN_FILTERS ? BAYER_SIZE : 0;
}

/** Whether the file has one plane of values with a red, green and blue pattern whose black levels repeat with it. */
bool isMosaic(const LibRaw &raw) {
  const int size = patternSize(raw);
  const unsigned *repeat = raw.imgdata.color.cblack + 4;
  const bool blackFits = repeat[0] == 0 || repeat[1] == 0 || (size > 0 && size % repeat[0] == 0 && size % repeat[1] == 0);
  const bool redGreenBlue = raw.imgdata.idata.colors == 3;
  return size > 0 && redGreenBlue && blackFits && raw.imgdata.rawdata.raw_image != nullptr && raw.imgdata.sizes.raw_pitch == raw.imgdata.sizes.raw_width * sizeof(ushort);
}

/** Writes the metadata as numbers in the order MetadataReader in src/raw/decoder/module.ts reads them. */
void writeMetadata(Decoder &raw) {
  double *out = raw.metadata;
  const auto &sizes = raw.imgdata.sizes;
  const auto &color = raw.imgdata.color;
  const auto &crop = raw.fileSizes.raw_inset_crops[0];
  const auto &fuji = raw.imgdata.makernotes.fuji;
  const auto put = [&out](double value) { *out++ = value; };

  for (const int value : {sizes.raw_width, sizes.raw_height}) put(value);
  for (const int value : {sizes.left_margin, sizes.top_margin, sizes.width, sizes.height}) put(value);
  // An origin the file does not state is 0xffff, so it lies outside as well.
  const bool hasCrop = crop.cwidth > 0 && crop.cheight > 0 && crop.cleft + crop.cwidth <= sizes.raw_width && crop.ctop + crop.cheight <= sizes.raw_height;
  put(hasCrop ? crop.cleft : sizes.left_margin);
  put(hasCrop ? crop.ctop : sizes.top_margin);
  put(hasCrop ? crop.cwidth : sizes.width);
  put(hasCrop ? crop.cheight : sizes.height);

  // LibRaw counts colours from the visible area and black levels from the file's margins; the mosaic starts at the sensor's first pixel.
  const int size = patternSize(raw);
  const auto shift = [size](int margin) { return size - margin % size; };
  const auto colorAt = [&](int i) { return raw.COLOR(i / size + shift(sizes.top_margin), i % size + shift(sizes.left_margin)); };
  const auto blackAt = [&](int i) {
    const unsigned *repeat = color.cblack + 4;
    if (repeat[0] == 0 || repeat[1] == 0) return 0u;
    const unsigned row = i / size + shift(raw.fileSizes.top_margin);
    const unsigned column = i % size + shift(raw.fileSizes.left_margin);
    return color.cblack[6 + row % repeat[0] * repeat[1] + column % repeat[1]];
  };
  put(size);
  for (int i = 0; i < size * size; i++) put(colorAt(i));
  for (int i = 0; i < size * size; i++) put(color.black + color.cblack[colorAt(i)] + blackAt(i));
  put(color.maximum);

  for (int c = 0; c < 3; c++) put(color.cam_mul[c]);
  for (int c = 0; c < 3; c++)
    for (int xyz = 0; xyz < 3; xyz++) put(color.cam_xyz[c][xyz]);
  put(fuji.ExpoMidPointShift == NO_EXPOSURE_BIAS ? NAN : fuji.ExpoMidPointShift);
  const unsigned range = fuji.DevelopmentDynamicRange != NO_DYNAMIC_RANGE ? fuji.DevelopmentDynamicRange : fuji.AutoDynamicRange;
  put(range == NO_DYNAMIC_RANGE ? NAN : range);

  double *presets = out++;
  *presets = 0;
  for (int source = 0; source < LIGHT_SOURCES; source++) {
    const int *coefficients = color.WB_Coeffs[source];
    if (coefficients[0] <= 0) continue;
    put(source);
    for (int c = 0; c < 3; c++) put(coefficients[c]);
    ++*presets;
  }
}

}  // namespace

extern "C" {

/** Frees everything the last raw_open holds. */
EMSCRIPTEN_KEEPALIVE void raw_close() { decoder.reset(); }

/** Opens and unpacks the file of the given length in Module.source; on an error nothing stays open. */
EMSCRIPTEN_KEEPALIVE int raw_open(int length) {
  raw_close();
  decoder.reset(new (std::nothrow) Decoder);
  std::unique_ptr<SourceStream> source(new (std::nothrow) SourceStream(length));
  if (!decoder || !source) {
    raw_close();
    return OUT_OF_MEMORY;
  }
  Result result = resultOf(decoder->open_datastream(source.get()));
  if (result == OK) result = resultOf(decoder->unpack());
  if (result == OK && decoder->damaged) result = DAMAGED;
  if (result == OK && !isMosaic(*decoder)) result = UNSUPPORTED_CAMERA;
  if (result == OK) writeMetadata(*decoder);
  if (result != OK) raw_close();
  return result;
}

EMSCRIPTEN_KEEPALIVE const double *raw_metadata() { return decoder->metadata; }
EMSCRIPTEN_KEEPALIVE const char *raw_make() { return decoder->imgdata.idata.make; }
EMSCRIPTEN_KEEPALIVE const char *raw_model() { return decoder->imgdata.idata.model; }
EMSCRIPTEN_KEEPALIVE const unsigned short *raw_mosaic() { return decoder->imgdata.rawdata.raw_image; }
}
