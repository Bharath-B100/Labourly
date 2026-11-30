import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import PostRequirementScreen from '../app/(customer)/post';
import { getTrades, postRequirement } from '../api/marketplace';

const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ replace: mockReplace }),
  useFocusEffect: () => {},
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));

jest.mock('../navigation/DraftNavigationGuard', () => ({
  useDraftNavigationGuard: () => jest.fn(),
}));

jest.mock('../components/theme', () => {
  const { Text, View } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    GlassBackdrop: () => null,
    GlassCard: ({ children }: { children: React.ReactNode }) => (
      <View>{children}</View>
    ),
    PageHeading: ({ title, subtitle }: { title: string; subtitle: string }) => (
      <View>
        <Text>{title}</Text>
        <Text>{subtitle}</Text>
      </View>
    ),
  };
});

jest.mock('../components/ScheduleCalendar', () => ({
  dateKey: () => '2031-01-02',
  ScheduleCalendar: () => null,
}));

jest.mock('../components/ui', () => {
  const { Pressable, Text, TextInput, View } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Screen: ({ children }: { children: React.ReactNode }) => (
      <View>{children}</View>
    ),
    Action: ({ label, onPress, disabled }: any) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPress={onPress}
      >
        <Text>{label}</Text>
      </Pressable>
    ),
    Input: ({ label, accessibilityLabel, ...props }: any) => (
      <TextInput accessibilityLabel={accessibilityLabel ?? label} {...props} />
    ),
    Select: ({ label, onChange }: any) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => onChange('trade-1')}
      >
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

jest.mock('../location/JobLocationPicker', () => {
  const { Pressable, Text } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    JobLocationPicker: ({ onChange }: any) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Choose test location"
        onPress={() =>
          onChange({
            city: 'Krishnagiri',
            district: 'Krishnagiri',
            stateCode: 'TN',
            lat: 12.51921,
            lng: 78.21382,
            locationSource: 'CITY_CENTRE',
            locationStateId: 'lgd:33',
            locationCityId: '1265863',
          })
        }
      >
        <Text>Choose test location</Text>
      </Pressable>
    ),
  };
});

jest.mock('../api/marketplace', () => ({
  getTrades: jest.fn(),
  postRequirement: jest.fn(),
}));

describe('new requirement acknowledgement', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getTrades).mockResolvedValue([
      {
        id: 'trade-1',
        code: 'CARPENTER',
        name: 'Carpenter',
        skills: [{ id: 'skill-1', name: 'Furniture' }],
      },
    ]);
    jest.mocked(postRequirement).mockResolvedValue('req-new');
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('saves a new requirement as a draft and clearly directs the customer to review it', async () => {
    const view = await render(<PostRequirementScreen />);

    await view.findByRole('button', { name: 'Trade required' });
    await fireEvent.changeText(
      view.getByLabelText('Title'),
      'Kitchen cabinet repairs',
    );
    await fireEvent.changeText(
      view.getByLabelText('Description'),
      'Repair the kitchen cabinet doors and shelves.',
    );
    await fireEvent.press(view.getByRole('button', { name: 'Trade required' }));
    await view.findByRole('checkbox', { name: 'Furniture' });
    await fireEvent.press(view.getByRole('checkbox', { name: 'Furniture' }));
    await fireEvent.press(
      view.getByRole('button', { name: 'Choose test location' }),
    );
    await fireEvent.press(view.getByRole('button', { name: 'Save draft' }));

    await waitFor(() =>
      expect(postRequirement).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Kitchen cabinet repairs',
          locationSource: 'CITY_CENTRE',
        }),
      ),
    );
    expect(Alert.alert).toHaveBeenCalledWith(
      'Draft saved',
      expect.stringContaining('not visible to workers yet'),
      expect.any(Array),
    );

    const actions = (Alert.alert as jest.Mock).mock.calls.at(-1)![2];
    const reviewDraft = actions.find(
      (action: any) => action.text === 'View my jobs',
    );
    await act(async () => {
      await reviewDraft.onPress();
    });

    expect(mockReplace).toHaveBeenCalledWith('/(customer)/requirements');
    await fireEvent.press(view.getByRole('button', { name: 'Save draft' }));
    expect(postRequirement).toHaveBeenCalledTimes(1);
  });
});
