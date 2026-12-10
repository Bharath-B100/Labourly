import {
  fireEvent,
  render,
  screen,
  waitFor,
  cleanup,
} from '@testing-library/react-native';
import { Alert } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RequirementCard } from '../components/RequirementCard';
import { IntroCarousel } from '../components/IntroCarousel';
import { FriendlyErrorBanner } from '../components/FriendlyErrorBanner';
import { LabourlyMyProfileScreen } from '../components/LabourlyMyProfileScreen';
import { ChatHeaderButton } from '../components/ChatHeaderButton';
import { BookingReviewCard } from '../components/BookingReviewCard';
import { WorkerBusyCalendar } from '../components/WorkerBusyCalendar';
import { WorkerCard } from '../components/WorkerCard';
import { PhotoGalleryStrip } from '../components/PhotoGalleryStrip';
import OpportunityDetailsScreen from '../app/(worker)/opportunity/[id]';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { useSession } from '../auth/session';
import { apiJson } from '../api/client';
import { submitQuote, getMyQuotes } from '../api/quotations';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'req-carp-1' }),
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('../api/client', () => ({
  apiJson: jest.fn(),
}));

jest.mock('../api/quotations', () => ({
  submitQuote: jest.fn(),
  getMyQuotes: jest.fn(),
  withdrawQuote: jest.fn(),
  editQuote: jest.fn(),
}));

const mockAlert = jest.spyOn(Alert, 'alert');

beforeEach(() => {
  jest.clearAllMocks();
  useAppLanguage.setState({ language: 'en' });
  mockAlert.mockImplementation(() => {});
});

afterEach(async () => {
  await cleanup();
});

const carpenterRequirement = {
  id: 'req-carp-1',
  title: 'Teak Door Frame Repair',
  trade: 'CARPENTER',
  description: '2 bedroom wooden doors need hinges and planing',
  skills: ['Woodwork'],
  city: 'Krishnagiri',
  district: 'Krishnagiri',
  state: 'Tamil Nadu',
  workerCount: 2,
  status: 'OPEN',
  startsAt: new Date(Date.now() + 86400000).toISOString(),
  endsAt: new Date(Date.now() + 3 * 86400000).toISOString(),
  createdAt: new Date().toISOString(),
};

describe('Villager Carpenter Accessible UI/UX', () => {
  test('RequirementCard supports Read-Aloud audio summary in Tamil and shows payment escrow badge', async () => {
    useAppLanguage.setState({ language: 'ta' });

    await render(<RequirementCard requirement={carpenterRequirement} />);

    // Agreed wage badge in Tamil
    expect(
      screen.getByText(
        'Labourly-ல் பணம் செலுத்தும் வசதி இன்னும் கிடைக்கவில்லை',
      ),
    ).toBeTruthy();

    // Tap Listen to Job button
    await fireEvent.press(
      screen.getByLabelText('Listen to Teak Door Frame Repair'),
    );

    // Spoken Tamil summary appears
    await waitFor(() => {
      expect(
        screen.getByText(
          /Teak Door Frame Repair\. CARPENTER வேலை\. இடம்: Krishnagiri/,
        ),
      ).toBeTruthy();
    });
  });

  test('OpportunityDetailsScreen lets carpenter use wage presets, steppers, quick chips, and voice note without typing', async () => {
    (apiJson as jest.Mock).mockResolvedValue(carpenterRequirement);
    (getMyQuotes as jest.Mock).mockResolvedValue([]);
    (submitQuote as jest.Mock).mockResolvedValue({});

    await render(<OpportunityDetailsScreen />);

    await waitFor(() => {
      expect(screen.getByText('Teak Door Frame Repair')).toBeTruthy();
    });

    // Payment availability is stated honestly; escrow is not offered yet.
    expect(
      screen.getByText(/Payment handling is not available in Labourly yet/),
    ).toBeTruthy();

    // Tap quick wage preset ₹750 and stepper +₹100 -> ₹850
    await fireEvent.press(screen.getByLabelText('Set amount ₹750'));
    await fireEvent.press(
      screen.getByLabelText('Increase amount by 100 rupees'),
    );
    expect(screen.getByTestId('amount-input').props.value).toBe('850');

    // Record and stop voice note
    await fireEvent.press(screen.getByLabelText('Record Voice Note'));
    await fireEvent.press(screen.getByLabelText('Stop Voice Recording'));
    await waitFor(() => {
      expect(screen.getByText(/Voice note attached/)).toBeTruthy();
    });

    // Tap quick carpenter phrase chip
    await fireEvent.press(screen.getByText('🛠️ All tools ready'));

    // Submit quote
    await fireEvent.press(screen.getByText('Send Quote'));

    await waitFor(() => {
      expect(submitQuote).toHaveBeenCalledWith(
        'req-carp-1',
        expect.objectContaining({
          amount: 850,
          pricingBasis: 'PER_DAY',
          workerNote: expect.stringContaining('Voice Note Attached'),
        }),
      );
    });
  });

  test('IntroCarousel allows choosing regional language on first screen', async () => {
    await render(<IntroCarousel onContinue={jest.fn()} />);

    await fireEvent.press(screen.getByLabelText('Switch language to Tamil'));

    await waitFor(() => {
      expect(
        screen.getByText(
          /உங்கள் மாவட்டத்தில் திறமையான தொழிலாளர்களைத் தேடுங்கள்/,
        ),
      ).toBeTruthy();
      expect(screen.getByText(/நம்பகமான ஆட்கள்/)).toBeTruthy();
      expect(screen.getByText(/உள்ளூர் திறமைகள்/)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'தொடர்க' })).toBeTruthy();
      expect(
        screen.getByRole('button', {
          name: 'உள்நுழையவும் அல்லது அறிமுகத்தைத் தவிர்க்கவும்',
        }),
      ).toBeTruthy();
    });

    await fireEvent.press(screen.getByRole('button', { name: 'தொடர்க' }));
    expect(screen.getByText(/உங்கள் வேலை/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'முந்தையது' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'தொடர்க' }));
    expect(screen.getByText(/உங்கள் அடுத்த/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'தொடங்குங்கள்' })).toBeTruthy();
  });

  test('FriendlyErrorBanner displays calm bilingual guidance on slow network error', async () => {
    useAppLanguage.setState({ language: 'ta' });
    const retry = jest.fn();

    await render(
      <FriendlyErrorBanner error="Network request failed" onRetry={retry} />,
    );

    expect(screen.getByText('இணைய இணைப்பு மெதுவாக உள்ளது')).toBeTruthy();
    await fireEvent.press(screen.getByText('Retry'));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  test('Worker profile shows one-tap Availability toggle, Earnings Notebook, and WhatsApp Share button', async () => {
    useAppLanguage.setState({ language: 'ta' });
    const onToggleAvailability = jest.fn();
    const onShareProfile = jest.fn();

    await render(
      <LabourlyMyProfileScreen
        role="WORKER"
        user={{
          fullName: 'Murugan',
          phone: '+919876543210',
          role: 'Worker',
          isPhoneVerified: true,
          availability: 'AVAILABLE',
          city: 'Krishnagiri',
          district: 'Krishnagiri',
          state: 'Tamil Nadu',
        }}
        onToggleAvailability={onToggleAvailability}
        earningsSummary={{
          completedCount: 6,
          activeCount: 2,
          totalEarned: 4800,
        }}
        onShareProfile={onShareProfile}
      />,
    );

    // Earnings notebook values
    expect(screen.getByText(/என் வருமானக் கணக்கு/)).toBeTruthy();
    expect(screen.getByText('₹4,800')).toBeTruthy();
    expect(screen.getByText('6')).toBeTruthy();

    // One-tap availability switch
    await fireEvent.press(
      screen.getByLabelText('Toggle daily work availability'),
    );
    expect(onToggleAvailability).toHaveBeenCalledWith('BUSY');

    // Share My Worker Card button
    await fireEvent.press(screen.getByLabelText('Share My Worker Card'));
    expect(onShareProfile).toHaveBeenCalledTimes(1);
  });

  test('ChatHeaderButton routes Worker and Customer to their respective chat screens', async () => {
    await render(<ChatHeaderButton role="WORKER" />);
    await fireEvent.press(screen.getByLabelText('Open chat'));
    expect(mockPush).toHaveBeenLastCalledWith('/(worker)/chat');

    await cleanup();

    await render(<ChatHeaderButton role="CUSTOMER" />);
    await fireEvent.press(screen.getByLabelText('Open chat'));
    expect(mockPush).toHaveBeenLastCalledWith('/(customer)/chat');
  });

  test('ChatHeaderButton displays live unread message badge when authenticated', async () => {
    useSession.setState({
      session: {
        userId: 'worker-unread-test',
        phone: '+919876543210',
        fullName: 'Murugan',
        roles: ['WORKER'],
        onboardingState: 'COMPLETED',
        onboardingStep: null,
      },
      isLoading: false,
    });
    (apiJson as jest.Mock).mockResolvedValue([
      { threadId: 'th-1', unreadCount: 2 },
      { threadId: 'th-2', unreadCount: 1 },
    ]);

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });

    await render(
      <QueryClientProvider client={client}>
        <ChatHeaderButton role="WORKER" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('3')).toBeTruthy();
    });
    client.clear();
  });

  test('BookingReviewCard submits a 5-star review with compliment chip cleanly', async () => {
    (apiJson as jest.Mock)
      .mockResolvedValueOnce(null) // getMyBookingReview -> no existing review
      .mockResolvedValueOnce({
        id: 'rev-1',
        bookingId: 'bk-99',
        reviewerId: 'cust-1',
        reviewerName: 'Bharath',
        revieweeId: 'worker-1',
        rating: 5,
        comment: '⏰ On-time arrival',
        createdAt: new Date().toISOString(),
      });

    await render(
      <BookingReviewCard bookingId="bk-99" revieweeName="Murugan" />,
    );

    await waitFor(() => {
      expect(screen.getByText('⭐ Rate Murugan')).toBeTruthy();
    });

    await fireEvent.press(screen.getByLabelText('Rate 5 stars'));
    await fireEvent.press(screen.getByText('⏰ On-time arrival'));
    await fireEvent.press(screen.getByText('Submit Review'));

    await waitFor(() => {
      expect(apiJson).toHaveBeenCalledWith(
        '/api/v1/bookings/bk-99/review',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ rating: 5, comment: '⏰ On-time arrival' }),
        }),
      );
      expect(screen.getByText('⭐ Your Verified Review (5/5)')).toBeTruthy();
    });
  });

  test('WorkerBusyCalendar toggles Free and Busy dates cleanly', async () => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const todayIso = `${yyyy}-${mm}-${dd}`;
    const onToggleDate = jest.fn();

    await render(
      <WorkerBusyCalendar
        blockedDates={[todayIso]}
        onToggleDate={onToggleDate}
      />,
    );

    const todayBtn = screen.getByLabelText(`${todayIso} Busy`);
    await fireEvent.press(todayBtn);
    expect(onToggleDate).toHaveBeenCalledWith(todayIso, true);
  });

  test('WorkerCard displays verified average rating when reviews exist', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });

    await render(
      <QueryClientProvider client={client}>
        <WorkerCard
          worker={{
            id: 'w-rated-1',
            name: 'Selvam',
            workerType: 'INDIVIDUAL',
            trade: 'Carpenter',
            skills: ['Doors'],
            experienceYears: 8,
            availability: 'AVAILABLE',
            city: 'Krishnagiri',
            district: 'Krishnagiri',
            state: 'Tamil Nadu',
            verificationStatus: 'APPROVED',
            averageRating: 4.8,
            reviewCount: 5,
          }}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('⭐ 4.8 (5 reviews)')).toBeTruthy();
    client.clear();
  });

  test('PhotoGalleryStrip shows uploaded images and add trigger', async () => {
    const onAdd = jest.fn();
    await render(
      <PhotoGalleryStrip
        title="Work Photos"
        photos={[
          {
            id: 'img-1',
            ownerId: 'w-1',
            entityType: 'WORKER_PORTFOLIO',
            contentType: 'image/jpeg',
            fileSize: 24000,
            url: '/api/v1/media/img-1',
            createdAt: new Date().toISOString(),
          },
        ]}
        onAddPhoto={onAdd}
      />,
    );

    expect(screen.getByText('📷 Work Photos')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Add photo to Work Photos'));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });
});
