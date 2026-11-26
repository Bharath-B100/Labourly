import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  uploadImageFile,
  type MediaAssetView,
  type MediaEntityType,
} from '../api/media';

interface PickerAsset {
  uri: string;
  fileName?: string;
  mimeType?: string;
}

interface NativeImagePicker {
  launchImageLibraryAsync: (options: Record<string, unknown>) => Promise<{
    canceled?: boolean;
    assets?: PickerAsset[];
  }>;
}

/**
 * Picks a photo via Expo Go's built-in ExponentImagePicker native module (or browser file picker on web)
 * and uploads it directly to POST /api/v1/media/upload.
 */
export async function pickAndUploadPhoto(params: {
  entityType: MediaEntityType;
  entityId?: string;
}): Promise<MediaAssetView | null> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/jpeg,image/png,image/webp';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        try {
          const objectUrl = URL.createObjectURL(file);
          const uploaded = await uploadImageFile({
            uri: objectUrl,
            fileName: file.name,
            mimeType: file.type || 'image/jpeg',
            entityType: params.entityType,
            entityId: params.entityId,
          });
          URL.revokeObjectURL(objectUrl);
          resolve(uploaded);
        } catch (err) {
          reject(err);
        }
      };
      input.click();
    });
  }

  const nativePicker = requireOptionalNativeModule<NativeImagePicker>(
    'ExponentImagePicker',
  );
  if (
    !nativePicker ||
    typeof nativePicker.launchImageLibraryAsync !== 'function'
  ) {
    throw new Error(
      'Photo gallery picker requires an Expo build with expo-image-picker enabled.',
    );
  }

  const result = await nativePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.75,
    allowsEditing: true,
  });

  if (result?.canceled || !result?.assets?.length) {
    return null;
  }

  const chosen = result.assets[0];
  if (!chosen) {
    return null;
  }
  return uploadImageFile({
    uri: chosen.uri,
    fileName: chosen.fileName,
    mimeType: chosen.mimeType ?? 'image/jpeg',
    entityType: params.entityType,
    entityId: params.entityId,
  });
}
