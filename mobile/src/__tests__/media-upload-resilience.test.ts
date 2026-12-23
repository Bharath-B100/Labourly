import { uploadImageFile } from '../api/media';
import { multipartUploadWithAuth } from '../api/multipartUpload';

jest.mock('../api/multipartUpload', () => ({
  multipartUploadWithAuth: jest.fn(),
}));

describe('uploadImageFile error reporting and 100% completion guard', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  test('never calls onProgress(100) and surfaces clear reason on HTTP 502 / 413 / 403 / 0', async () => {
    const cases: { status: number; body: string; expected: RegExp }[] = [
      { status: 0, body: '', expected: /CORS|network/i },
      { status: 403, body: '{}', expected: /permission|403/i },
      { status: 413, body: '{}', expected: /5 MB|too large/i },
      {
        status: 502,
        body: JSON.stringify({
          detail: 'Media storage rejected the upload (HTTP 403).',
        }),
        expected: /HTTP 403/,
      },
      { status: 502, body: '<html>Bad Gateway</html>', expected: /502/ },
    ];

    for (const c of cases) {
      const progress: number[] = [];
      jest.mocked(multipartUploadWithAuth).mockResolvedValueOnce({
        status: c.status,
        responseText: c.body,
      });

      await expect(
        uploadImageFile({
          uri: 'blob:test',
          fileName: 'site.jpg',
          mimeType: 'image/jpeg',
          fileSize: 1024,
          entityType: 'CHAT_IMAGE',
          onProgress: (pct) => progress.push(pct),
        }),
      ).rejects.toThrow(c.expected);
      expect(progress).not.toContain(100);
    }
  });

  test('rejects unreadable or incomplete 200 responses without reaching 100%', async () => {
    const progress: number[] = [];
    jest.mocked(multipartUploadWithAuth).mockResolvedValueOnce({
      status: 201,
      responseText: 'not-json',
    });

    await expect(
      uploadImageFile({
        uri: 'blob:test',
        fileName: 'site.png',
        mimeType: 'image/png',
        fileSize: 1024,
        entityType: 'CHAT_IMAGE',
        onProgress: (pct) => progress.push(pct),
      }),
    ).rejects.toThrow(/unreadable/i);
    expect(progress).not.toContain(100);

    const progress2: number[] = [];
    jest.mocked(multipartUploadWithAuth).mockResolvedValueOnce({
      status: 201,
      responseText: JSON.stringify({ id: 'abc' }),
    });
    await expect(
      uploadImageFile({
        uri: 'blob:test',
        fileName: 'site.png',
        mimeType: 'image/png',
        fileSize: 1024,
        entityType: 'CHAT_IMAGE',
        onProgress: (pct) => progress2.push(pct),
      }),
    ).rejects.toThrow(/valid photo URL/i);
    expect(progress2).not.toContain(100);
  });

  test('calls onProgress(100) only after valid JSON asset response', async () => {
    const progress: number[] = [];
    const asset = {
      id: 'asset-1',
      ownerId: 'u-1',
      entityType: 'CHAT_IMAGE' as const,
      contentType: 'image/jpeg',
      fileSize: 2048,
      url: '/api/v1/media/asset-1',
      createdAt: '2026-12-22T00:00:00Z',
    };
    jest.mocked(multipartUploadWithAuth).mockResolvedValueOnce({
      status: 201,
      responseText: JSON.stringify(asset),
    });

    const out = await uploadImageFile({
      uri: 'blob:test',
      fileName: 'site.jpg',
      mimeType: 'image/jpeg',
      fileSize: 2048,
      entityType: 'CHAT_IMAGE',
      onProgress: (pct) => progress.push(pct),
    });

    expect(out).toEqual(asset);
    expect(progress).toContain(100);
  });
});
