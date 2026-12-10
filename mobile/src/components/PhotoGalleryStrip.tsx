import { AnimatedPressable } from './ui';
import { Image, ScrollView, Text, View } from 'react-native';
import { environment } from '../api/client';
import type { MediaAssetView } from '../api/media';
import { palette } from './theme';

export function PhotoGalleryStrip({
  title,
  photos,
  onAddPhoto,
  adding = false,
  emptyLabel = 'No photos uploaded yet.',
}: {
  title: string;
  photos: MediaAssetView[];
  onAddPhoto?: () => void;
  adding?: boolean;
  emptyLabel?: string;
}) {
  return (
    <View
      style={{
        backgroundColor: palette.white,
        borderColor: '#D1D5DB',
        borderWidth: 1.5,
        borderRadius: 16,
        padding: 14,
        gap: 10,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Text style={{ fontSize: 15.5, fontWeight: '800', color: palette.ink }}>
          📷 {title}
        </Text>
        {onAddPhoto && (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={`Add photo to ${title}`}
            disabled={adding}
            onPress={onAddPhoto}
            style={{
              backgroundColor: palette.yellow,
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 10,
              opacity: adding ? 0.6 : 1,
            }}
          >
            <Text
              style={{ fontSize: 12.5, fontWeight: '800', color: palette.ink }}
            >
              {adding ? 'Uploading...' : '+ Add Photo'}
            </Text>
          </AnimatedPressable>
        )}
      </View>

      {photos.length === 0 ? (
        <Text style={{ fontSize: 13, color: '#64748B' }}>{emptyLabel}</Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10 }}
        >
          {photos.map((photo) => {
            const baseUrl = environment?.apiUrl ?? '';
            const uri = photo.url.startsWith('http')
              ? photo.url
              : `${baseUrl}${photo.url}`;
            return (
              <Image
                key={photo.id}
                source={{ uri }}
                accessibilityLabel={`${title} photo`}
                resizeMode="cover"
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 12,
                  backgroundColor: palette.grey,
                  borderWidth: 1,
                  borderColor: '#D1D5DB',
                }}
              />
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
