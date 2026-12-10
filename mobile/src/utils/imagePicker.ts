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
      let settled = false;
      let cancelTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = (cb: () => void) => {
        if (settled) return;
        settled = true;
        if (cancelTimer !== null) clearTimeout(cancelTimer);
        if (typeof window !== 'undefined') {
          window.removeEventListener('focus', handleWindowFocus);
        }
        input.removeEventListener('cancel', handleCancel);
        cb();
      };

      const handleCancel = () => finish(() => resolve(null));
      const handleWindowFocus = () => {
        // Browsers without HTMLInputElement `cancel` event refocus window on dialog close.
        cancelTimer = setTimeout(() => finish(() => resolve(null)), 450);
      };

      input.addEventListener('cancel', handleCancel, { once: true });
      if (typeof window !== 'undefined') {
        window.addEventListener('focus', handleWindowFocus, { once: true });
      }

      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) {
          finish(() => resolve(null));
          return;
        }
        try {
          validateImageUploadInput({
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
              mimeType: file.type || 'image/jpeg',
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
      input.click();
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
