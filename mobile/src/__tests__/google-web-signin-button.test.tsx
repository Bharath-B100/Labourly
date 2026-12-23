import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { GoogleWebSignInButton } from '../components/GoogleWebSignInButton';
import {
  exchangeGoogleIdToken,
  GOOGLE_CLIENT_ID,
  loadGoogleIdentityScript,
  requestGoogleChallenge,
  type GoogleIdentityApi,
} from '../auth/google';

jest.mock('../auth/google', () => ({
  GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
  loadGoogleIdentityScript: jest.fn(),
  requestGoogleChallenge: jest.fn(),
  exchangeGoogleIdToken: jest.fn(),
}));

test('initializes Google Identity button with FedCM enabled and popup fallback', async () => {
  const initialize = jest.fn();
  const renderButton = jest.fn();
  const gis: GoogleIdentityApi = { initialize, renderButton };

  jest.mocked(loadGoogleIdentityScript).mockResolvedValue(gis);
  jest.mocked(requestGoogleChallenge).mockResolvedValue({
    challenge: 'signed-challenge',
    nonce: 'n'.repeat(64),
  });
  jest.mocked(exchangeGoogleIdToken).mockResolvedValue({
    accessToken: 'access',
    refreshToken: 'refresh',
  });

  const onPendingChange = jest.fn();
  const onError = jest.fn();
  const onCredentials = jest.fn().mockResolvedValue(undefined);

  await render(
    <GoogleWebSignInButton
      onCredentials={onCredentials}
      onPendingChange={onPendingChange}
      onError={onError}
    />,
  );

  await waitFor(() => {
    expect(initialize).toHaveBeenCalledTimes(1);
    expect(renderButton).toHaveBeenCalledTimes(1);
  });

  expect(initialize).toHaveBeenCalledWith(
    expect.objectContaining({
      client_id: GOOGLE_CLIENT_ID,
      nonce: 'n'.repeat(64),
      ux_mode: 'popup',
      use_fedcm_for_button: true,
      auto_select: false,
    }),
  );
  expect(onError).toHaveBeenLastCalledWith(null);
  expect(onPendingChange).toHaveBeenLastCalledWith(false);
});
