import { render, fireEvent } from '@testing-library/react-native';
import { WebLandingPage } from '../web/WebLandingPage';
import { WebLoginPage } from '../web/WebLoginPage';

jest.mock('expo-secure-store', () => ({}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
}));
jest.mock('../components/GoogleWebSignInButton', () => ({
  GoogleWebSignInButton: () => null,
}));

test('WebLandingPage renders desktop website sections, switches audience tabs, and triggers sign-in CTA', async () => {
  const onContinue = jest.fn();
  const screen = await render(<WebLandingPage onContinue={onContinue} />);

  expect(screen.getByText(/Hire trusted local workers/i)).toBeTruthy();
  expect(screen.getByText('Electricians')).toBeTruthy();
  expect(screen.getByText('Post your requirement')).toBeTruthy();

  await fireEvent.press(screen.getByRole('tab', { name: 'For Workers' }));
  expect(screen.getByText('Set your trade & area')).toBeTruthy();

  await fireEvent.press(screen.getByText('Hire a Worker'));
  expect(onContinue).toHaveBeenCalledTimes(1);
});

test('WebLoginPage renders standalone split-screen sign-in card and legal links', async () => {
  const screen = await render(
    <WebLoginPage
      retryKey={0}
      pending={false}
      error={null}
      onCredentials={jest.fn()}
      onPendingChange={jest.fn()}
      onError={jest.fn()}
      onRetry={jest.fn()}
    />,
  );

  expect(screen.getByText('Sign in to Labourly')).toBeTruthy();
  expect(screen.getByText('Privacy Policy')).toBeTruthy();
  expect(screen.getByText('Terms & Conditions')).toBeTruthy();
  expect(screen.getByText('Delete Account')).toBeTruthy();
});
