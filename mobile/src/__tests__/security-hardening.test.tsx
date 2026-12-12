import React from 'react';
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthImage } from '../components/AuthImage';
import {
  CallProvider,
  useOptionalCallController,
} from '../components/chat/CallContext';
import { storeCredentials } from '../auth/credentials';
import { useSession } from '../auth/session';
import { uploadVoiceNote } from '../utils/audioRecorder';
import { subscribeChatStream } from '../utils/chatStream';
import { reportClientError, scrubSensitiveText } from '../utils/errorReporter';

const mockSecureMap = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureMap.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, val: string) => {
    mockSecureMap.set(key, val);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureMap.delete(key);
  }),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 7,
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

const clients: QueryClient[] = [];

beforeEach(() => {
  mockSecureMap.clear();
});

afterEach(async () => {
  await act(async () => {
    const active = clients.splice(0);
    await Promise.all(active.map((c) => c.cancelQueries()));
    active.forEach((c) => c.clear());
    await cleanup();
  });
  jest.restoreAllMocks();
  delete process.env.EXPO_PUBLIC_ERROR_WEBHOOK;
});

describe('Security hardening checks', () => {
  test('scrubs JWTs, emails, phone numbers, and sensitive keys from error reports', () => {
    const sample =
      'Authorization Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig failed for +919876543210 user.test@gmail.com';
    const scrubbed = scrubSensitiveText(sample);
    expect(scrubbed).not.toContain('eyJhbGciOi');
    expect(scrubbed).not.toContain('+919876543210');
    expect(scrubbed).not.toContain('user.test@gmail.com');

    process.env.EXPO_PUBLIC_ERROR_WEBHOOK = 'https://logs.example.invalid/hook';
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true } as Response);

    reportClientError(
      new Error('Token leaked eyJhbGciOiJIUzI1NiJ9.eyJhIjoxfQ.xyz'),
      {
        phone: '+919988776655',
        refreshToken: 'secret-refresh-token',
        screen: 'ChatScreen',
      },
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(
      (fetchSpy.mock.calls[0]?.[1]?.body as string) ?? '{}',
    ) as {
      message: string;
      context: Record<string, string>;
    };
    expect(body.message).toContain('[REDACTED_JWT]');
    expect(body.context.phone).toBe('[REDACTED]');
    expect(body.context.refreshToken).toBe('[REDACTED]');
    expect(body.context.screen).toBe('ChatScreen');
  });

  test('uploadVoiceNote uses apiFetch with FormData intact and refreshes after 401', async () => {
    await storeCredentials({
      accessToken: 'expired-access',
      refreshToken: 'valid-refresh',
    });

    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => '',
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            accessToken: 'fresh-access',
            refreshToken: 'new-refresh',
          }),
        json: async () => ({
          accessToken: 'fresh-access',
          refreshToken: 'new-refresh',
        }),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        text: async () => JSON.stringify({ url: '/api/v1/media/voice-999' }),
        json: async () => ({ url: '/api/v1/media/voice-999' }),
      } as unknown as Response);

    const url = await uploadVoiceNote(
      {
        uri: 'file:///tmp/clip.m4a',
        mimeType: 'audio/mp4',
        durationSec: 4,
      },
      'thread-42',
    );

    expect(url).toBe('/api/v1/media/voice-999');
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    const uploadHeaders = new Headers(
      fetchSpy.mock.calls[2]?.[1]?.headers as HeadersInit,
    );
    expect(uploadHeaders.get('Authorization')).toBe('Bearer fresh-access');
    expect(uploadHeaders.get('Content-Type')).toBeNull();
  });

  test('subscribeChatStream stops reconnecting on 403 Forbidden', async () => {
    await storeCredentials({
      accessToken: 'token-1',
      refreshToken: 'refresh-1',
    });
    const statusChanges: boolean[] = [];
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 403,
    } as Response);

    const unsubscribe = subscribeChatStream('token-1', jest.fn(), (connected) =>
      statusChanges.push(connected),
    );

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(statusChanges).toContain(false));
    unsubscribe();
  });

  test('AuthImage attaches Bearer header for protected own-origin media only', async () => {
    await storeCredentials({
      accessToken: 'media-access-token',
      refreshToken: 'media-refresh-token',
    });

    await render(
      <AuthImage
        uri="/api/v1/media/11111111-1111-1111-1111-111111111111"
        accessibilityLabel="Protected chat photo"
      />,
    );
    await waitFor(() => {
      const img = screen.getByLabelText('Protected chat photo');
      expect(img.props.source).toEqual({
        uri: expect.stringContaining(
          '/api/v1/media/11111111-1111-1111-1111-111111111111',
        ),
        headers: { Authorization: 'Bearer media-access-token' },
      });
    });

    await render(
      <AuthImage
        uri="https://cdn.example.com/public.jpg"
        accessibilityLabel="External public photo"
      />,
    );
    const extImg = screen.getByLabelText('External public photo');
    expect(extImg.props.source).toEqual({
      uri: 'https://cdn.example.com/public.jpg',
    });
  });

  test('CallProvider resets active/ringing state immediately when session logs out', async () => {
    useSession.setState({
      session: {
        userId: 'user-active-call',
        phone: '+919000000010',
        roles: ['CUSTOMER'],
        fullName: 'Active Caller',
        onboardingState: 'COMPLETED',
        onboardingStep: null,
      },
      isLoading: false,
    });

    const controllerRef: {
      current: ReturnType<typeof useOptionalCallController>;
    } = { current: null };
    function Harness() {
      controllerRef.current = useOptionalCallController();
      return null;
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    clients.push(queryClient);

    await render(
      <QueryClientProvider client={queryClient}>
        <CallProvider>
          <Harness />
        </CallProvider>
      </QueryClientProvider>,
    );

    await act(async () => {
      controllerRef.current?.receiveIncomingCall({
        id: 'call-logout-test',
        threadId: 'th-1',
        bookingId: 'bk-1',
        callerId: 'other-user',
        calleeId: 'user-active-call',
        peerName: 'Worker',
        requirementTitle: 'Plumbing',
        callType: 'VOICE',
        status: 'RINGING',
        startedAt: new Date().toISOString(),
        signals: [],
      });
    });

    expect(controllerRef.current?.phase).toBe('incoming_ringing');
    expect(controllerRef.current?.activeCall?.id).toBe('call-logout-test');

    await act(async () => {
      useSession.setState({ session: null, isLoading: false });
    });

    await waitFor(() => {
      expect(controllerRef.current?.phase).toBe('idle');
      expect(controllerRef.current?.activeCall).toBeNull();
    });
  });
});
