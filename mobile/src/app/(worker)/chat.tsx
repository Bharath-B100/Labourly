import { useRouter, useLocalSearchParams } from 'expo-router';
import { LabourlyLiveChat } from '../../components/LabourlyLiveChat';
export default function WorkerChat() {
  const router = useRouter();
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  return (
    <LabourlyLiveChat
      initialBookingId={bookingId}
      role="WORKER"
      onBack={() =>
        router.canGoBack?.()
          ? router.back()
          : router.replace('/(worker)/opportunities')
      }
      onGoToJobs={() => router.push('/(worker)/bookings')}
      onGoToWorkers={() => router.push('/(worker)/opportunities')}
      onGoToBookings={() => router.push('/(worker)/schedule')}
      onOpenBooking={(id) => router.push(`/(worker)/booking/${id}`)}
    />
  );
}
