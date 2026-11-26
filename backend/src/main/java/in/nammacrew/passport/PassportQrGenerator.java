package in.nammacrew.passport;

import java.nio.charset.StandardCharsets;

/**
 * Dependency-free ISO/IEC 18004 QR Code Model 2 generator (Byte mode, Error Correction Level L,
 * Versions 1-6 supporting URLs up to 134 UTF-8 bytes) producing both module matrices for mobile
 * rendering and clean SVG markup for printable Work Passport certificates.
 */
public final class PassportQrGenerator {

  private static final int[] VERSION_BYTE_CAP = {0, 17, 32, 53, 78, 106, 134};
  private static final int[] VERSION_TOTAL_CW = {0, 26, 44, 70, 100, 134, 172};
  private static final int[] VERSION_EC_CW = {0, 7, 10, 15, 20, 26, 36};
  private static final int[] ALIGNMENT_POS = {0, 0, 18, 22, 26, 30, 34};

  private static final int[] GF_EXP = new int[512];
  private static final int[] GF_LOG = new int[256];

  static {
    int x = 1;
    for (int i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if ((x & 0x100) != 0) x ^= 0x11d;
    }
    for (int i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  }

  private PassportQrGenerator() {}

  public static int[][] generateMatrix(String content) {
    byte[] data =
        (content == null ? "https://labourly.in" : content).getBytes(StandardCharsets.UTF_8);
    int version = 1;
    while (version < VERSION_BYTE_CAP.length && data.length > VERSION_BYTE_CAP[version]) {
      version++;
    }
    if (version >= VERSION_BYTE_CAP.length) {
      throw new IllegalArgumentException("QR URL exceeds maximum byte capacity.");
    }

    int size = 17 + 4 * version;
    int totalCw = VERSION_TOTAL_CW[version];
    int ecCw = VERSION_EC_CW[version];
    int dataCw = totalCw - ecCw;

    int[] codewords = encodeDataCodewords(data, dataCw, ecCw);
    boolean[][] modules = new boolean[size][size];
    boolean[][] reserved = new boolean[size][size];

    placeFinder(modules, reserved, 0, 0);
    placeFinder(modules, reserved, size - 7, 0);
    placeFinder(modules, reserved, 0, size - 7);
    placeSeparators(reserved, size);
    if (version >= 2) {
      placeAlignment(modules, reserved, ALIGNMENT_POS[version], ALIGNMENT_POS[version]);
    }
    placeTimingAndDark(modules, reserved, size, version);
    reserveFormatAreas(reserved, size);
    placeDataBits(modules, reserved, codewords, size);

    int mask = 0; // clean checker mask (r + c) % 2 == 0
    for (int r = 0; r < size; r++) {
      for (int c = 0; c < size; c++) {
        if (!reserved[r][c] && ((r + c) % 2 == 0)) {
          modules[r][c] = !modules[r][c];
        }
      }
    }
    writeFormatInfo(modules, size, mask);

    int[][] out = new int[size][size];
    for (int r = 0; r < size; r++) {
      for (int c = 0; c < size; c++) {
        out[r][c] = modules[r][c] ? 1 : 0;
      }
    }
    return out;
  }

  public static String toSvg(int[][] matrix, int modulePx) {
    int n = matrix.length;
    int quiet = 4;
    int full = (n + 2 * quiet) * modulePx;
    StringBuilder sb = new StringBuilder(1024);
    sb.append("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"")
        .append(full)
        .append("\" height=\"")
        .append(full)
        .append("\" viewBox=\"0 0 ")
        .append(full)
        .append(' ')
        .append(full)
        .append("\"><rect width=\"100%\" height=\"100%\" fill=\"#ffffff\"/>");
    for (int r = 0; r < n; r++) {
      for (int c = 0; c < n; c++) {
        if (matrix[r][c] == 1) {
          sb.append("<rect x=\"")
              .append((c + quiet) * modulePx)
              .append("\" y=\"")
              .append((r + quiet) * modulePx)
              .append("\" width=\"")
              .append(modulePx)
              .append("\" height=\"")
              .append(modulePx)
              .append("\" fill=\"#202326\"/>");
        }
      }
    }
    sb.append("</svg>");
    return sb.toString();
  }

  private static int[] encodeDataCodewords(byte[] data, int dataCw, int ecCw) {
    int[] bits = new int[dataCw * 8];
    int idx = 0;
    idx = pushBits(bits, idx, 0b0100, 4); // Byte mode
    idx = pushBits(bits, idx, data.length, 8);
    for (byte b : data) {
      idx = pushBits(bits, idx, b & 0xFF, 8);
    }
    int terminator = Math.min(4, dataCw * 8 - idx);
    idx = pushBits(bits, idx, 0, terminator);
    while (idx % 8 != 0) bits[idx++] = 0;

    int[] full = new int[dataCw + ecCw];
    int cwIdx = 0;
    for (int i = 0; i < idx; i += 8) {
      int v = 0;
      for (int j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      full[cwIdx++] = v;
    }
    boolean toggle = true;
    while (cwIdx < dataCw) {
      full[cwIdx++] = toggle ? 0xEC : 0x11;
      toggle = !toggle;
    }
    int[] ec = computeReedSolomon(full, dataCw, ecCw);
    System.arraycopy(ec, 0, full, dataCw, ecCw);
    return full;
  }

  private static int pushBits(int[] bits, int pos, int val, int len) {
    for (int i = len - 1; i >= 0; i--) {
      if (pos < bits.length) bits[pos++] = (val >> i) & 1;
    }
    return pos;
  }

  private static int[] computeReedSolomon(int[] msg, int dataLen, int ecLen) {
    int[] gen = {1};
    for (int i = 0; i < ecLen; i++) {
      int[] next = new int[gen.length + 1];
      int root = GF_EXP[i];
      for (int j = 0; j < gen.length; j++) {
        next[j] ^= gen[j];
        next[j + 1] ^= gfMul(gen[j], root);
      }
      gen = next;
    }
    int[] rem = new int[dataLen + ecLen];
    System.arraycopy(msg, 0, rem, 0, dataLen);
    for (int i = 0; i < dataLen; i++) {
      int factor = rem[i];
      if (factor != 0) {
        for (int j = 0; j < gen.length; j++) {
          rem[i + j] ^= gfMul(gen[j], factor);
        }
      }
    }
    int[] ec = new int[ecLen];
    System.arraycopy(rem, dataLen, ec, 0, ecLen);
    return ec;
  }

  private static int gfMul(int a, int b) {
    if (a == 0 || b == 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  private static void placeFinder(boolean[][] m, boolean[][] res, int top, int left) {
    for (int r = 0; r < 7; r++) {
      for (int c = 0; c < 7; c++) {
        boolean border = r == 0 || r == 6 || c == 0 || c == 6;
        boolean center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        m[top + r][left + c] = border || center;
        res[top + r][left + c] = true;
      }
    }
  }

  private static void placeSeparators(boolean[][] res, int size) {
    for (int i = 0; i < 8; i++) {
      res[7][i] = true;
      res[i][7] = true;
      res[size - 8][i] = true;
      res[size - 1 - i][7] = true;
      res[i][size - 8] = true;
      res[7][size - 1 - i] = true;
    }
  }

  private static void placeAlignment(boolean[][] m, boolean[][] res, int cr, int cc) {
    for (int r = -2; r <= 2; r++) {
      for (int c = -2; c <= 2; c++) {
        m[cr + r][cc + c] = Math.abs(r) == 2 || Math.abs(c) == 2 || (r == 0 && c == 0);
        res[cr + r][cc + c] = true;
      }
    }
  }

  private static void placeTimingAndDark(boolean[][] m, boolean[][] res, int size, int version) {
    for (int i = 8; i < size - 8; i++) {
      boolean bit = (i % 2 == 0);
      if (!res[6][i]) {
        m[6][i] = bit;
        res[6][i] = true;
      }
      if (!res[i][6]) {
        m[i][6] = bit;
        res[i][6] = true;
      }
    }
    m[4 * version + 9][8] = true;
    res[4 * version + 9][8] = true;
  }

  private static void reserveFormatAreas(boolean[][] res, int size) {
    for (int i = 0; i <= 8; i++) {
      res[8][i] = true;
      res[i][8] = true;
    }
    for (int i = 0; i < 7; i++) res[size - 1 - i][8] = true;
    for (int i = 0; i < 8; i++) res[8][size - 8 + i] = true;
  }

  private static void placeDataBits(boolean[][] m, boolean[][] res, int[] codewords, int size) {
    int totalBits = codewords.length * 8;
    int bitIdx = 0;
    boolean upward = true;
    for (int col = size - 1; col >= 1; col -= 2) {
      if (col == 6) col--;
      for (int step = 0; step < size; step++) {
        int r = upward ? (size - 1 - step) : step;
        for (int dx = 0; dx < 2; dx++) {
          int c = col - dx;
          if (!res[r][c]) {
            boolean bit =
                bitIdx < totalBits && (((codewords[bitIdx / 8] >> (7 - (bitIdx % 8))) & 1) == 1);
            m[r][c] = bit;
            bitIdx++;
          }
        }
      }
      upward = !upward;
    }
  }

  private static void writeFormatInfo(boolean[][] m, int size, int mask) {
    // ECC Level L (01) + 3-bit mask -> 5 data bits, BCH(15,5), XOR 101010000010010
    int data = (0b01 << 3) | (mask & 0b111);
    int rem = data << 10;
    for (int i = 4; i >= 0; i--) {
      if (((rem >> (i + 10)) & 1) != 0) {
        rem ^= (0b10100110111 << i);
      }
    }
    int bits = ((data << 10) | rem) ^ 0b101010000010010;
    for (int i = 0; i <= 5; i++) m[8][i] = ((bits >> i) & 1) == 1;
    m[8][7] = ((bits >> 6) & 1) == 1;
    m[8][8] = ((bits >> 7) & 1) == 1;
    m[7][8] = ((bits >> 8) & 1) == 1;
    for (int i = 9; i < 15; i++) m[14 - i][8] = ((bits >> i) & 1) == 1;

    for (int i = 0; i < 8; i++) m[8][size - 1 - i] = ((bits >> i) & 1) == 1;
    for (int i = 8; i < 15; i++) m[size - 15 + i][8] = ((bits >> i) & 1) == 1;
  }
}
