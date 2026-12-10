import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import PostRequirementScreen from '../app/(customer)/post';
import {
  getTrades,
  postRequirement,
  updateRequirementStatus,
} from '../api/marketplace';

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

jest.mock('../components/ScheduleCalendar', () => {
  const { Pressable, Text } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    dateKey: () => '2031-01-02',
    ScheduleCalendar: ({ onChange }: any) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Choose calendar date"
        onPress={() => onChange('2031-01-02')}
      >
        <Text>Test calendar</Text>
      </Pressable>
    ),
  };
});

jest.mock('../components/ui', () => {
  const { Pressable, Text, TextInput, View } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    AnimatedPressable: Pressable,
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
    jobLocationPayloadFields: (location: any) => ({
      locationSource: location.locationSource,
      locationStateId: location.locationStateId,
      locationCityId: location.locationCityId,
      lat: location.lat,
      lng: location.lng,
      city: location.city,
      district: location.district,
      stateCode: location.stateCode,
    }),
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
  updateRequirementStatus: jest.fn(),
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
    jest.mocked(updateRequirementStatus).mockResolvedValue();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('saves a new requirement as a draft and clearly directs the customer to review it', async () => {
    const view = await render(<PostRequirementScreen />);

    await view.findByRole('button', { name: /Trade required/ });
    await fireEvent.changeText(
      view.getByLabelText('Title'),
      'Kitchen cabinet repairs',
    );
    await fireEvent.changeText(
      view.getByLabelText('Description'),
      'Repair the kitchen cabinet doors and shelves.',
    );
    await fireEvent.press(view.getByRole('button', { name: /Trade required/ }));
    await fireEvent.changeText(view.getByLabelText('Search trades'), 'Carp');
    await view.findByRole('radio', { name: 'Carpenter' });
    await fireEvent.press(view.getByRole('radio', { name: 'Carpenter' }));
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

  it('publishes a new requirement in one flow and opens the created requirement', async () => {
    const view = await render(<PostRequirementScreen />);
    await view.findByRole('button', { name: /Trade required/ });
    await fireEvent.changeText(
      view.getByLabelText('Title'),
      'Kitchen cabinet repairs',
    );
    await fireEvent.changeText(
      view.getByLabelText('Description'),
      'Repair the kitchen cabinet doors and shelves.',
    );
    await fireEvent.press(view.getByRole('button', { name: /Trade required/ }));
    await fireEvent.changeText(view.getByLabelText('Search trades'), 'Carp');
    await view.findByRole('radio', { name: 'Carpenter' });
    await fireEvent.press(view.getByRole('radio', { name: 'Carpenter' }));
    await view.findByRole('checkbox', { name: 'Furniture' });
    await fireEvent.press(view.getByRole('checkbox', { name: 'Furniture' }));
    await fireEvent.press(
      view.getByRole('button', { name: 'Choose test location' }),
    );
    await fireEvent.press(
      view.getByRole('button', { name: 'Post requirement to workers' }),
    );

    await waitFor(() =>
      expect(updateRequirementStatus).toHaveBeenCalledWith('req-new', 'OPEN'),
    );
    expect(postRequirement).toHaveBeenCalledTimes(1);
    expect(Alert.alert).toHaveBeenCalledWith(
      'Requirement posted',
      expect.stringContaining('visible to matching workers'),
      expect.any(Array),
    );
    const actions = (Alert.alert as jest.Mock).mock.calls.at(-1)![2];
    await act(async () => {
      await actions[0].onPress();
    });
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/requirement/[id]',
      params: { id: 'req-new' },
    });
    await fireEvent.press(
      view.getByRole('button', { name: 'Post requirement to workers' }),
    );
    expect(postRequirement).toHaveBeenCalledTimes(1);
  });

  it('keeps a successfully-created draft when publication fails and says so', async () => {
    jest
      .mocked(updateRequirementStatus)
      .mockRejectedValueOnce(new Error('Offline'));
    const view = await render(<PostRequirementScreen />);
    await view.findByRole('button', { name: /Trade required/ });
    await fireEvent.changeText(
      view.getByLabelText('Title'),
      'Kitchen cabinet repairs',
    );
    await fireEvent.changeText(
      view.getByLabelText('Description'),
      'Repair the kitchen cabinet doors and shelves.',
    );
    await fireEvent.press(view.getByRole('button', { name: /Trade required/ }));
    await fireEvent.changeText(view.getByLabelText('Search trades'), 'Carp');
    await view.findByRole('radio', { name: 'Carpenter' });
    await fireEvent.press(view.getByRole('radio', { name: 'Carpenter' }));
    await view.findByRole('checkbox', { name: 'Furniture' });
    await fireEvent.press(view.getByRole('checkbox', { name: 'Furniture' }));
    await fireEvent.press(
      view.getByRole('button', { name: 'Choose test location' }),
    );
    await fireEvent.press(
      view.getByRole('button', { name: 'Post requirement to workers' }),
    );
    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        'Draft saved',
        expect.stringContaining('could not be published'),
        expect.any(Array),
      ),
    );
    expect(postRequirement).toHaveBeenCalledTimes(1);
  });

  it('fills a selected template, provides a bounded worker counter, and caps the description', async () => {
    const view = await render(<PostRequirementScreen />);
    await view.findByRole('button', { name: /Trade required/ });
    await fireEvent.press(
      view.getByRole('button', { name: 'Use template Door & cupboard work' }),
    );

    expect(view.getByLabelText('Title').props.value).toBe(
      'Wooden Door & Cupboard Carpentry',
    );
    expect(view.getByLabelText('Description').props.maxLength).toBe(2000);
    expect(view.getByLabelText('Description').props.value).toContain(
      'hinge fitting',
    );

    expect(view.getByLabelText('Workers needed: 1')).toBeTruthy();
    await fireEvent.press(
      view.getByRole('button', { name: 'Increase worker count' }),
    );
    expect(view.getByLabelText('Workers needed: 2')).toBeTruthy();
    await fireEvent.press(
      view.getByRole('button', { name: 'Decrease worker count' }),
    );
    expect(view.getByLabelText('Workers needed: 1')).toBeTruthy();
  });

  it('asks before a template replaces details the customer already entered', async () => {
    const view = await render(<PostRequirementScreen />);
    await view.findByRole('button', { name: /Trade required/ });
    await fireEvent.changeText(
      view.getByLabelText('Title'),
      'My custom repair',
    );
    await fireEvent.press(
      view.getByRole('button', { name: 'Use template Door & cupboard work' }),
    );

    expect(view.getByLabelText('Title').props.value).toBe('My custom repair');
    expect(Alert.alert).toHaveBeenCalledWith(
      'Replace current job details?',
      expect.stringContaining('replace the title'),
      expect.any(Array),
    );
    const actions = (Alert.alert as jest.Mock).mock.calls.at(-1)![2];
    await act(async () => {
      actions.find((action: any) => action.text === 'Use template').onPress();
    });
    expect(view.getByLabelText('Title').props.value).toBe(
      'Wooden Door & Cupboard Carpentry',
    );
  });

  it('lets customers choose a future date and a readable start-time option', async () => {
    const view = await render(<PostRequirementScreen />);
    await fireEvent.press(
      view.getByRole('button', { name: 'Change schedule' }),
    );
    await fireEvent.press(
      view.getByRole('button', { name: 'Choose calendar date' }),
    );
    const time = view.getByRole('radio', { name: /10:00/ });
    await fireEvent.press(time);
    expect(time.props.accessibilityState.checked).toBe(true);
  });
});
