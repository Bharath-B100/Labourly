import { View } from 'react-native';

/** Dependency-free crisp native QR matrix renderer driven by backend ISO/IEC 18004 bits. */
export function QrMatrixView({
  matrix,
  moduleSize = 4,
}: {
  matrix: number[][];
  moduleSize?: number;
}) {
  if (!matrix || matrix.length === 0) return null;
  return (
    <View
      accessibilityLabel="Work Passport QR verification matrix"
      style={{
        backgroundColor: '#FFFFFF',
        padding: moduleSize * 2,
        borderRadius: 12,
        borderWidth: 1.5,
        borderColor: '#E2E8F0',
        alignSelf: 'center',
      }}
    >
      {matrix.map((row, rIdx) => (
        <View key={rIdx} style={{ flexDirection: 'row' }}>
          {row.map((bit, cIdx) => (
            <View
              key={cIdx}
              style={{
                width: moduleSize,
                height: moduleSize,
                backgroundColor: bit === 1 ? '#202326' : '#FFFFFF',
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
