import { useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { AnimatedPressable } from '../components/ui';
import data from './canonical-locations.json';

export const locationCatalogue = data;
export type CataloguePlace = (typeof data.cities)[number];
export function CanonicalPlacePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (city: CataloguePlace | null) => void;
  disabled?: boolean;
}) {
  const selected = data.cities.find((c) => c.id === value);
  const [query, setQuery] = useState('');
  const stateById = useMemo(
    () => new Map(data.states.map((state) => [state.id, state])),
    [],
  );
  const districtsById = useMemo(
    () => new Map(data.districts.map((district) => [district.id, district])),
    [],
  );
  const results = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (normalized.length < 2) return [];
    return data.cities
      .filter((city) => {
        const stateName = stateById.get(city.stateId)?.name ?? '';
        const districtNames = city.districtIds
          .map((districtId) => districtsById.get(districtId)?.name ?? '')
          .join(' ');
        return `${city.name} ${stateName} ${districtNames}`
          .toLocaleLowerCase()
          .includes(normalized);
      })
      .slice(0, 30);
  }, [districtsById, query, stateById]);
  const selectedState = selected ? stateById.get(selected.stateId) : undefined;
  const selectedLabel = selected
    ? [selected.name, selectedState?.name].filter(Boolean).join(', ')
    : '';
  return (
    <View style={{ gap: 10 }}>
      <View
        style={{
          borderWidth: 1,
          borderColor: '#E5E7EB',
          borderRadius: 14,
          backgroundColor: '#FFFFFF',
          minHeight: 52,
          paddingHorizontal: 14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Ionicons name="search-outline" size={20} color="#737373" />
        <TextInput
          accessibilityLabel="Search city or town"
          placeholder={selectedLabel || 'Search city, town, district, or state'}
          placeholderTextColor="#737373"
          value={query}
          editable={!disabled}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          style={{ flex: 1, minHeight: 48, color: '#202124', fontSize: 16 }}
        />
        {query.length > 0 && (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Clear location search"
            disabled={disabled}
            onPress={() => setQuery('')}
            style={{
              minWidth: 44,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="close-circle" size={20} color="#737373" />
          </AnimatedPressable>
        )}
      </View>
      {query.trim().length >= 2 && results.length === 0 && (
        <Text style={{ color: '#737373', fontSize: 13 }}>
          No matching city or town. Try its district or state name.
        </Text>
      )}
      {results.length > 0 && (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          style={{ maxHeight: 260 }}
          contentContainerStyle={{ gap: 4 }}
        >
          {results.map((city) => {
            const stateName = stateById.get(city.stateId)?.name ?? '';
            const districtName =
              city.districtIds.length === 1
                ? districtsById.get(city.districtIds[0]!)?.name
                : undefined;
            const isSelected = city.id === value;
            return (
              <AnimatedPressable
                key={city.id}
                accessibilityRole="radio"
                accessibilityLabel={`${city.name}, ${stateName}`}
                accessibilityState={{ checked: isSelected }}
                disabled={disabled}
                onPress={() => {
                  setQuery('');
                  onChange(city);
                }}
                style={{
                  minHeight: 52,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  backgroundColor: isSelected ? '#FFF7D6' : '#FFFFFF',
                  borderWidth: 1,
                  borderColor: isSelected ? '#FFC928' : '#E8E8E8',
                }}
              >
                <Ionicons name="location-outline" size={20} color="#202124" />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: '#202124', fontWeight: '700' }}>
                    {city.name}
                  </Text>
                  <Text style={{ color: '#737373', fontSize: 12 }}>
                    {[districtName, stateName].filter(Boolean).join(', ')}
                  </Text>
                </View>
                {isSelected && (
                  <Ionicons name="checkmark-circle" size={20} color="#168A55" />
                )}
              </AnimatedPressable>
            );
          })}
        </ScrollView>
      )}
      {selected && (
        <Text className="text-sm text-muted">
          {selected.districtResolution === 'UNRESOLVED'
            ? 'District is unresolved. Radius, state and nationwide coverage can still apply.'
            : selected.districtIds.length > 1
              ? 'This place spans districts. District-only eligibility needs a verified worksite district.'
              : 'District relationship available from the location catalogue.'}
        </Text>
      )}
      <Text className="text-xs text-muted">
        Offline place data: GeoNames (CC BY 4.0). State crosswalk: Government
        LGD and Unicode CLDR.
      </Text>
    </View>
  );
}
