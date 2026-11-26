import {
  fireEvent,
  render,
  screen,
  cleanup,
} from '@testing-library/react-native';
import {
  LabourlySavedWorkersScreen,
  type SavedWorker,
} from '../components/LabourlySavedWorkersScreen';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));

afterEach(async () => {
  await cleanup();
});

const FIXTURE_WORKERS: SavedWorker[] = [
  {
    id: 'worker-1',
    name: 'Karthik Rajan',
    trade: 'Electrician',
    rating: 4.8,
    dailyRate: 850,
    location: 'RS Puram, Coimbatore, Tamil Nadu',
    experienceYears: 6,
    isSaved: true,
  },
  {
    id: 'worker-2',
    name: 'Murugan S',
    trade: 'Carpenter',
    rating: 4.6,
    dailyRate: null,
    location: 'Gandhipuram, Coimbatore, Tamil Nadu',
    experienceYears: 9,
    isSaved: true,
  },
];

describe('LabourlySavedWorkersScreen', () => {
  test('renders API-provided saved workers and handles interactions', async () => {
    const handleBack = jest.fn();
    const handleSelectWorker = jest.fn();
    const handleToggleSave = jest.fn();

    await render(
      <LabourlySavedWorkersScreen
        workers={FIXTURE_WORKERS}
        onBack={handleBack}
        onSelectWorker={handleSelectWorker}
        onToggleSave={handleToggleSave}
      />,
    );

    expect(screen.getByText('Saved Workers')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(handleBack).toHaveBeenCalledTimes(1);

    expect(screen.getByText('Karthik Rajan')).toBeTruthy();
    expect(screen.getByText('Electrician')).toBeTruthy();
    expect(screen.getByText('4.8')).toBeTruthy();
    expect(screen.getByText(/₹ 850/)).toBeTruthy();
    expect(screen.getByText('RS Puram, Coimbatore, Tamil Nadu')).toBeTruthy();

    expect(screen.getByText('Murugan S')).toBeTruthy();
    expect(screen.getByText('Carpenter')).toBeTruthy();
    expect(screen.getByText('Price by quotation')).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Worker Karthik Rajan, Electrician' }),
    );
    expect(handleSelectWorker).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Karthik Rajan', trade: 'Electrician' }),
    );

    await fireEvent.press(
      screen.getByRole('button', { name: 'Heart for Karthik Rajan' }),
    );
    expect(handleToggleSave).toHaveBeenCalledWith('worker-1', false);
  });

  test('renders honest empty state when no saved workers exist', async () => {
    const handleExplore = jest.fn();

    await render(
      <LabourlySavedWorkersScreen onExploreWorkers={handleExplore} />,
    );

    expect(screen.getByText('No saved workers yet')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Explore workers' }),
    );
    expect(handleExplore).toHaveBeenCalledTimes(1);
  });
});
