import { fireEvent, render, screen } from '@testing-library/react-native';
import { IntroCarousel } from '../components/IntroCarousel';

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));

describe('IntroCarousel rapid double-tap protection', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-30T10:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('rapid double-tap on Slide 2 does not skip Slide 3', async () => {
    const onContinue = jest.fn();
    await render(
      <IntroCarousel onContinue={onContinue} stepCooldownMs={450} />,
    );

    // Advance Slide 1 -> Slide 2
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Your project.\nYour requirements.')).toBeTruthy();

    // Wait cooldown, then simulate rapid double-tap on Slide 2 Continue
    jest.advanceTimersByTime(500);
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Build your\nnext opportunity.')).toBeTruthy();

    // Second tap lands 150ms later on Slide 3's "Get started" button
    jest.advanceTimersByTime(150);
    await fireEvent.press(screen.getByRole('button', { name: 'Get started' }));
    expect(onContinue).not.toHaveBeenCalled();

    // After cooldown expires, deliberate tap enters auth once
    jest.advanceTimersByTime(350);
    await fireEvent.press(screen.getByRole('button', { name: 'Get started' }));
    expect(onContinue).toHaveBeenCalledTimes(1);

    // Immediate duplicate tap on Get started is locked out
    jest.advanceTimersByTime(100);
    await fireEvent.press(screen.getByRole('button', { name: 'Get started' }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });
});
