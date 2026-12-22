import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  uploadImageFile,
  validateImageUploadInput,
  type MediaAssetView,
  type MediaEntityType,
} from '../api/media';

interface PickerAsset {
  uri: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
}

interface NativeExponentImagePicker {
  launchImageLibraryAsync: (options: Record<string, unknown>) => Promise<{
    canceled?: boolean;
    assets?: PickerAsset[];
  }>;
}

interface NativeLabourlyImagePicker {
  pickImage: () => Promise<{
    cancelled?: boolean;
    uri?: string;
    fileName?: string;
    mimeType?: string;
    fileSize?: number;
  }>;
}

/**
 * Picks a validated JPEG/PNG/WebP photo from the device gallery (via LabourlyImagePicker
 * native Android module, ExponentImagePicker when present, or HTML file input on web)
 * and uploads it directly to POST /api/v1/media/upload.
 */
export async function pickAndUploadPhoto(params: {
  entityType: MediaEntityType;
  entityId?: string;
  onProgress?: (percent: number) => void;
}): Promise<MediaAssetView | null> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/jpeg,image/png,image/webp';
      input.style.display = 'none';
      document.body?.appendChild(input);
      let settled = false;
      let fileSelected = false;
      let cancelTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = (cb: () => void) => {
        if (settled) return;
        settled = true;
        if (cancelTimer !== null) clearTimeout(cancelTimer);
        if (typeof window !== 'undefined') {
          window.removeEventListener('focus', handleWindowFocus);
        }
        input.removeEventListener('cancel', handleCancel);
        if (input.parentNode) {
          input.parentNode.removeChild(input);
        }
        cb();
      };

      const handleCancel = () => {
        if (fileSelected || (input.files && input.files.length > 0)) return;
        finish(() => resolve(null));
      };
      const handleWindowFocus = () => {
        // Browsers without HTMLInputElement `cancel` event refocus window on dialog close.
        cancelTimer = setTimeout(() => {
          if (fileSelected || (input.files && input.files.length > 0)) return;
          finish(() => resolve(null));
        }, 1200);
      };

      input.addEventListener('cancel', handleCancel, { once: true });
      if (typeof window !== 'undefined') {
        window.addEventListener('focus', handleWindowFocus, { once: true });
      }

      input.onchange = async () => {
        if (cancelTimer !== null) {
          clearTimeout(cancelTimer);
          cancelTimer = null;
        }
        const file = input.files?.[0];
        if (!file) {
          finish(() => resolve(null));
          return;
        }
        fileSelected = true;
        try {
          const normalizedMime = validateImageUploadInput({
            mimeType: file.type,
            fileName: file.name,
            fileSize: file.size,
          });
          const objectUrl = URL.createObjectURL(file);
          try {
            const uploaded = await uploadImageFile({
              uri: objectUrl,
              file,
              fileName: file.name,
              mimeType: normalizedMime,
              fileSize: file.size,
              entityType: params.entityType,
              entityId: params.entityId,
              onProgress: params.onProgress,
            });
            finish(() => resolve(uploaded));
          } finally {
            URL.revokeObjectURL(objectUrl);
          }
        } catch (err) {
          finish(() => reject(err));
        }
      };
      try {
        input.click();
      } catch (err) {
        finish(() =>
          reject(
            err instanceof Error
              ? err
              : new Error('Unable to open the file picker. Please try again.'),
          ),
        );
      }
    });
  }

  const exponentPicker = requireOptionalNativeModule<NativeExponentImagePicker>(
    'ExponentImagePicker',
  );
  if (
    exponentPicker &&
    typeof exponentPicker.launchImageLibraryAsync === 'function'
  ) {
    const result = await exponentPicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
      allowsEditing: true,
    });
    if (result?.canceled || !result?.assets?.length) {
      return null;
    }
    const chosen = result.assets[0];
    if (!chosen) return null;
    const mime = validateImageUploadInput({
      mimeType: chosen.mimeType ?? 'image/jpeg',
      fileName: chosen.fileName,
      fileSize: chosen.fileSize,
    });
    return uploadImageFile({
      uri: chosen.uri,
      fileName: chosen.fileName,
      mimeType: mime,
      fileSize: chosen.fileSize,
      entityType: params.entityType,
      entityId: params.entityId,
      onProgress: params.onProgress,
    });
  }

  const labourlyPicker = requireOptionalNativeModule<NativeLabourlyImagePicker>(
    'LabourlyImagePicker',
  );
  if (labourlyPicker && typeof labourlyPicker.pickImage === 'function') {
    const picked = await labourlyPicker.pickImage();
    if (picked?.cancelled || !picked?.uri) {
      return null;
    }
    const mime = validateImageUploadInput({
      mimeType: picked.mimeType ?? 'image/jpeg',
      fileName: picked.fileName,
      fileSize: picked.fileSize,
    });
    return uploadImageFile({
      uri: picked.uri,
      fileName: picked.fileName,
      mimeType: mime,
      fileSize: picked.fileSize,
      entityType: params.entityType,
      entityId: params.entityId,
      onProgress: params.onProgress,
    });
  }

  throw new Error(
    'Photo gallery picker requires an updated Labourly Android build.',
  );
}
