import { useRef, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { Action, Screen } from './ui';
import { palette, LabourlyMark } from './theme';
import { LanguageStrip } from './LanguageStrip';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { WebLandingPage } from '../web/WebLandingPage';

const slides = [
  {
    titleKey: 'introSlide1Title',
    copyKey: 'introWelcomeSub',
    captionKey: 'introSlide1Caption',
    title: 'Reliable people.\nStronger projects.',
    copy: 'Find skilled workers for your next project, or find work that fits your trade.',
    caption: 'LOCAL SKILLS. SHARED AMBITION.',
    image: require('../../assets/labourly/onboarding-screen-mockup.jpg'),
  },
  {
    titleKey: 'introSlide2Title',
    copyKey: 'introSlide2Sub',
    captionKey: 'introSlide2Caption',
    title: 'Your project.\nYour requirements.',
    copy: 'Choose a location and schedule. Compare real quotations from eligible workers before you hire.',
    caption: 'A CLEAR PATH FROM JOB TO CREW',
    image: require('../../assets/labourly/onboarding-project.png'),
  },
  {
    titleKey: 'introSlide3Title',
    copyKey: 'introSlide3Sub',
    captionKey: 'introSlide3Caption',
    title: 'Build your\nnext opportunity.',
    copy: 'Work independently or as a team. Set your service areas and manage quotations and bookings in one place.',
    caption: 'FOR CUSTOMERS AND WORKERS',
    image: require('../../assets/labourly/onboarding-team.png'),
  },
];

const DEFAULT_STEP_COOLDOWN_MS =
  typeof process !== 'undefined' && process.env?.JEST_WORKER_ID ? 0 : 450;

/**
 * Enhanced IntroCarousel with authentic Labourly UI:
 * Uses the 4-color palette (#FFCC25, #202326, #FFFFFF, #E5E7EB),
 * the approved brand logo, and the hero illustration while preserving
 * navigation flow and test contracts.
 */
export function IntroCarousel({
  onContinue,
  stepCooldownMs = DEFAULT_STEP_COOLDOWN_MS,
}: {
  onContinue: () => void;
  stepCooldownMs?: number;
}) {
  const [page, setPage] = useState(0);
  const lastStepAtRef = useRef(0);
  const lastContinueAtRef = useRef(0);
  const { language, t } = useAppLanguage();
  const slide = slides[page] ?? slides[0]!;
  const tr = (key: string, fallback: string) =>
    language !== 'en' ? t(key, fallback) : fallback;

  const canAdvanceAfter = (ref: { current: number }) =>
    stepCooldownMs <= 0 || Date.now() - ref.current >= stepCooldownMs;

  const handleContinue = () => {
    if (!canAdvanceAfter(lastContinueAtRef)) return;
    lastContinueAtRef.current = Date.now();
    onContinue();
  };

  const handlePrimaryPress = () => {
    if (!canAdvanceAfter(lastStepAtRef)) return;
    if (page === slides.length - 1) {
      handleContinue();
      return;
    }
    lastStepAtRef.current = Date.now();
    setPage((prev) => Math.min(prev + 1, slides.length - 1));
  };

  const handlePreviousPress = () => {
    if (!canAdvanceAfter(lastStepAtRef)) return;
    lastStepAtRef.current = Date.now();
    setPage((prev) => Math.max(prev - 1, 0));
  };

  if (Platform.OS === 'web') {
    return <WebLandingPage onContinue={handleContinue} />;
  }

  return (
    <Screen>
      <View style={{ gap: 14 }}>
        {/* First-Screen Regional Language Picker */}
        <LanguageStrip compact />

        {/* Slide Headlines */}
        <View
          style={styles.typographyContainer}
          accessibilityLiveRegion="polite"
        >
          <Text
            accessibilityRole="header"
            style={[
              styles.titleText,
              language !== 'en' && styles.titleTextCompact,
            ]}
          >
            {tr(slide.titleKey, slide.title)}
          </Text>
          <Text style={styles.copyText}>{tr(slide.copyKey, slide.copy)}</Text>
        </View>

        {/* Central Hero Card: Clean Artwork with Hard Hat Mark */}
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={styles.heroCard}
        >
          <View style={styles.imageClipper}>
            <Image
              source={slide.image}
              resizeMode="cover"
              style={page === 0 ? styles.heroImage : styles.sceneImage}
            />
          </View>
          <View style={styles.markBadge}>
            <LabourlyMark size={46} />
          </View>
        </View>

        {/* Caption Tag */}
        <Text style={styles.captionText}>
          {tr(slide.captionKey, slide.caption)}
        </Text>

        {/* Pagination Indicator */}
        <View
          style={styles.paginationRow}
          accessibilityLabel={`Introduction ${page + 1} of ${slides.length}`}
        >
          {slides.map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                page === i ? styles.dotActive : styles.dotInactive,
              ]}
            />
          ))}
        </View>

        {/* Navigation Actions */}
        <View style={{ gap: 6 }}>
          <Action
            label={
              page === slides.length - 1
                ? tr('introGetStarted', 'Get started')
                : tr('introContinue', 'Continue')
            }
            withArrow
            onPress={handlePrimaryPress}
          />

          {page > 0 && (
            <Action
              label={tr('introPrevious', 'Previous')}
              variant="quiet"
              onPress={handlePreviousPress}
            />
          )}

          <Action
            label={tr('introSkip', 'Sign in or skip introduction')}
            variant="quiet"
            onPress={handleContinue}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  typographyContainer: {
    gap: 8,
    paddingTop: 2,
  },
  titleText: {
    fontSize: 32,
    fontWeight: '800',
    color: palette.ink,
    letterSpacing: -0.5,
    lineHeight: 38,
  },
  titleTextCompact: {
    fontSize: 27,
    lineHeight: 34,
  },
  copyText: {
    fontSize: 15,
    lineHeight: 22,
    color: palette.ink,
    opacity: 0.8,
  },
  heroCard: {
    height: 184,
    backgroundColor: '#F3F4F6',
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1.5,
    borderColor: palette.ink,
    marginVertical: 4,
  },
  imageClipper: {
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroImage: {
    width: '125%',
    height: 310,
    transform: [{ translateY: -40 }],
  },
  sceneImage: {
    width: '100%',
    height: '100%',
  },
  markBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: palette.white,
    borderRadius: 12,
    padding: 6,
    borderWidth: 1.5,
    borderColor: palette.ink,
    shadowColor: palette.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  captionText: {
    color: palette.ink,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 2,
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 4,
  },
  dot: {
    height: 6,
    borderRadius: 4,
  },
  dotActive: {
    width: 28,
    backgroundColor: palette.yellow,
  },
  dotInactive: {
    width: 8,
    backgroundColor: palette.grey,
  },
});
