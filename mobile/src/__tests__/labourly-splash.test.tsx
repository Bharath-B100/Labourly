import { render, screen } from '@testing-library/react-native';
import { LabourlySplashScreen } from '../components/LabourlySplashScreen';

test('session loading has visible status and does not claim a fabricated percentage', async () => {
  await render(<LabourlySplashScreen />);
  expect(screen.getByText('Loading your account…')).toBeTruthy();
  const progress = screen.getByRole('progressbar');
  expect(progress.props.accessibilityState).toEqual({ busy: true });
  expect(progress.props.accessibilityValue).toBeUndefined();
});
