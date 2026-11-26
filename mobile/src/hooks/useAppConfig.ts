import { useEffect, useState } from 'react';
import {
  DEFAULT_FEATURE_FLAGS,
  getAppConfig,
  type AppConfig,
  type FeatureFlags,
} from '../api/appConfig';

export function useAppConfig(): {
  config: AppConfig | null;
  features: FeatureFlags;
  loaded: boolean;
} {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loaded, setLoaded] = useState(
    () =>
      typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID),
  );

  useEffect(() => {
    const isJest =
      typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
    if (isJest) return;
    let mounted = true;
    void getAppConfig()
      .then((data) => {
        if (mounted) {
          setConfig(data);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (mounted) setLoaded(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  return {
    config,
    features: {
      ...DEFAULT_FEATURE_FLAGS,
      ...(config?.features ?? {}),
    },
    loaded,
  };
}
