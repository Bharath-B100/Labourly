import React from 'react';
import {
  Image,
  type ImageResizeMode,
  type ImageStyle,
  type StyleProp,
  View,
} from 'react-native';
import { useAuthenticatedMediaSource } from '../api/authenticatedMedia';

/** Renders public or authenticated Labourly media images on both Android and Web. */
export function AuthImage({
  uri,
  style,
  resizeMode = 'cover',
  accessibilityLabel,
}: {
  uri?: string | null;
  style?: StyleProp<ImageStyle>;
  resizeMode?: ImageResizeMode;
  accessibilityLabel?: string;
}) {
  const { source, retryWithRefresh } = useAuthenticatedMediaSource(uri);
  if (!source) {
    return <View style={style} />;
  }
  return (
    <Image
      source={source}
      style={style}
      resizeMode={resizeMode}
      accessibilityLabel={accessibilityLabel}
      onError={retryWithRefresh}
    />
  );
}
