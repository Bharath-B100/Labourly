import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { DICTIONARY, useAppLanguage } from '../hooks/useAppLanguage';
import { VoiceSearchBar } from '../components/VoiceSearchBar';
import { BookingWageGuaranteeCard } from '../components/BookingWageGuaranteeCard';
import { LabourlyMyProfileScreen } from '../components/LabourlyMyProfileScreen';
import * as paymentsApi from '../api/payments';
import * as speech from '../utils/speech';

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));

jest.mock('../utils/speech', () => ({
  speakJobText: jest.fn(),
  stopSpeaking: jest.fn(),
}));

jest.mock('../api/payments', () => ({
  ...jest.requireActual<typeof import('../api/payments')>('../api/payments'),
  getBookingPayment: jest.fn(),
  initiateBookingCheckout: jest.fn(),
}));

let mockFeatures = {
  wageGuaranteeEnabled: true,
  disputesEnabled: false,
  workPassportEnabled: false,
  myCrewEnabled: false,
  crewLeadEnabled: false,
  voiceUxEnabled: false,
  whatsappNotificationsEnabled: false,
  financialPartnerExportEnabled: false,
};

jest.mock('../hooks/useAppConfig', () => ({
  useAppConfig: () => ({
    config: null,
    features: mockFeatures,
    loaded: true,
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  useAppLanguage.setState({ language: 'en' });
  mockFeatures = {
    wageGuaranteeEnabled: true,
    disputesEnabled: false,
    workPassportEnabled: false,
    myCrewEnabled: false,
    crewLeadEnabled: false,
    voiceUxEnabled: false,
    whatsappNotificationsEnabled: false,
    financialPartnerExportEnabled: false,
  };
});

afterEach(async () => {
  await cleanup();
});

test('DICTIONARY covers non-empty en, ta, kn, and hi entries for every translation key', () => {
  for (const [key, entry] of Object.entries(DICTIONARY)) {
    expect(entry.en.trim().length).toBeGreaterThan(0);
    expect(entry.ta.trim().length).toBeGreaterThan(0);
    expect(entry.kn.trim().length).toBeGreaterThan(0);
    expect(entry.hi.trim().length).toBeGreaterThan(0);
    expect(key).toBeTruthy();
  }
});

test('VoiceSearchBar renders nothing when voiceUxEnabled=false and handles Tamil speech + trade chips when enabled', async () => {
  const onSelect = jest.fn();
  const { toJSON } = await render(
    <VoiceSearchBar onSelectTradeIntent={onSelect} />,
  );
  expect(toJSON()).toBeNull();

  await cleanup();
  mockFeatures.voiceUxEnabled = true;
  useAppLanguage.setState({ language: 'ta' });
  await render(<VoiceSearchBar onSelectTradeIntent={onSelect} />);

  expect(screen.getByText('எளிய தமிழ் குரல் & சின்னத் தேடல்')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'சத்தமாகக் கேள்' }));
  expect(speech.speakJobText).toHaveBeenCalledWith(
    expect.stringContaining('கோவை எலெக்ட்ரீஷியன்'),
    'ta',
    expect.any(Function),
  );

  await fireEvent.press(screen.getByRole('button', { name: /எலெக்ட்ரீஷியன்/ }));
  expect(onSelect).toHaveBeenCalledWith('ELECTRICIAN', 'Coimbatore');
});

test('BookingWageGuaranteeCard displays PENDING_REFUND in Tamil and triggers voice summary when enabled', async () => {
  mockFeatures.voiceUxEnabled = true;
  useAppLanguage.setState({ language: 'ta' });
  jest.mocked(paymentsApi.getBookingPayment).mockResolvedValue({
    contractId: 'c1',
    bookingId: 'b1',
    state: 'PENDING_REFUND',
    pricingBasis: 'FIXED_TOTAL',
    durationDays: 1,
    workerCount: 1,
    grossAmountPaise: 100_000,
    customerPayablePaise: 100_000,
    platformFeeBps: 800,
    platformFeeTotalPaise: 8_000,
    netWorkerTotalPaise: 92_000,
    fundedPaise: 100_000,
    releasedGrossPaise: 0,
    releasedFeePaise: 0,
    releasedWorkerPaise: 0,
    refundedPaise: 100_000,
    remainingHeldPaise: 0,
    isRepeatPair: false,
    feeMode: 'DEDUCT_FROM_GROSS',
    paymentDueAt: new Date(Date.now() + 900_000).toISOString(),
    transfers: [],
    ledgerEntries: [],
  });

  await render(<BookingWageGuaranteeCard bookingId="b1" isCustomer />);

  await waitFor(() => {
    expect(
      screen.getByText('பணம் திருப்பும் செயல்முறை தொடர்கிறது'),
    ).toBeTruthy();
  });

  await fireEvent.press(screen.getByRole('button', { name: 'சத்தமாகக் கேள்' }));
  expect(speech.speakJobText).toHaveBeenCalledWith(
    expect.stringContaining('கூலி பாதுகாக்கப்பட்டது'),
    'ta',
    expect.any(Function),
  );
});

test('LabourlyMyProfileScreen exposes WhatsApp opt-in consent switch only when showWhatsappOptIn is true', async () => {
  const onToggle = jest.fn();
  useAppLanguage.setState({ language: 'ta' });

  await render(
    <LabourlyMyProfileScreen
      user={{ fullName: 'Murugan', role: 'Customer', isPhoneVerified: true }}
      role="CUSTOMER"
      showWhatsappOptIn={false}
      onToggleWhatsappOptIn={onToggle}
    />,
  );
  expect(screen.queryByRole('switch')).toBeNull();

  await cleanup();
  await render(
    <LabourlyMyProfileScreen
      user={{ fullName: 'Murugan', role: 'Customer', isPhoneVerified: true }}
      role="CUSTOMER"
      showWhatsappOptIn
      whatsappOptIn={false}
      onToggleWhatsappOptIn={onToggle}
    />,
  );

  const toggle = screen.getByRole('switch', {
    name: 'WhatsApp வேலை & கூலி தகவல்',
  });
  expect(toggle.props.accessibilityState.checked).toBe(false);
  await fireEvent.press(toggle);
  expect(onToggle).toHaveBeenCalledWith(true);
});
