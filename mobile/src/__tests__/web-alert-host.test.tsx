import { act, fireEvent, render, screen } from '@testing-library/react-native';
import {
  showWebAlert,
  useWebAlertStore,
  WebAlertHost,
} from '../components/WebAlertHost';

afterEach(async () => {
  await act(async () => {
    useWebAlertStore.getState().clear();
  });
});

test('renders multi-line hire confirmation and invokes selected button handler', async () => {
  const onConfirm = jest.fn();
  const onCancel = jest.fn();

  await render(<WebAlertHost />);
  await act(async () => {
    showWebAlert(
      'Hire this worker?',
      'Line 1: Total ₹3,000\nLine 2: Review schedule before confirming.',
      [
        { text: 'Cancel', style: 'cancel', onPress: onCancel },
        { text: 'Create booking', onPress: onConfirm },
      ],
    );
  });

  expect(screen.getByText('Hire this worker?')).toBeTruthy();
  expect(
    screen.getByText(
      'Line 1: Total ₹3,000\nLine 2: Review schedule before confirming.',
    ),
  ).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Create booking' }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(onCancel).not.toHaveBeenCalled();
  expect(screen.queryByText('Hire this worker?')).toBeNull();
});

test('supports mandatory single-button acknowledgement and queued follow-up alerts', async () => {
  const onView = jest.fn(() => {
    showWebAlert('Follow-up', 'Next alert shown.');
  });

  await render(<WebAlertHost />);
  await act(async () => {
    showWebAlert(
      'Requirement posted',
      'Your requirement is now visible to matching workers.',
      [{ text: 'View requirement', onPress: onView }],
    );
  });

  // Backdrop click must not dismiss mandatory acknowledgement without a cancel button.
  await fireEvent.press(
    screen.getByLabelText('Close dialog backdrop', {
      includeHiddenElements: true,
    }),
  );
  expect(screen.getByText('Requirement posted')).toBeTruthy();

  await fireEvent.press(
    screen.getByRole('button', { name: 'View requirement' }),
  );
  expect(onView).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Follow-up')).toBeTruthy();
  expect(screen.getByText('Next alert shown.')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'OK' }));
  expect(screen.queryByText('Follow-up')).toBeNull();
});

test('supports 3-button dialogs cleanly', async () => {
  const onClose = jest.fn();
  await render(<WebAlertHost />);
  await act(async () => {
    showWebAlert('Close this job?', 'Choose an option.', [
      { text: 'Keep job open', style: 'cancel' },
      { text: 'Cancel job', style: 'destructive' },
      { text: 'Close job', onPress: onClose },
    ]);
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Close job' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Close this job?')).toBeNull();
});
