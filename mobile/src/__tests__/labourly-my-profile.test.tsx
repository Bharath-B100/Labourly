import * as Linking from 'expo-linking';
import { Alert } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  cleanup,
} from '@testing-library/react-native';
import { LabourlyMyProfileScreen } from '../components/LabourlyMyProfileScreen';

jest.mock('expo-linking', () => ({ openURL: jest.fn() }));

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

describe('LabourlyMyProfileScreen', () => {
  test('renders profile card, settings groups, and handles logout and edit', async () => {
    const handleEdit = jest.fn();
    const handleLogout = jest.fn();
    const handleRowPress = jest.fn();

    await render(
      <LabourlyMyProfileScreen
        onEdit={handleEdit}
        onLogout={handleLogout}
        onRowPress={handleRowPress}
      />,
    );

    // Verify Title & Profile Card
    expect(screen.getByText('My Profile')).toBeTruthy();
    expect(screen.getByText('Your account')).toBeTruthy();
    expect(screen.getByText('Customer')).toBeTruthy();
    expect(screen.getByText('Account & security')).toBeTruthy();
    expect(screen.getByText('Preferences')).toBeTruthy();
    expect(screen.getByText('Help & support')).toBeTruthy();
    expect(screen.getByText('Legal & privacy')).toBeTruthy();
    expect(screen.getByText('Account management')).toBeTruthy();

    // Verify Group 1 items
    expect(screen.getByText('KYC Verification')).toBeTruthy();
    expect(screen.getByText('Language')).toBeTruthy();
    expect(screen.getByText('English')).toBeTruthy();
    expect(screen.getByText('Country')).toBeTruthy();
    expect(screen.getByText('India')).toBeTruthy();
    expect(screen.getByText('Notifications')).toBeTruthy();

    // Verify Group 2 items
    expect(screen.getByText('Help & Support')).toBeTruthy();
    expect(screen.getByText('Privacy Policy')).toBeTruthy();
    expect(screen.getByText('Terms & Conditions')).toBeTruthy();

    // Verify Edit trigger
    await fireEvent.press(screen.getByRole('button', { name: 'Edit profile' }));
    expect(handleEdit).toHaveBeenCalledTimes(1);

    // Verify Logout CTA
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(screen.getByRole('button', { name: 'Log Out' }));
    expect(handleLogout).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(
      'Log out?',
      'Are you sure you want to log out?',
      expect.any(Array),
    );
    const actions = alert.mock.calls[0]![2]!;
    await act(async () => {
      actions.find((item) => item.text === 'Log Out')?.onPress?.();
    });
    expect(handleLogout).toHaveBeenCalledTimes(1);
  });
});

test('registered location card opens the existing profile editor', async () => {
  const edit = jest.fn();
  await render(
    <LabourlyMyProfileScreen
      user={{ city: 'Bengaluru', state: 'Karnataka' }}
      onEdit={edit}
    />,
  );
  await fireEvent.press(
    screen.getByRole('button', { name: 'Edit registered work location' }),
  );
  expect(edit).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Bengaluru, Karnataka')).toBeTruthy();
});

test('profile never fabricates identity verification or support success', async () => {
  await render(
    <LabourlyMyProfileScreen
      user={{
        fullName: 'Fictional Customer',
        phone: '+919000000001',
        isPhoneVerified: false,
      }}
    />,
  );
  expect(screen.getByText('Phone not verified')).toBeTruthy();
  expect(screen.queryByText('Phone verified')).toBeNull();
  await fireEvent.press(
    screen.getByRole('button', { name: 'KYC Verification' }),
  );
  expect(
    screen.getByText(/Identity verification is not available yet/),
  ).toBeTruthy();
  expect(screen.getByText(/SMS verification is not enabled/)).toBeTruthy();
  expect(screen.queryByText(/OTP Verified/)).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Help & Support' }));
  expect(screen.getByText(/No support request has been sent/)).toBeTruthy();
  expect(
    screen.queryByText(/created successfully|approved|Amit Sharma/),
  ).toBeNull();
});

test('customer and worker profile actions remain connected to their handlers', async () => {
  const action = jest.fn();
  await render(<LabourlyMyProfileScreen onRowPress={action} />);
  for (const [name, key] of [
    ['My bookings', 'bookings'],
    ['My jobs and quotations', 'requirements'],
    ['Saved Workers', 'saved-workers'],
  ]) {
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(action).toHaveBeenLastCalledWith(key);
  }
  await fireEvent.press(screen.getByRole('button', { name: 'Notifications' }));
  expect(
    screen.getByText(
      /Background notification preferences are not available yet/,
    ),
  ).toBeTruthy();
  await fireEvent.press(
    screen.getByRole('button', { name: 'Open notification inbox' }),
  );
  expect(action).toHaveBeenLastCalledWith('notifications');
  expect(screen.queryByRole('button', { name: /Switch to/ })).toBeNull();
});

test('language picker searches supported languages and applies the selected option', async () => {
  await render(<LabourlyMyProfileScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Language' }));
  const search = screen.getByLabelText('Search languages');
  await fireEvent.changeText(search, 'Kannada');
  expect(
    screen.getByRole('radio', { name: 'Kannada, Karnataka' }),
  ).toBeTruthy();
  expect(screen.queryByRole('radio', { name: 'Tamil, Tamil Nadu' })).toBeNull();
  await fireEvent.press(
    screen.getByRole('radio', { name: 'Kannada, Karnataka' }),
  );
  expect(screen.queryByLabelText('Search languages')).toBeNull();
  expect(screen.getByText(/Display language set to Kannada/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Language' }));
  await fireEvent.changeText(
    screen.getByLabelText('Search languages'),
    'English',
  );
  await fireEvent.press(
    screen.getByRole('radio', { name: 'English, Default' }),
  );
});

test('support uses the owner-provided email without inventing a helpline or sending automatically', async () => {
  jest.mocked(Linking.openURL).mockResolvedValueOnce(true);
  await render(<LabourlyMyProfileScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Help & Support' }));
  expect(
    screen.queryByText(/1800-200|24\/7 Helpline|support@nammacrew/),
  ).toBeNull();
  await fireEvent.press(
    screen.getByRole('button', { name: 'Email Labourly support' }),
  );
  expect(Linking.openURL).toHaveBeenCalledWith(
    'mailto:labourly.work@gmail.com?subject=Labourly%20support',
  );
  expect(await screen.findByText(/Your email app was opened/)).toBeTruthy();
});

test('support retains a readable email when no email app can open', async () => {
  jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error('No handler'));
  await render(<LabourlyMyProfileScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Help & Support' }));
  await fireEvent.press(
    screen.getByRole('button', { name: 'Email Labourly support' }),
  );
  expect(await screen.findByText(/Could not open an email app/)).toBeTruthy();
  expect(screen.getByText('labourly.work@gmail.com')).toBeTruthy();
});

test('profile does not invent verification, escrow or background delivery', async () => {
  await render(<LabourlyMyProfileScreen />);
  expect(screen.queryByText(/Phone verified/)).toBeNull();
  await fireEvent.press(
    screen.getByRole('button', { name: 'Terms & Conditions' }),
  );
  expect(
    screen.queryByText(/All jobs completed under verified milestones/),
  ).toBeNull();
  expect(
    screen.getByText(/does not currently provide wallet payments or escrow/),
  ).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Notifications' }));
  expect(
    screen.getByText(
      /Background notification preferences are not available yet/,
    ),
  ).toBeTruthy();
  expect(screen.queryByText(/Live progress tracking, milestones/)).toBeNull();
});

test('profile exposes Delete Account row and legal links without misleading encryption claims', async () => {
  const action = jest.fn();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.mocked(Linking.openURL).mockResolvedValue(true);
  await render(<LabourlyMyProfileScreen onRowPress={action} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Delete Account' }));
  expect(action).not.toHaveBeenCalledWith('delete-account');
  expect(alert).toHaveBeenCalledWith(
    'Request account deletion?',
    expect.stringContaining('Your account is not deleted immediately'),
    expect.any(Array),
  );
  const actions = alert.mock.calls[0]![2]!;
  await act(async () => {
    actions.find((item) => item.text === 'Continue')?.onPress?.();
  });
  expect(action).toHaveBeenLastCalledWith('delete-account');

  await fireEvent.press(screen.getByRole('button', { name: 'Privacy Policy' }));
  expect(screen.queryByText(/Encrypted Messages/)).toBeNull();
  expect(screen.getByText(/Private Booking Messages/)).toBeTruthy();

  await fireEvent.press(
    screen.getByRole('button', { name: 'Open account deletion page online' }),
  );
  expect(Linking.openURL).toHaveBeenCalledWith(
    expect.stringMatching(/\/legal\/delete-account\.html$/),
  );
});

test('worker profile renders Crew Team & Splits row once without duplicate keys', async () => {
  const action = jest.fn();
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    await render(
      <LabourlyMyProfileScreen
        role="WORKER"
        showCrewTeamRow
        onRowPress={action}
      />,
    );
    const matches = screen.getAllByRole('button', {
      name: 'Crew Team & Splits (Mestri)',
    });
    expect(matches).toHaveLength(1);
    await fireEvent.press(matches[0]!);
    expect(action).toHaveBeenCalledWith('crew-team');
    expect(spy).not.toHaveBeenCalled();
  } finally {
    spy.mockRestore();
  }
});
