import { useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DASHBOARD_BANNER, TRADE_AVATARS } from '../assets/defaultAvatars';
import { LabourlyLogo, LabourlyMark, palette } from '../components/theme';
import { SUPPORTED_LANGUAGES, useAppLanguage } from '../hooks/useAppLanguage';
import { openLegalDocument, type LegalDocument } from '../utils/legalLinks';

const PROJECT_IMG = require('../../assets/labourly/onboarding-project.png');
const TEAM_IMG = require('../../assets/labourly/onboarding-team.png');

interface TradeShowcaseItem {
  id: string;
  label: string;
  summary: string;
  image: ImageSourcePropType;
}

const TRADE_ITEMS: readonly TradeShowcaseItem[] = [
  {
    id: 'electrician',
    label: 'Electricians',
    summary: 'Wiring, panels, lighting & repairs',
    image: TRADE_AVATARS.electrician,
  },
  {
    id: 'plumber',
    label: 'Plumbers',
    summary: 'Pipes, leaks, fittings & bathrooms',
    image: TRADE_AVATARS.plumber,
  },
  {
    id: 'mason',
    label: 'Masons',
    summary: 'Brickwork, plastering & tiling',
    image: TRADE_AVATARS.mason,
  },
  {
    id: 'carpenter',
    label: 'Carpenters',
    summary: 'Furniture, doors & wood framing',
    image: TRADE_AVATARS.carpenter,
  },
  {
    id: 'painter',
    label: 'Painters',
    summary: 'Interior, exterior & texture finishes',
    image: TRADE_AVATARS.painter,
  },
  {
    id: 'welder',
    label: 'Welders',
    summary: 'Gates, grills & steel fabrication',
    image: TRADE_AVATARS.welder,
  },
  {
    id: 'contractor',
    label: 'Contractors',
    summary: 'Renovations & managed crew leads',
    image: TRADE_AVATARS.contractor,
  },
  {
    id: 'helper',
    label: 'Helpers',
    summary: 'Site support, loading & general work',
    image: TRADE_AVATARS.helper,
  },
];

const CUSTOMER_STEPS = [
  {
    num: '01',
    icon: 'location-outline' as const,
    title: 'Post your requirement',
    body: 'Pick your city, trade, schedule, and work scope in under two minutes.',
  },
  {
    num: '02',
    icon: 'document-text-outline' as const,
    title: 'Compare real quotations',
    body: 'Review clear quotes from available local workers and crews before you decide.',
  },
  {
    num: '03',
    icon: 'shield-checkmark-outline' as const,
    title: 'Hire, chat & track work',
    body: 'Coordinate via in-app voice notes or encrypted calls with protected attendance records.',
  },
];

const WORKER_STEPS = [
  {
    num: '01',
    icon: 'person-add-outline' as const,
    title: 'Set your trade & area',
    body: 'List your skills, daily rate, and service districts — solo or as a Mestri crew.',
  },
  {
    num: '02',
    icon: 'send-outline' as const,
    title: 'Quote on nearby jobs',
    body: 'Browse open requirements around your location and send fair quotations directly.',
  },
  {
    num: '03',
    icon: 'wallet-outline' as const,
    title: 'Confirm work & build trust',
    body: 'Log daily attendance, earn verified Work Passport records, and manage team splits.',
  },
];

const TRUST_FEATURES = [
  {
    icon: 'call-outline' as const,
    title: 'Zero-number calling',
    body: 'Call, video call, or exchange voice notes right in Labourly without exposing your personal phone number.',
  },
  {
    icon: 'lock-closed-outline' as const,
    title: 'Wage guarantee ledger',
    body: 'Clear bookings, daily attendance confirmations, and dispute-freeze protection keep every job accountable.',
  },
  {
    icon: 'people-outline' as const,
    title: 'Crew leads & team splits',
    body: 'Work solo or coordinate an entire team under one Mestri with transparent worker assignments.',
  },
  {
    icon: 'globe-outline' as const,
    title: 'Regional language UI',
    body: 'Switch seamlessly between English, தமிழ், ಕನ್ನಡ, and हिन्दी across the entire marketplace.',
  },
];

const LEGAL_LINKS: readonly { label: string; doc: LegalDocument }[] = [
  { label: 'Privacy Policy', doc: 'privacy' },
  { label: 'Terms & Conditions', doc: 'terms' },
  { label: 'Delete Account', doc: 'delete-account' },
];

function scrollToSection(id: string) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const target = document.getElementById(id);
  if (target && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

export function WebLandingPage({ onContinue }: { onContinue: () => void }) {
  const { width } = useWindowDimensions();
  const { language, setLanguage } = useAppLanguage();
  const [audience, setAudience] = useState<'customer' | 'worker'>('customer');
  const [hoveredTrade, setHoveredTrade] = useState<string | null>(null);
  const [legalNotice, setLegalNotice] = useState('');

  const isDesktop = width >= 980;
  const isTablet = width >= 680;
  const sectionPadX = isDesktop ? 40 : isTablet ? 28 : 18;
  const tradeCols = isDesktop ? '23.5%' : isTablet ? '48%' : '100%';
  const steps = audience === 'customer' ? CUSTOMER_STEPS : WORKER_STEPS;

  const openLegal = (doc: LegalDocument) => {
    setLegalNotice('');
    void openLegalDocument(doc).then((opened) => {
      if (!opened) {
        setLegalNotice(
          'Unable to open this page right now. Email labourly.work@gmail.com for assistance.',
        );
      }
    });
  };

  return (
    <View style={styles.page}>
      {/* Sticky Top Navbar */}
      <View style={styles.navBar}>
        <View style={[styles.navInner, { paddingHorizontal: sectionPadX }]}>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Labourly home"
            onPress={() => scrollToSection('top')}
            style={styles.navBrand}
          >
            <LabourlyLogo width={isTablet ? 156 : 132} />
          </Pressable>

          {isDesktop && (
            <View style={styles.navLinks}>
              <Pressable
                accessibilityRole="link"
                onPress={() => scrollToSection('trades')}
                style={styles.navLinkBtn}
              >
                <Text style={styles.navLinkText}>Browse Trades</Text>
              </Pressable>
              <Pressable
                accessibilityRole="link"
                onPress={() => scrollToSection('how-it-works')}
                style={styles.navLinkBtn}
              >
                <Text style={styles.navLinkText}>How It Works</Text>
              </Pressable>
              <Pressable
                accessibilityRole="link"
                onPress={() => scrollToSection('trust')}
                style={styles.navLinkBtn}
              >
                <Text style={styles.navLinkText}>Trust & Safety</Text>
              </Pressable>
              <Pressable
                accessibilityRole="link"
                onPress={() => scrollToSection('for-workers')}
                style={styles.navLinkBtn}
              >
                <Text style={styles.navLinkText}>For Workers</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.navActions}>
            {isTablet && (
              <View style={styles.langGroup}>
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const active = language === lang.code;
                  return (
                    <Pressable
                      key={lang.code}
                      accessibilityRole="button"
                      accessibilityLabel={`Switch language to ${lang.name}`}
                      onPress={() => setLanguage(lang.code)}
                      style={[styles.langPill, active && styles.langPillActive]}
                    >
                      <Text
                        style={[
                          styles.langPillText,
                          active && styles.langPillTextActive,
                        ]}
                      >
                        {lang.code.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={onContinue}
              style={({ pressed }) => [
                styles.navCta,
                pressed && styles.pressedOpacity,
              ]}
            >
              <Text style={styles.navCtaText}>Sign In</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Hero Section */}
        <View
          nativeID="top"
          style={[styles.heroBand, { paddingHorizontal: sectionPadX }]}
        >
          <View
            style={[
              styles.container,
              isDesktop ? styles.heroGridDesktop : styles.heroGridStack,
            ]}
          >
            {/* Left Copy Column */}
            <View
              style={[styles.heroCopy, isDesktop && styles.heroCopyDesktop]}
            >
              <View style={styles.eyebrow}>
                <View style={styles.eyebrowDot} />
                <Text style={styles.eyebrowText}>
                  LOCAL WORKFORCE MARKETPLACE
                </Text>
              </View>

              <Text
                accessibilityRole="header"
                style={[
                  styles.heroTitle,
                  isDesktop
                    ? styles.heroTitleDesktop
                    : isTablet
                      ? styles.heroTitleTablet
                      : styles.heroTitleMobile,
                ]}
              >
                Hire trusted local workers.{'\n'}
                <Text style={styles.heroTitleAccent}>
                  Find work that pays fairly.
                </Text>
              </Text>

              <Text style={styles.heroSubtitle}>
                Connect directly with skilled electricians, plumbers, masons,
                carpenters, and managed crews in your city. Compare clear
                quotations, chat securely, and coordinate every booking in one
                place.
              </Text>

              <View style={styles.heroCtaRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={onContinue}
                  style={({ pressed }) => [
                    styles.primaryCta,
                    pressed && styles.pressedOpacity,
                  ]}
                >
                  <Text style={styles.primaryCtaText}>Hire a Worker</Text>
                  <Ionicons
                    name="arrow-forward"
                    size={18}
                    color={palette.ink}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={onContinue}
                  style={({ pressed }) => [
                    styles.secondaryCta,
                    pressed && styles.pressedOpacity,
                  ]}
                >
                  <Text style={styles.secondaryCtaText}>Find Work</Text>
                </Pressable>
              </View>

              <View style={styles.heroTrustRow}>
                <View style={styles.trustChip}>
                  <Ionicons name="shield-checkmark" size={16} color="#168A55" />
                  <Text style={styles.trustChipText}>No number sharing</Text>
                </View>
                <View style={styles.trustChip}>
                  <Ionicons name="call" size={15} color={palette.ink} />
                  <Text style={styles.trustChipText}>In-app voice & video</Text>
                </View>
                <View style={styles.trustChip}>
                  <Ionicons name="language" size={16} color={palette.ink} />
                  <Text style={styles.trustChipText}>
                    EN · தமிழ் · ಕನ್ನಡ · हिं
                  </Text>
                </View>
              </View>
            </View>

            {/* Right Editorial Photo Composition */}
            <View
              style={[styles.heroMedia, isDesktop && styles.heroMediaDesktop]}
            >
              <View style={styles.mainPhotoCard}>
                <Image
                  source={DASHBOARD_BANNER}
                  resizeMode="cover"
                  style={styles.mainHeroImage}
                  accessibilityLabel="Skilled local workers ready for project bookings"
                />
                <View style={styles.heroFloatCard}>
                  <LabourlyMark size={38} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.heroFloatTitle}>
                      Verified trade matching
                    </Text>
                    <Text style={styles.heroFloatSub}>
                      Compare quotes from solo pros & crews near you
                    </Text>
                  </View>
                </View>
              </View>
              <View style={styles.subPhotoRow}>
                <View style={styles.subPhotoCard}>
                  <Image
                    source={PROJECT_IMG}
                    resizeMode="cover"
                    style={styles.subPhotoImage}
                  />
                  <Text style={styles.subPhotoCaption}>
                    Post scope & schedule
                  </Text>
                </View>
                <View style={styles.subPhotoCard}>
                  <Image
                    source={TEAM_IMG}
                    resizeMode="cover"
                    style={styles.subPhotoImage}
                  />
                  <Text style={styles.subPhotoCaption}>
                    Hire individuals or crews
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* Browse Trades Section */}
        <View
          nativeID="trades"
          style={[
            styles.sectionBand,
            styles.sectionSurface,
            { paddingHorizontal: sectionPadX },
          ]}
        >
          <View style={styles.container}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionHeaderCopy}>
                <Text style={styles.sectionEyebrow}>POPULAR TRADES</Text>
                <Text accessibilityRole="header" style={styles.sectionTitle}>
                  Skilled trades for every project
                </Text>
                <Text style={styles.sectionDesc}>
                  Browse specialists across residential repairs, construction
                  sites, and multi-worker contracts.
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={onContinue}
                style={({ pressed }) => [
                  styles.inlineAction,
                  pressed && styles.pressedOpacity,
                ]}
              >
                <Text style={styles.inlineActionText}>Explore all trades</Text>
                <Ionicons name="arrow-forward" size={16} color={palette.ink} />
              </Pressable>
            </View>

            <View style={styles.tradesGrid}>
              {TRADE_ITEMS.map((trade) => {
                const isHovered = hoveredTrade === trade.id;
                return (
                  <Pressable
                    key={trade.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Explore ${trade.label}`}
                    onPress={onContinue}
                    onHoverIn={() => setHoveredTrade(trade.id)}
                    onHoverOut={() => setHoveredTrade(null)}
                    style={[
                      styles.tradeCard,
                      { width: tradeCols },
                      isHovered && styles.tradeCardHover,
                    ]}
                  >
                    <View style={styles.tradeImageWrap}>
                      <Image
                        source={trade.image}
                        resizeMode="cover"
                        style={styles.tradeImage}
                      />
                    </View>
                    <View style={styles.tradeMeta}>
                      <View style={styles.tradeTitleRow}>
                        <Text style={styles.tradeTitle}>{trade.label}</Text>
                        <Ionicons
                          name="arrow-up-outline"
                          size={16}
                          color={palette.ink}
                          style={styles.tradeArrow}
                        />
                      </View>
                      <Text style={styles.tradeSummary}>{trade.summary}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* How It Works Section */}
        <View
          nativeID="how-it-works"
          style={[styles.sectionBand, { paddingHorizontal: sectionPadX }]}
        >
          <View style={styles.container}>
            <View style={styles.centeredHeader}>
              <Text style={styles.sectionEyebrow}>HOW IT WORKS</Text>
              <Text
                accessibilityRole="header"
                style={[styles.sectionTitle, styles.textCenter]}
              >
                Clear from requirement to completion
              </Text>
              <View style={styles.audienceToggle}>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: audience === 'customer' }}
                  onPress={() => setAudience('customer')}
                  style={[
                    styles.toggleBtn,
                    audience === 'customer' && styles.toggleBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.toggleText,
                      audience === 'customer' && styles.toggleTextActive,
                    ]}
                  >
                    For Customers
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: audience === 'worker' }}
                  onPress={() => setAudience('worker')}
                  style={[
                    styles.toggleBtn,
                    audience === 'worker' && styles.toggleBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.toggleText,
                      audience === 'worker' && styles.toggleTextActive,
                    ]}
                  >
                    For Workers
                  </Text>
                </Pressable>
              </View>
            </View>

            <View
              style={[styles.stepsGrid, isDesktop ? styles.row : styles.column]}
            >
              {steps.map((step) => (
                <View key={step.num} style={styles.stepCard}>
                  <View style={styles.stepTopRow}>
                    <View style={styles.stepIconBox}>
                      <Ionicons
                        name={step.icon}
                        size={24}
                        color={palette.ink}
                      />
                    </View>
                    <Text style={styles.stepNum}>{step.num}</Text>
                  </View>
                  <Text style={styles.stepTitle}>{step.title}</Text>
                  <Text style={styles.stepBody}>{step.body}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Dark Trust & Platform Advantages Band */}
        <View
          nativeID="trust"
          style={[styles.darkBand, { paddingHorizontal: sectionPadX }]}
        >
          <View style={styles.container}>
            <View style={styles.darkHeader}>
              <Text style={styles.darkEyebrow}>BUILT FOR REAL-WORLD WORK</Text>
              <Text accessibilityRole="header" style={styles.darkTitle}>
                Designed around trust, privacy, and fair coordination
              </Text>
            </View>

            <View style={styles.featuresGrid}>
              {TRUST_FEATURES.map((feat) => (
                <View
                  key={feat.title}
                  style={[
                    styles.featureCard,
                    { width: isDesktop ? '23.5%' : isTablet ? '48%' : '100%' },
                  ]}
                >
                  <View style={styles.featureIcon}>
                    <Ionicons
                      name={feat.icon}
                      size={22}
                      color={palette.yellow}
                    />
                  </View>
                  <Text style={styles.featureTitle}>{feat.title}</Text>
                  <Text style={styles.featureBody}>{feat.body}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* For Workers Split Callout */}
        <View
          nativeID="for-workers"
          style={[styles.sectionBand, { paddingHorizontal: sectionPadX }]}
        >
          <View style={styles.container}>
            <View
              style={[
                styles.workerBanner,
                isDesktop ? styles.workerBannerDesktop : styles.column,
              ]}
            >
              <View style={styles.workerBannerCopy}>
                <View style={styles.workerPill}>
                  <Text style={styles.workerPillText}>
                    FOR WORKERS & CREW LEADS
                  </Text>
                </View>
                <Text accessibilityRole="header" style={styles.workerTitle}>
                  Work independently or lead a crew under one roof.
                </Text>
                <Text style={styles.workerBody}>
                  Set your service areas, send direct quotes, record verified
                  attendance, and build a portable Work Passport that grows with
                  every completed booking.
                </Text>
                <View style={styles.heroCtaRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={onContinue}
                    style={({ pressed }) => [
                      styles.secondaryCta,
                      pressed && styles.pressedOpacity,
                    ]}
                  >
                    <Text style={styles.secondaryCtaText}>
                      Join as a Worker
                    </Text>
                    <Ionicons
                      name="arrow-forward"
                      size={18}
                      color={palette.white}
                    />
                  </Pressable>
                </View>
              </View>
              <View
                style={[
                  styles.workerImageWrap,
                  isDesktop && styles.workerImageWrapDesktop,
                ]}
              >
                <Image
                  source={TEAM_IMG}
                  resizeMode="cover"
                  style={styles.workerBannerImage}
                  accessibilityLabel="Team of skilled workers collaborating"
                />
              </View>
            </View>
          </View>
        </View>

        {/* Footer */}
        <View style={[styles.footer, { paddingHorizontal: sectionPadX }]}>
          <View style={styles.container}>
            <View
              style={[
                styles.footerTop,
                isDesktop ? styles.footerTopDesktop : styles.column,
              ]}
            >
              <View style={styles.footerBrandCol}>
                <View style={styles.footerLogoPill}>
                  <LabourlyLogo width={144} />
                </View>
                <Text style={styles.footerTagline}>
                  Good people. Great work. Connecting local customers and
                  skilled trades with transparent quotes and safer in-app
                  coordination.
                </Text>
              </View>

              <View style={styles.footerCols}>
                <View style={styles.footerCol}>
                  <Text style={styles.footerHeading}>Platform</Text>
                  <Pressable onPress={onContinue}>
                    <Text style={styles.footerLink}>Sign In / Register</Text>
                  </Pressable>
                  <Pressable onPress={() => scrollToSection('trades')}>
                    <Text style={styles.footerLink}>Browse Trades</Text>
                  </Pressable>
                  <Pressable onPress={() => scrollToSection('how-it-works')}>
                    <Text style={styles.footerLink}>How It Works</Text>
                  </Pressable>
                  <Pressable onPress={() => scrollToSection('for-workers')}>
                    <Text style={styles.footerLink}>For Workers</Text>
                  </Pressable>
                </View>

                <View style={styles.footerCol}>
                  <Text style={styles.footerHeading}>Legal</Text>
                  {LEGAL_LINKS.map((item) => (
                    <Pressable
                      key={item.doc}
                      accessibilityRole="link"
                      onPress={() => openLegal(item.doc)}
                    >
                      <Text style={styles.footerLink}>{item.label}</Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.footerCol}>
                  <Text style={styles.footerHeading}>Support</Text>
                  <Text style={styles.footerMeta}>labourly.work@gmail.com</Text>
                  <Text style={styles.footerMeta}>
                    Available in EN · தமிழ் · ಕನ್ನಡ · हिन्दी
                  </Text>
                </View>
              </View>
            </View>

            {!!legalNotice && (
              <Text accessibilityRole="alert" style={styles.legalNotice}>
                {legalNotice}
              </Text>
            )}

            <View style={styles.footerBottom}>
              <Text style={styles.footerCopyright}>
                © 2026 Labourly. All rights reserved.
              </Text>
              <Text style={styles.footerCopyright}>
                Built for local communities across India
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  navBar: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    zIndex: 40,
  },
  navInner: {
    width: '100%',
    maxWidth: 1280,
    alignSelf: 'center',
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  navBrand: {
    justifyContent: 'center',
  },
  navLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 28,
  },
  navLinkBtn: {
    paddingVertical: 8,
  },
  navLinkText: {
    color: '#374151',
    fontSize: 15,
    fontWeight: '600',
  },
  navActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  langGroup: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  langPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  langPillActive: {
    backgroundColor: '#FFFFFF',
  },
  langPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
  },
  langPillTextActive: {
    color: palette.ink,
  },
  navCta: {
    backgroundColor: palette.ink,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
  },
  navCtaText: {
    color: palette.yellow,
    fontSize: 14,
    fontWeight: '800',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  container: {
    width: '100%',
    maxWidth: 1240,
    alignSelf: 'center',
  },
  heroBand: {
    paddingTop: 56,
    paddingBottom: 68,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  heroGridDesktop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 52,
  },
  heroGridStack: {
    flexDirection: 'column',
    gap: 36,
  },
  heroCopy: {
    gap: 22,
  },
  heroCopyDesktop: {
    flex: 1.05,
    maxWidth: 620,
  },
  eyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  eyebrowDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.yellow,
  },
  eyebrowText: {
    color: palette.ink,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  heroTitle: {
    color: palette.ink,
    fontWeight: '900',
    letterSpacing: -1.1,
  },
  heroTitleDesktop: {
    fontSize: 54,
    lineHeight: 62,
  },
  heroTitleTablet: {
    fontSize: 42,
    lineHeight: 50,
  },
  heroTitleMobile: {
    fontSize: 34,
    lineHeight: 42,
  },
  heroTitleAccent: {
    color: '#9A6700',
  },
  heroSubtitle: {
    color: '#4B5563',
    fontSize: 18,
    lineHeight: 28,
    maxWidth: 560,
  },
  heroCtaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    paddingTop: 4,
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: palette.yellow,
    paddingHorizontal: 26,
    paddingVertical: 15,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#E5B400',
  },
  primaryCtaText: {
    color: palette.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  secondaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: palette.ink,
    paddingHorizontal: 26,
    paddingVertical: 15,
    borderRadius: 999,
  },
  secondaryCtaText: {
    color: palette.white,
    fontSize: 16,
    fontWeight: '700',
  },
  heroTrustRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 18,
    paddingTop: 6,
  },
  trustChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trustChipText: {
    color: '#374151',
    fontSize: 14,
    fontWeight: '600',
  },
  heroMedia: {
    gap: 16,
  },
  heroMediaDesktop: {
    flex: 0.95,
    maxWidth: 560,
  },
  mainPhotoCard: {
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    position: 'relative',
  },
  mainHeroImage: {
    width: '100%',
    height: 310,
  },
  heroFloatCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  heroFloatTitle: {
    color: palette.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  heroFloatSub: {
    color: '#4B5563',
    fontSize: 13,
  },
  subPhotoRow: {
    flexDirection: 'row',
    gap: 16,
  },
  subPhotoCard: {
    flex: 1,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  subPhotoImage: {
    width: '100%',
    height: 124,
  },
  subPhotoCaption: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: palette.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  sectionBand: {
    paddingVertical: 72,
    backgroundColor: '#FFFFFF',
  },
  sectionSurface: {
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 20,
    marginBottom: 34,
  },
  sectionHeaderCopy: {
    gap: 8,
    maxWidth: 620,
  },
  sectionEyebrow: {
    color: '#9A6700',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  sectionTitle: {
    color: palette.ink,
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  sectionDesc: {
    color: '#4B5563',
    fontSize: 16,
    lineHeight: 24,
  },
  inlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  inlineActionText: {
    color: palette.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  tradesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 18,
  },
  tradeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  tradeCardHover: {
    borderColor: palette.ink,
  },
  tradeImageWrap: {
    width: '100%',
    height: 176,
    backgroundColor: '#F3F4F6',
  },
  tradeImage: {
    width: '100%',
    height: '100%',
  },
  tradeMeta: {
    padding: 16,
    gap: 5,
  },
  tradeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tradeTitle: {
    color: palette.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  tradeArrow: {
    transform: [{ rotate: '45deg' }],
  },
  tradeSummary: {
    color: '#4B5563',
    fontSize: 13.5,
    lineHeight: 19,
  },
  centeredHeader: {
    alignItems: 'center',
    gap: 12,
    marginBottom: 40,
  },
  textCenter: {
    textAlign: 'center',
  },
  audienceToggle: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 999,
    padding: 4,
    gap: 4,
    marginTop: 6,
  },
  toggleBtn: {
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
  toggleBtnActive: {
    backgroundColor: palette.ink,
  },
  toggleText: {
    color: '#4B5563',
    fontSize: 14,
    fontWeight: '700',
  },
  toggleTextActive: {
    color: palette.yellow,
  },
  stepsGrid: {
    gap: 20,
  },
  row: {
    flexDirection: 'row',
  },
  column: {
    flexDirection: 'column',
  },
  stepCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    gap: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  stepTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepIconBox: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: '#FFF9DB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: {
    color: '#CBD5E1',
    fontSize: 30,
    fontWeight: '900',
  },
  stepTitle: {
    color: palette.ink,
    fontSize: 20,
    fontWeight: '800',
  },
  stepBody: {
    color: '#4B5563',
    fontSize: 15,
    lineHeight: 23,
  },
  darkBand: {
    backgroundColor: '#181A1D',
    paddingVertical: 76,
  },
  darkHeader: {
    maxWidth: 680,
    gap: 10,
    marginBottom: 40,
  },
  darkEyebrow: {
    color: palette.yellow,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  darkTitle: {
    color: '#FFFFFF',
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  featuresGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 18,
  },
  featureCard: {
    backgroundColor: '#22252A',
    borderRadius: 20,
    padding: 24,
    gap: 12,
    borderWidth: 1,
    borderColor: '#2E3238',
  },
  featureIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,204,37,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  featureBody: {
    color: '#CBD5E1',
    fontSize: 14.5,
    lineHeight: 22,
  },
  workerBanner: {
    backgroundColor: '#FFFBEB',
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
  },
  workerBannerDesktop: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  workerBannerCopy: {
    flex: 1.1,
    padding: 40,
    justifyContent: 'center',
    gap: 18,
  },
  workerPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  workerPillText: {
    color: '#9A6700',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  workerTitle: {
    color: palette.ink,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  workerBody: {
    color: '#374151',
    fontSize: 16,
    lineHeight: 25,
    maxWidth: 520,
  },
  workerImageWrap: {
    minHeight: 260,
    backgroundColor: '#FDE68A',
  },
  workerImageWrapDesktop: {
    flex: 0.9,
  },
  workerBannerImage: {
    width: '100%',
    height: '100%',
    minHeight: 280,
  },
  footer: {
    backgroundColor: '#121417',
    paddingTop: 56,
    paddingBottom: 32,
  },
  footerTop: {
    gap: 36,
    paddingBottom: 40,
    borderBottomWidth: 1,
    borderBottomColor: '#262A30',
  },
  footerTopDesktop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  footerBrandCol: {
    maxWidth: 340,
    gap: 16,
  },
  footerLogoPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  footerTagline: {
    color: '#9CA3AF',
    fontSize: 14,
    lineHeight: 22,
  },
  footerCols: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 48,
  },
  footerCol: {
    gap: 10,
    minWidth: 130,
  },
  footerHeading: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 4,
  },
  footerLink: {
    color: '#9CA3AF',
    fontSize: 14,
    fontWeight: '500',
  },
  footerMeta: {
    color: '#9CA3AF',
    fontSize: 14,
    lineHeight: 20,
  },
  legalNotice: {
    color: palette.yellow,
    fontSize: 13,
    paddingTop: 14,
  },
  footerBottom: {
    paddingTop: 24,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  footerCopyright: {
    color: '#6B7280',
    fontSize: 13,
  },
  pressedOpacity: {
    opacity: 0.85,
  },
});
