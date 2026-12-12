import { Alert, Pressable, Text as RNText } from 'react-native';
import { useSession } from '../auth/session';
import {
  act,
  fireEvent,
  render,
  screen,
  cleanup,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  CallProvider,
  useOptionalCallController,
} from '../components/chat/CallContext';
import { LabourlyLiveChat } from '../components/LabourlyLiveChat';
import * as chatApi from '../api/chat';
import * as callsApi from '../api/calls';
import * as quotationsApi from '../api/quotations';
import * as audioRecorder from '../utils/audioRecorder';
import * as chatAudio from '../utils/chatAudio';
import * as webrtcCall from '../utils/webrtcCall';
import * as imagePicker from '../utils/imagePicker';

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));

const clients: QueryClient[] = [];
afterEach(async () => {
  await act(async () => {
    const active = clients.splice(0);
    await Promise.all(active.map((client) => client.cancelQueries()));
    active.forEach((client) => client.clear());
    await cleanup();
  });
  jest.restoreAllMocks();
});

const mockThreadDetail: chatApi.ChatThreadDetail = {
  threadId: 'th-123',
  bookingId: 'bk-456',
  requirementTitle: 'Bathroom Plumbing & Pipe Replacement',
  otherUserName: 'Shankar & Co. Plumbing Team',
  myRole: 'CUSTOMER',
  workerType: 'TEAM',
  teamName: 'Shankar & Co. Plumbing Team',
  teamSize: 4,
  tradeName: 'Plumbing',
  messages: [
    {
      id: 'msg-1',
      senderId: 'worker-uuid',
      senderName: 'Shankar & Co. Plumbing Team',
      body: 'Hello! We have reviewed your bathroom plumbing requirement.',
      sentAt: new Date().toISOString(),
      readByMe: true,
      messageType: 'TEXT',
    },
    {
      id: 'msg-2',
      senderId: 'worker-uuid',
      senderName: 'Shankar & Co. Plumbing Team',
      body: 'Voice call ended · 1m 45s',
      sentAt: new Date().toISOString(),
      readByMe: true,
      messageType: 'CALL_LOG',
      callType: 'VOICE',
      callStatus: 'COMPLETED',
      mediaDurationSec: 105,
    },
  ],
};

async function renderWithClient(
  ui: React.ReactElement,
  threads: chatApi.ChatThreadSummary[] = [],
) {
  useSession.setState({
    session: {
      userId: 'customer-test',
      phone: '+919000000001',
      roles: ['CUSTOMER'],
      fullName: 'Fictional Customer',
      onboardingState: 'COMPLETED',
      onboardingStep: null,
    },
    isLoading: false,
  });
  jest.spyOn(chatApi, 'getChatThreads').mockResolvedValue(threads);
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  clients.push(queryClient);
  return await render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

describe('Labourly Messaging, Voice Notes & Real In-App Calling', () => {
  test('renders contact header, privacy banner, call card, and safety inside details sheet', async () => {
    jest
      .spyOn(chatApi, 'openChatForBooking')
      .mockResolvedValue(mockThreadDetail);
    jest.spyOn(chatApi, 'getChatThread').mockResolvedValue(mockThreadDetail);
    jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);

    await renderWithClient(<LabourlyLiveChat initialBookingId="bk-456" />);

    await waitFor(() => {
      expect(screen.getByLabelText('Voice Call')).toBeTruthy();
    });

    expect(
      screen.getByText('Private booking chat · Zero phone-number sharing'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Voice Call')).toBeTruthy();
    expect(screen.getByLabelText('Video Call')).toBeTruthy();
    expect(screen.getByLabelText('View Team & Project Details')).toBeTruthy();

    expect(screen.getByText('Voice call ended · 1m 45s')).toBeTruthy();
    expect(screen.getByText('Call back')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('View Team & Project Details'));
    await waitFor(() => {
      expect(screen.getByText('Team & Work Info')).toBeTruthy();
    });
    expect(screen.getByText('TEAM SIZE (4 Workers)')).toBeTruthy();
    expect(screen.getByText('Zero-Number Sharing Security')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Conversation safety' }),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Close Details' }));
  });

  test('starts a real WebRTC voice or video call, toggles mute, and ends with server cleanup', async () => {
    jest
      .spyOn(chatApi, 'openChatForBooking')
      .mockResolvedValue(mockThreadDetail);
    jest.spyOn(chatApi, 'getChatThread').mockResolvedValue(mockThreadDetail);
    jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);
    jest.spyOn(webrtcCall, 'isRtcCallingSupported').mockReturnValue(true);
    jest
      .spyOn(webrtcCall, 'ensureCallPermissions')
      .mockResolvedValue({ granted: true, blocked: false });
    jest
      .spyOn(callsApi, 'getCallIceServers')
      .mockResolvedValue([{ urls: ['stun:stun.l.google.com:19302'] }]);
    jest
      .spyOn(webrtcCall, 'createRtcOffer')
      .mockResolvedValue('v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n');
    const startSpy = jest
      .spyOn(callsApi, 'startCallSession')
      .mockResolvedValue({
        id: 'call-1',
        threadId: 'th-123',
        bookingId: 'bk-456',
        callerId: 'customer-test',
        calleeId: 'worker-uuid',
        peerName: 'Shankar & Co. Plumbing Team',
        requirementTitle: 'Bathroom Plumbing & Pipe Replacement',
        callType: 'VIDEO',
        status: 'RINGING',
        startedAt: new Date().toISOString(),
        signals: [],
      });
    jest.spyOn(callsApi, 'getCallSessionState').mockResolvedValue({
      id: 'call-1',
      threadId: 'th-123',
      bookingId: 'bk-456',
      callerId: 'customer-test',
      calleeId: 'worker-uuid',
      peerName: 'Shankar & Co. Plumbing Team',
      requirementTitle: 'Bathroom Plumbing & Pipe Replacement',
      callType: 'VIDEO',
      status: 'RINGING',
      startedAt: new Date().toISOString(),
      signals: [],
    });
    const muteSpy = jest.spyOn(webrtcCall, 'setRtcMuted').mockResolvedValue();
    const endSpy = jest.spyOn(callsApi, 'endCallSession').mockResolvedValue({
      id: 'call-1',
      threadId: 'th-123',
      bookingId: 'bk-456',
      callerId: 'customer-test',
      calleeId: 'worker-uuid',
      peerName: 'Shankar & Co. Plumbing Team',
      requirementTitle: 'Bathroom Plumbing & Pipe Replacement',
      callType: 'VIDEO',
      status: 'CANCELLED',
      startedAt: new Date().toISOString(),
      signals: [],
    });
    const rtcEndSpy = jest
      .spyOn(webrtcCall, 'endRtcSession')
      .mockResolvedValue();

    await renderWithClient(<LabourlyLiveChat initialBookingId="bk-456" />);
    await screen.findByText(
      'Hello! We have reviewed your bathroom plumbing requirement.',
    );

    await fireEvent.press(screen.getByLabelText('Video Call'));

    await waitFor(() => expect(startSpy).toHaveBeenCalledTimes(1));
    expect(startSpy).toHaveBeenCalledWith(
      'th-123',
      'VIDEO',
      'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n',
    );
    await waitFor(() => expect(screen.getByText('Ringing…')).toBeTruthy());
    expect(screen.getByLabelText('Mute microphone')).toBeTruthy();
    expect(screen.getByLabelText('Switch camera')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Mute microphone'));
    expect(muteSpy).toHaveBeenCalledWith(true);

    await fireEvent.press(screen.getByLabelText('End Call'));
    await waitFor(() => expect(endSpy).toHaveBeenCalledWith('call-1'));
    expect(rtcEndSpy).toHaveBeenCalled();
  });

  test('reports honest update message when native WebRTC module is absent on older build', async () => {
    jest
      .spyOn(chatApi, 'openChatForBooking')
      .mockResolvedValue(mockThreadDetail);
    jest.spyOn(chatApi, 'getChatThread').mockResolvedValue(mockThreadDetail);
    jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);
    jest.spyOn(webrtcCall, 'isRtcCallingSupported').mockReturnValue(false);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    await renderWithClient(<LabourlyLiveChat initialBookingId="bk-456" />);
    await screen.findByText(
      'Hello! We have reviewed your bathroom plumbing requirement.',
    );

    await fireEvent.press(screen.getByLabelText('Voice Call'));
    expect(alert).toHaveBeenCalledWith(
      'Calling requires the updated Android build',
      expect.stringContaining('native WebRTC calling engine'),
    );
  });

  test('records, previews, uploads, and sends a real voice message + plays back audio', async () => {
    const threadWithVoice: chatApi.ChatThreadDetail = {
      ...mockThreadDetail,
      messages: [
        ...mockThreadDetail.messages,
        {
          id: 'msg-voice',
          senderId: 'worker-uuid',
          senderName: 'Shankar & Co. Plumbing Team',
          body: 'Voice note (0:12)',
          sentAt: new Date().toISOString(),
          readByMe: true,
          messageType: 'VOICE_NOTE',
          mediaUrl: '/api/v1/media/11111111-1111-1111-1111-111111111111',
          mediaDurationSec: 12,
        },
      ],
    };
    jest
      .spyOn(chatApi, 'openChatForBooking')
      .mockResolvedValue(threadWithVoice);
    jest.spyOn(chatApi, 'getChatThread').mockResolvedValue(threadWithVoice);
    jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);

    jest
      .spyOn(chatAudio, 'ensureMicrophonePermission')
      .mockResolvedValue({ granted: true, blocked: false });
    const startRec = jest
      .spyOn(chatAudio, 'startChatVoiceRecording')
      .mockResolvedValue();
    const stopRec = jest
      .spyOn(chatAudio, 'stopChatVoiceRecording')
      .mockResolvedValue({
        tooShort: false,
        clip: {
          uri: 'file:///cache/voice_test.m4a',
          mimeType: 'audio/mp4',
          durationSec: 6,
          fileSize: 8192,
        },
      });
    const uploadSpy = jest
      .spyOn(audioRecorder, 'uploadVoiceNote')
      .mockResolvedValue('/api/v1/media/22222222-2222-2222-2222-222222222222');
    const sendSpy = jest.spyOn(chatApi, 'sendChatMessage').mockResolvedValue({
      id: 'msg-voice-new',
      senderId: 'customer-test',
      senderName: 'Fictional Customer',
      body: 'Voice note (0:06)',
      sentAt: new Date().toISOString(),
      readByMe: true,
      messageType: 'VOICE_NOTE',
      mediaUrl: '/api/v1/media/22222222-2222-2222-2222-222222222222',
      mediaDurationSec: 6,
    });
    const playSpy = jest.spyOn(chatAudio, 'playChatAudio').mockResolvedValue();

    await renderWithClient(<LabourlyLiveChat initialBookingId="bk-456" />);
    await waitFor(() =>
      expect(screen.getByLabelText('Play voice note')).toBeTruthy(),
    );

    await fireEvent.press(screen.getByLabelText('Play voice note'));
    expect(playSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        '/api/v1/media/11111111-1111-1111-1111-111111111111',
      ),
      1,
      expect.any(Function),
    );

    await fireEvent.press(screen.getByLabelText('Record voice note'));
    await waitFor(() => expect(startRec).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('Stop voice note')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Stop voice note'));
    await waitFor(() => expect(stopRec).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByLabelText('Send voice note')).toBeTruthy(),
    );

    await fireEvent.press(screen.getByLabelText('Send voice note'));
    await waitFor(() => expect(uploadSpy).toHaveBeenCalledTimes(1));
    expect(sendSpy).toHaveBeenCalledWith(
      'th-123',
      'Voice note (0:06)',
      expect.stringMatching(/^[A-Za-z0-9_-]{16,80}$/),
      {
        messageType: 'VOICE_NOTE',
        mediaUrl: '/api/v1/media/22222222-2222-2222-2222-222222222222',
        mediaDurationSec: 6,
      },
    );
  });

  test('attaches and sends a real job-site photo via CHAT_IMAGE media upload', async () => {
    jest
      .spyOn(chatApi, 'openChatForBooking')
      .mockResolvedValue(mockThreadDetail);
    jest.spyOn(chatApi, 'getChatThread').mockResolvedValue(mockThreadDetail);
    jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);
    jest.spyOn(imagePicker, 'pickAndUploadPhoto').mockResolvedValue({
      id: '33333333-3333-3333-3333-333333333333',
      ownerId: 'customer-test',
      entityType: 'CHAT_IMAGE',
      entityId: 'th-123',
      contentType: 'image/jpeg',
      fileSize: 12000,
      url: '/api/v1/media/33333333-3333-3333-3333-333333333333',
      createdAt: new Date().toISOString(),
    });
    const sendSpy = jest.spyOn(chatApi, 'sendChatMessage').mockResolvedValue({
      ...mockThreadDetail.messages[0]!,
      id: 'msg-img',
      messageType: 'IMAGE',
      body: 'Leak under sink',
      mediaUrl: '/api/v1/media/33333333-3333-3333-3333-333333333333',
    });

    await renderWithClient(<LabourlyLiveChat initialBookingId="bk-456" />);
    await waitFor(() =>
      expect(screen.getByLabelText('Attach photo')).toBeTruthy(),
    );

    await fireEvent.press(screen.getByLabelText('Attach photo'));
    await waitFor(() =>
      expect(screen.getByText('Photo ready to send')).toBeTruthy(),
    );
    await fireEvent.changeText(
      screen.getByLabelText('Message text'),
      'Leak under sink',
    );
    await fireEvent.press(screen.getByLabelText('Send message'));

    await waitFor(() =>
      expect(sendSpy).toHaveBeenCalledWith(
        'th-123',
        'Leak under sink',
        expect.stringMatching(/^[A-Za-z0-9_-]{16,80}$/),
        {
          messageType: 'IMAGE',
          mediaUrl: '/api/v1/media/33333333-3333-3333-3333-333333333333',
        },
      ),
    );
  });

  test('cancels voice recording cleanly and alerts when recording is too short', async () => {
    jest
      .spyOn(chatApi, 'openChatForBooking')
      .mockResolvedValue(mockThreadDetail);
    jest.spyOn(chatApi, 'getChatThread').mockResolvedValue(mockThreadDetail);
    jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);
    jest
      .spyOn(chatAudio, 'ensureMicrophonePermission')
      .mockResolvedValue({ granted: true, blocked: false });
    jest.spyOn(chatAudio, 'startChatVoiceRecording').mockResolvedValue();
    const cancelRec = jest
      .spyOn(chatAudio, 'cancelChatVoiceRecording')
      .mockResolvedValue();
    jest
      .spyOn(chatAudio, 'stopChatVoiceRecording')
      .mockResolvedValue({ tooShort: true });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    await renderWithClient(<LabourlyLiveChat initialBookingId="bk-456" />);
    await waitFor(() =>
      expect(screen.getByLabelText('Record voice note')).toBeTruthy(),
    );

    await fireEvent.press(screen.getByLabelText('Record voice note'));
    await waitFor(() =>
      expect(screen.getByLabelText('Cancel voice recording')).toBeTruthy(),
    );
    await fireEvent.press(screen.getByLabelText('Cancel voice recording'));
    await waitFor(() => expect(cancelRec).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('Record voice note')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Record voice note'));
    await waitFor(() =>
      expect(screen.getByLabelText('Stop voice note')).toBeTruthy(),
    );
    await fireEvent.press(screen.getByLabelText('Stop voice note'));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Recording too short',
        'Record for at least 1 second to send a voice note.',
      ),
    );
  });

  test('inbox search filters conversations and displays unread badge counts', async () => {
    jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);
    const now = new Date().toISOString();
    const threads: chatApi.ChatThreadSummary[] = [
      {
        threadId: 'th-elec',
        bookingId: 'bk-elec',
        otherUserName: 'Rajesh Electricals',
        otherUserId: 'worker-1',
        role: 'CUSTOMER',
        requirementTitle: 'Panel Rewiring',
        lastMessage: 'Need circuit breaker rating',
        lastMessageAt: now,
        unreadCount: 3,
        workerType: 'INDIVIDUAL',
        tradeName: 'Electrical',
      },
      {
        threadId: 'th-carp',
        bookingId: 'bk-carp',
        otherUserName: 'Karthik Carpentry',
        otherUserId: 'worker-2',
        role: 'CUSTOMER',
        requirementTitle: 'Door Frame Repair',
        lastMessage: 'See you tomorrow morning',
        lastMessageAt: now,
        unreadCount: 0,
        workerType: 'TEAM',
        teamName: 'Karthik Crew',
        teamSize: 2,
        tradeName: 'Carpentry',
      },
    ];

    await renderWithClient(<LabourlyLiveChat />, threads);
    await screen.findByText('Rajesh Electricals');
    expect(screen.getByText('Karthik Carpentry')).toBeTruthy();
    expect(screen.getAllByText('3')).toHaveLength(2);

    await fireEvent.changeText(
      screen.getByLabelText('Search conversations'),
      'Electricals',
    );
    expect(screen.getByText('Rajesh Electricals')).toBeTruthy();
    expect(screen.queryByText('Karthik Carpentry')).toBeNull();
  });

  test('CallProvider incoming overlay accepts via WebRTC and declines via backend', async () => {
    jest.spyOn(webrtcCall, 'isRtcCallingSupported').mockReturnValue(true);
    jest
      .spyOn(webrtcCall, 'ensureCallPermissions')
      .mockResolvedValue({ granted: true, blocked: false });
    jest
      .spyOn(callsApi, 'getCallIceServers')
      .mockResolvedValue([{ urls: ['stun:stun.l.google.com:19302'] }]);
    const acceptOfferSpy = jest
      .spyOn(webrtcCall, 'acceptRtcOffer')
      .mockResolvedValue('v=answer-sdp');
    const answerSpy = jest
      .spyOn(callsApi, 'answerCallSession')
      .mockImplementation(async (callId) => ({
        id: callId,
        threadId: 'th-123',
        bookingId: 'bk-456',
        callerId: 'worker-uuid',
        calleeId: 'customer-test',
        peerName: 'Shankar & Co. Plumbing Team',
        requirementTitle: 'Bathroom Plumbing & Pipe Replacement',
        callType: 'VIDEO',
        status: 'ACTIVE',
        startedAt: new Date().toISOString(),
        answeredAt: new Date().toISOString(),
        signals: [],
      }));
    const declineSpy = jest
      .spyOn(callsApi, 'declineCallSession')
      .mockResolvedValue({
        id: 'call-in-2',
        threadId: 'th-123',
        bookingId: 'bk-456',
        callerId: 'worker-uuid',
        calleeId: 'customer-test',
        peerName: 'Shankar & Co. Plumbing Team',
        requirementTitle: 'Bathroom Plumbing & Pipe Replacement',
        callType: 'VOICE',
        status: 'DECLINED',
        startedAt: new Date().toISOString(),
        signals: [],
      });
    jest.spyOn(callsApi, 'endCallSession').mockResolvedValue({
      id: 'call-in-1',
      threadId: 'th-123',
      bookingId: 'bk-456',
      callerId: 'worker-uuid',
      calleeId: 'customer-test',
      peerName: 'Shankar & Co. Plumbing Team',
      requirementTitle: 'Bathroom Plumbing & Pipe Replacement',
      callType: 'VIDEO',
      status: 'ENDED',
      startedAt: new Date().toISOString(),
      signals: [],
    });
    jest.spyOn(webrtcCall, 'endRtcSession').mockResolvedValue();

    function IncomingTriggerHarness() {
      const controller = useOptionalCallController();
      return (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              controller?.receiveIncomingCall({
                id: 'call-in-1',
                threadId: 'th-123',
                bookingId: 'bk-456',
                callerId: 'worker-uuid',
                calleeId: 'customer-test',
                peerName: 'Shankar & Co. Plumbing Team',
                requirementTitle: 'Bathroom Plumbing & Pipe Replacement',
                callType: 'VIDEO',
                status: 'RINGING',
                offerSdp: 'v=offer-sdp',
                startedAt: new Date().toISOString(),
                signals: [],
              })
            }
          >
            <RNText>Trigger Incoming Video</RNText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              controller?.receiveIncomingCall({
                id: 'call-in-2',
                threadId: 'th-123',
                bookingId: 'bk-456',
                callerId: 'worker-uuid',
                calleeId: 'customer-test',
                peerName: 'Shankar & Co. Plumbing Team',
                requirementTitle: 'Bathroom Plumbing & Pipe Replacement',
                callType: 'VOICE',
                status: 'RINGING',
                offerSdp: 'v=offer-voice',
                startedAt: new Date().toISOString(),
                signals: [],
              })
            }
          >
            <RNText>Trigger Incoming Voice</RNText>
          </Pressable>
        </>
      );
    }

    await renderWithClient(
      <CallProvider>
        <IncomingTriggerHarness />
      </CallProvider>,
    );

    await fireEvent.press(screen.getByText('Trigger Incoming Video'));
    await screen.findByText('Incoming private video call');
    await fireEvent.press(screen.getByLabelText('Accept call'));

    await waitFor(() =>
      expect(acceptOfferSpy).toHaveBeenCalledWith(
        'VIDEO',
        'v=offer-sdp',
        [{ urls: ['stun:stun.l.google.com:19302'] }],
        expect.any(Object),
      ),
    );
    expect(answerSpy).toHaveBeenCalledWith('call-in-1', 'v=answer-sdp');
    await screen.findByLabelText('Mute microphone');

    await fireEvent.press(screen.getByLabelText('End Call'));
    await waitFor(() => expect(screen.queryByLabelText('End Call')).toBeNull());

    await fireEvent.press(screen.getByText('Trigger Incoming Voice'));
    await screen.findByText('Incoming private voice call');
    await fireEvent.press(screen.getByLabelText('Decline call'));
    await waitFor(() => expect(declineSpy).toHaveBeenCalledWith('call-in-2'));
    await waitFor(() =>
      expect(screen.queryByText('Incoming private voice call')).toBeNull(),
    );
  });
});

test('failed sends keep the draft and explain an uncertain network outcome', async () => {
  jest.spyOn(chatApi, 'openChatForBooking').mockResolvedValue(mockThreadDetail);
  jest.spyOn(chatApi, 'getChatThread').mockResolvedValue(mockThreadDetail);
  jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);
  const send = jest
    .spyOn(chatApi, 'sendChatMessage')
    .mockRejectedValue(new Error('offline'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderWithClient(<LabourlyLiveChat initialBookingId="bk-456" />);
  await screen.findByText(
    'Hello! We have reviewed your bathroom plumbing requirement.',
  );
  await fireEvent.changeText(
    screen.getByLabelText('Message text'),
    'Please confirm arrival',
  );
  await fireEvent.press(screen.getByLabelText('Send message'));
  await waitFor(() =>
    expect(alert).toHaveBeenCalledWith(
      'Message not confirmed',
      expect.stringContaining('draft is kept'),
    ),
  );
  expect(screen.getByLabelText('Message text').props.value).toBe(
    'Please confirm arrival',
  );
  expect(send).toHaveBeenCalledTimes(1);
  const firstKey = send.mock.calls[0]?.[2];
  expect(firstKey).toMatch(/^[A-Za-z0-9_-]{16,80}$/);
  await fireEvent.press(screen.getByLabelText('Send message'));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  expect(send.mock.calls[1]?.[2]).toBe(firstKey);
});

test('failed conversation loading never claims a successful connection and can retry', async () => {
  jest.spyOn(chatApi, 'openChatForBooking').mockResolvedValue(mockThreadDetail);
  const get = jest
    .spyOn(chatApi, 'getChatThread')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(mockThreadDetail);
  jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);
  await renderWithClient(<LabourlyLiveChat initialBookingId="bk-456" />);
  await screen.findByText(
    'Unable to load this conversation. Check your connection and booking access.',
  );
  expect(screen.queryByText(/Connected with/)).toBeNull();
  await fireEvent.press(screen.getByText('Retry conversation'));
  await screen.findByText(
    'Hello! We have reviewed your bathroom plumbing requirement.',
  );
  expect(get).toHaveBeenCalledTimes(2);
});

test('missing team size is not replaced by a fictional four-person team', async () => {
  const detail = { ...mockThreadDetail, teamSize: undefined };
  jest.spyOn(chatApi, 'openChatForBooking').mockResolvedValue(detail);
  jest.spyOn(chatApi, 'getChatThread').mockResolvedValue(detail);
  jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);
  await renderWithClient(<LabourlyLiveChat initialBookingId="bk-456" />);
  await screen.findByText(
    'Hello! We have reviewed your bathroom plumbing requirement.',
  );
  expect(screen.queryByText(/Team of 4/)).toBeNull();
  expect(screen.getByText(/Team size not provided/)).toBeTruthy();
});

test('pending sends reject repeated taps and preserve newly edited text', async () => {
  jest.spyOn(chatApi, 'openChatForBooking').mockResolvedValue(mockThreadDetail);
  jest.spyOn(chatApi, 'getChatThread').mockResolvedValue(mockThreadDetail);
  jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);
  let resolveSend!: (value: chatApi.ChatMessageView) => void;
  const send = jest.spyOn(chatApi, 'sendChatMessage').mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveSend = resolve;
      }),
  );
  await renderWithClient(<LabourlyLiveChat initialBookingId="bk-456" />);
  await screen.findByText(
    'Hello! We have reviewed your bathroom plumbing requirement.',
  );
  await fireEvent.changeText(
    screen.getByLabelText('Message text'),
    'First message',
  );
  await fireEvent.press(screen.getByLabelText('Send message'));
  await fireEvent.press(screen.getByLabelText('Send message'));
  expect(send).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(
    screen.getByLabelText('Message text'),
    'Next message draft',
  );
  await act(async () => {
    resolveSend({ ...mockThreadDetail.messages[0]!, body: 'First message' });
  });
  await waitFor(() =>
    expect(
      screen.getByLabelText('Send message').props.accessibilityState?.disabled,
    ).not.toBe(true),
  );
  expect(screen.getByLabelText('Message text').props.value).toBe(
    'Next message draft',
  );
});

test('worker chat empty state shows worker-specific CTAs instead of customer Find & Book Workers copy', async () => {
  jest.spyOn(quotationsApi, 'getMyBookings').mockResolvedValue([]);
  await renderWithClient(
    <LabourlyLiveChat
      role="WORKER"
      onGoToJobs={jest.fn()}
      onGoToWorkers={jest.fn()}
    />,
  );
  await screen.findByText('No active job conversations yet');
  expect(screen.getByText(/to your customer directly here/)).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Browse Open Opportunities' }),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'View My Bookings' })).toBeTruthy();
  expect(screen.queryByText('Find & Book Workers')).toBeNull();
});
