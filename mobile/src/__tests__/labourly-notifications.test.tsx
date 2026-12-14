import {
  fireEvent,
  render,
  screen,
  cleanup,
} from '@testing-library/react-native';
import { LabourlyNotificationsScreen } from '../components/LabourlyNotificationsScreen';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));

afterEach(async () => {
  await cleanup();
});

describe('LabourlyNotificationsScreen', () => {
  test('renders Today unread items and Earlier read items, and handles press', async () => {
    const handlePress = jest.fn();
    const handleBack = jest.fn();
    const notifications = [
      {
        id: 'today-booking',
        section: 'today' as const,
        title: 'A worker accepted your booking request',
        time: '2 min ago',
        unread: true,
        badgeType: 'avatar' as const,
        avatarEmoji: '👷',
      },
      {
        id: 'today-payment',
        section: 'today' as const,
        title: 'Payment updates are unavailable',
        time: '10 min ago',
        unread: true,
        badgeType: 'yellow_checkmark' as const,
      },
      {
        id: 'today-workers',
        section: 'today' as const,
        title: 'Workers are available for your trade',
        time: '1 hour ago',
        unread: true,
        badgeType: 'yellow_hardhat' as const,
      },
      {
        id: 'earlier-message',
        section: 'earlier' as const,
        title: 'A worker sent you a message',
        time: '5 Apr, 10:30 AM',
        unread: false,
        badgeType: 'avatar' as const,
        avatarEmoji: '👷',
      },
      {
        id: 'earlier-project',
        section: 'earlier' as const,
        title: 'Your project schedule starts tomorrow',
        time: '4 Apr, 6:00 PM',
        unread: false,
        badgeType: 'grey_briefcase' as const,
      },
      {
        id: 'earlier-verification',
        section: 'earlier' as const,
        title: 'Worker verification updates are available',
        time: '3 Apr, 11:20 AM',
        unread: false,
        badgeType: 'grey_verified' as const,
      },
    ];

    await render(
      <LabourlyNotificationsScreen
        notifications={notifications}
        onBack={handleBack}
        onNotificationPress={handlePress}
      />,
    );

    // Verify Header
    expect(screen.getByText('Notifications')).toBeTruthy();

    // Verify back navigation
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(handleBack).toHaveBeenCalledTimes(1);

    // Verify Today subheader and items
    expect(screen.getByText('Today')).toBeTruthy();
    expect(
      screen.getByText('A worker accepted your booking request'),
    ).toBeTruthy();
    expect(screen.getByText('2 min ago')).toBeTruthy();

    expect(screen.getByText('Payment updates are unavailable')).toBeTruthy();
    expect(screen.getByText('10 min ago')).toBeTruthy();

    expect(
      screen.getByText('Workers are available for your trade'),
    ).toBeTruthy();
    expect(screen.getByText('1 hour ago')).toBeTruthy();

    // Verify Earlier subheader and items
    expect(screen.getByText('Earlier')).toBeTruthy();
    expect(screen.getByText('A worker sent you a message')).toBeTruthy();
    expect(screen.getByText('5 Apr, 10:30 AM')).toBeTruthy();

    expect(
      screen.getByText('Your project schedule starts tomorrow'),
    ).toBeTruthy();
    expect(screen.getByText('4 Apr, 6:00 PM')).toBeTruthy();

    expect(
      screen.getByText('Worker verification updates are available'),
    ).toBeTruthy();
    expect(screen.getByText('3 Apr, 11:20 AM')).toBeTruthy();

    // Click an unread item
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'A worker accepted your booking request, 2 min ago',
      }),
    );
    expect(handlePress).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'A worker accepted your booking request',
        section: 'today',
      }),
    );
  });
});
