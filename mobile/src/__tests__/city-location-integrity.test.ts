import indiaCities from '../location/india-cities.json';
import canonicalLocations from '../location/canonical-locations.json';
import { QUICK_CITY_HUBS } from '../components/HomeBottomSheets';
import { searchWorkers } from '../api/marketplace';
import { apiJson } from '../api/client';

jest.mock('../api/client', () => ({
  apiJson: jest.fn(async () => ({ items: [], total: 0, page: 0, size: 20 })),
  apiFetch: jest.fn(),
}));

describe('City location integrity and searchWorkers coordinate guards', () => {
  test('every city in india-cities.json matches canonical-locations.json with valid unique coordinates', () => {
    const canonById = new Map(
      canonicalLocations.cities.map((city) => [city.id, city]),
    );
    const canonStateIdByName = new Map(
      canonicalLocations.states.map((state) => [
        state.name.toLowerCase(),
        state.id,
      ]),
    );
    const indiaStateNameByCode = new Map(
      indiaCities.states.map((state) => [state.code, state.name.toLowerCase()]),
    );
    const seenIds = new Set<string>();

    expect(indiaCities.cities.length).toBe(canonicalLocations.cities.length);

    for (const city of indiaCities.cities) {
      expect(seenIds.has(city.id)).toBe(false);
      seenIds.add(city.id);

      expect(Number.isFinite(city.latitude)).toBe(true);
      expect(Number.isFinite(city.longitude)).toBe(true);
      expect(Math.abs(city.latitude)).toBeLessThanOrEqual(90);
      expect(Math.abs(city.longitude)).toBeLessThanOrEqual(180);

      const canonical = canonById.get(city.id);
      expect(canonical).toBeDefined();
      expect(Math.abs(canonical!.latitude - city.latitude)).toBeLessThanOrEqual(
        0.000001,
      );
      expect(
        Math.abs(canonical!.longitude - city.longitude),
      ).toBeLessThanOrEqual(0.000001);
      const stateName = indiaStateNameByCode.get(city.stateCode);
      expect(stateName).toBeDefined();
      expect(canonical!.stateId).toBe(canonStateIdByName.get(stateName!));
    }
  });

  test('every quick city hub resolves to a matching entry in india-cities.json', () => {
    const byId = new Map(indiaCities.cities.map((city) => [city.id, city]));
    for (const hub of QUICK_CITY_HUBS) {
      const match = byId.get(hub.cityId);
      expect(match).toBeDefined();
      expect(match!.name).toBe(hub.name);
      expect(match!.stateCode).toBe(hub.stateCode);
    }
  });

  test('searchWorkers rejects cityId without coordinates and partial coordinates', async () => {
    await expect(
      searchWorkers({ cityId: '1264527', availability: 'ALL' }),
    ).rejects.toThrow(/matching coordinates/i);

    await expect(searchWorkers({ lat: 13.08784 })).rejects.toThrow(
      /both latitude and longitude/i,
    );

    await expect(searchWorkers({ lng: 80.27847 })).rejects.toThrow(
      /both latitude and longitude/i,
    );

    await expect(
      searchWorkers({ cityId: '1264527', lat: 95, lng: 80.27847 }),
    ).rejects.toThrow(/Invalid search coordinates/i);

    expect(apiJson).not.toHaveBeenCalled();

    const byId = new Map(indiaCities.cities.map((city) => [city.id, city]));
    for (const hub of QUICK_CITY_HUBS) {
      const city = byId.get(hub.cityId)!;
      await searchWorkers({
        cityId: city.id,
        lat: city.latitude,
        lng: city.longitude,
        availability: 'ALL',
      });
      expect(apiJson).toHaveBeenLastCalledWith(
        `/api/v1/marketplace/workers?cityId=${encodeURIComponent(city.id)}&availability=ALL&lat=${encodeURIComponent(String(city.latitude))}&lng=${encodeURIComponent(String(city.longitude))}`,
      );
    }
  });
});
