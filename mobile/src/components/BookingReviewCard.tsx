import { useState, useEffect } from 'react';
import { View, Text, TextInput, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Action, AnimatedPressable } from './ui';
import {
  getMyBookingReview,
  submitBookingReview,
  type ReviewView,
} from '../api/reviews';

const COMPLIMENT_CHIPS = [
  '⏰ On-time arrival',
  '🔨 Clean quality work',
  '🤝 Polite & honest',
  '💰 Fair & clear pricing',
];

export function BookingReviewCard({
  bookingId,
  revieweeName,
}: {
  bookingId: string;
  revieweeName: string;
}) {
  const [loading, setLoading] = useState(true);
  const [existing, setExisting] = useState<ReviewView | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await getMyBookingReview(bookingId);
        if (active) setExisting(res);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [bookingId]);

  const handleSubmit = async () => {
    if (rating < 1 || rating > 5) {
      Alert.alert('Select rating', 'Please tap 1 to 5 stars first.');
      return;
    }
    setSubmitting(true);
    try {
      const saved = await submitBookingReview(bookingId, {
        rating,
        comment: comment.trim() || undefined,
      });
      setExisting(saved);
      Alert.alert('⭐ Thank you!', 'Your verified review has been saved.');
    } catch (e: any) {
      Alert.alert('Could not submit review', e?.message ?? 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderColor: '#D1D5DB',
          borderWidth: 1.5,
          borderRadius: 16,
          padding: 16,
          marginBottom: 14,
          alignItems: 'center',
        }}
      >
        <ActivityIndicator size="small" color="#202326" />
      </View>
    );
  }

  if (existing) {
    return (
      <View
        style={{
          backgroundColor: '#FFFBEB',
          borderColor: '#F59E0B',
          borderWidth: 1.5,
          borderRadius: 16,
          padding: 16,
          marginBottom: 14,
          gap: 6,
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: '800', color: '#202326' }}>
          ⭐ Your Verified Review ({existing.rating}/5)
        </Text>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {[1, 2, 3, 4, 5].map((star) => (
            <Ionicons
              key={star}
              name={star <= existing.rating ? 'star' : 'star-outline'}
              size={22}
              color="#D97706"
            />
          ))}
        </View>
        {existing.comment ? (
          <Text style={{ fontSize: 14, color: '#202326', marginTop: 4 }}>
            “{existing.comment}”
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View
      style={{
        backgroundColor: '#FFFFFF',
        borderColor: '#D1D5DB',
        borderWidth: 1.5,
        borderRadius: 16,
        padding: 16,
        marginBottom: 14,
        gap: 12,
      }}
    >
      <Text style={{ fontSize: 17, fontWeight: '800', color: '#202326' }}>
        ⭐ Rate {revieweeName}
      </Text>
      <Text style={{ fontSize: 13.5, color: '#4B5563' }}>
        Tap the stars below to share verified feedback for this completed job.
      </Text>

      {/* Big 5-Star Selector */}
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingHorizontal: 8,
        }}
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <AnimatedPressable
            key={star}
            accessibilityRole="button"
            accessibilityLabel={`Rate ${star} star${star > 1 ? 's' : ''}`}
            onPress={() => setRating(star)}
            style={{
              width: 50,
              height: 50,
              borderRadius: 25,
              backgroundColor: star <= rating ? '#FFCC25' : '#F3F4F6',
              borderWidth: 1.5,
              borderColor: star <= rating ? '#202326' : '#D1D5DB',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons
              name={star <= rating ? 'star' : 'star-outline'}
              size={26}
              color="#202326"
            />
          </AnimatedPressable>
        ))}
      </View>

      {/* One-Tap Compliment Chips */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {COMPLIMENT_CHIPS.map((chip) => {
          const included = comment.includes(chip);
          return (
            <AnimatedPressable
              key={chip}
              accessibilityRole="button"
              onPress={() =>
                setComment((prev) =>
                  prev.includes(chip)
                    ? prev
                    : prev.trim()
                      ? `${prev.trim()} · ${chip}`
                      : chip,
                )
              }
              style={{
                paddingHorizontal: 11,
                paddingVertical: 8,
                borderRadius: 12,
                borderWidth: 1.5,
                borderColor: included ? '#16A34A' : '#D1D5DB',
                backgroundColor: included ? '#ECFDF5' : '#F8FAFC',
              }}
            >
              <Text
                style={{ fontSize: 12.5, fontWeight: '700', color: '#202326' }}
              >
                {chip}
              </Text>
            </AnimatedPressable>
          );
        })}
      </View>

      <TextInput
        placeholderTextColor="#6B7280"
        accessibilityLabel="Review comment"
        placeholder="Optional feedback about the work..."
        multiline
        maxLength={500}
        value={comment}
        onChangeText={setComment}
        style={{
          borderWidth: 1.5,
          borderColor: '#9CA3AF',
          borderRadius: 12,
          paddingHorizontal: 12,
          paddingVertical: 10,
          minHeight: 68,
          fontSize: 14.5,
          color: '#202326',
          textAlignVertical: 'top',
        }}
      />

      <Action
        label="Submit Review"
        loading={submitting}
        disabled={rating === 0}
        onPress={handleSubmit}
      />
    </View>
  );
}
