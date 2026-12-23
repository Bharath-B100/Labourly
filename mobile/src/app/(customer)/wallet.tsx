import { useRouter } from 'expo-router';
import { LabourlyWalletScreen } from '../../components/LabourlyWalletScreen';
export default function WalletScreen() {
  const router = useRouter();
  return (
    <LabourlyWalletScreen
      onBack={() => {
        if (typeof router.canGoBack === 'function' && !router.canGoBack()) {
          router.replace('/(customer)/home');
        } else {
          router.back();
        }
      }}
    />
  );
}
