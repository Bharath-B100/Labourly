import { AnimatedPressable } from './ui';
import { ScrollView, Text, View } from 'react-native';
import { useAppLanguage } from '../hooks/useAppLanguage';

function buildNext14Days(): { iso: string; dayName: string; dayNum: string }[] {
  const days: { iso: string; dayName: string; dayNum: string }[] = [];
  const today = new Date();
  for (let i = 0; i < 14; i++) {
    const d = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + i,
    );
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    days.push({
      iso: `${yyyy}-${mm}-${dd}`,
      dayName: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      dayNum: String(d.getDate()),
    });
  }
  return days;
}

export function WorkerBusyCalendar({
  blockedDates,
  updatingDate,
  onToggleDate,
}: {
  blockedDates: string[];
  updatingDate?: string | null;
  onToggleDate: (dateIso: string, makeAvailable: boolean) => void;
}) {
  const { language } = useAppLanguage();
  const days = buildNext14Days();
  const blockedSet = new Set(blockedDates);

  return (
    <View
      style={{
        backgroundColor: '#FFFFFF',
        borderColor: '#D1D5DB',
        borderWidth: 1.5,
        borderRadius: 16,
        padding: 16,
        gap: 10,
      }}
    >
      <View>
        <Text style={{ fontSize: 15.5, fontWeight: '800', color: '#202326' }}>
          📅{' '}
          {language === 'ta'
            ? 'விடுமுறை / பிஸி நாட்கள் (Busy-Date Calendar)'
            : 'My Busy-Date Calendar (Next 14 Days)'}
        </Text>
        <Text style={{ fontSize: 12.5, color: '#4B5563', marginTop: 2 }}>
          {language === 'ta'
            ? 'வேலை உள்ள நாளைத் தொட்டு சிவப்பு (Busy) என மாற்றவும்.'
            : 'Tap any date to mark yourself Busy 🔴 or Free 🟢.'}
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {days.map((d) => {
          const isBusy = blockedSet.has(d.iso);
          const isUpdating = updatingDate === d.iso;
          return (
            <AnimatedPressable
              key={d.iso}
              accessibilityRole="button"
              accessibilityLabel={`${d.iso} ${isBusy ? 'Busy' : 'Free'}`}
              disabled={isUpdating}
              onPress={() => onToggleDate(d.iso, isBusy)}
              style={{
                width: 60,
                minHeight: 74,
                borderRadius: 14,
                borderWidth: 2,
                borderColor: isBusy ? '#DC2626' : '#16A34A',
                backgroundColor: isBusy ? '#FEF2F2' : '#ECFDF5',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                opacity: isUpdating ? 0.6 : 1,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: isBusy ? '#991B1B' : '#065F46',
                }}
              >
                {d.dayName}
              </Text>
              <Text
                style={{
                  fontSize: 18,
                  fontWeight: '800',
                  color: '#202326',
                }}
              >
                {d.dayNum}
              </Text>
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: '800',
                  color: isBusy ? '#DC2626' : '#15803D',
                }}
              >
                {isBusy ? 'Busy' : 'Free'}
              </Text>
            </AnimatedPressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
