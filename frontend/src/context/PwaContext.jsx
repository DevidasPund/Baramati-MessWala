import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  activateWaitingServiceWorker,
  computeInstallButtonState,
  detectInstallPlatform,
  isStandaloneDisplayMode,
  registerServiceWorkerWithUpdates,
} from '../utils/pwa';

const PwaContext = createContext({
  canInstall: false,
  isInstalled: false,
  isNative: false,
  platform: 'other',
  updateAvailable: false,
  triggerInstall: async () => ({ outcome: 'unavailable' }),
  applyUpdate: () => false,
  dismissUpdate: () => {},
});

export const PwaProvider = ({ children }) => {
  const isNative = Boolean(Capacitor?.isNativePlatform?.());
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() =>
    isStandaloneDisplayMode({ isNativePlatform: isNative })
  );
  const [waitingRegistration, setWaitingRegistration] = useState(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [platform] = useState(() => detectInstallPlatform());

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
    };

    const displayMedia =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;

    const handleDisplayChange = () => {
      setIsInstalled(isStandaloneDisplayMode({ isNativePlatform: isNative }));
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    if (displayMedia?.addEventListener) {
      displayMedia.addEventListener('change', handleDisplayChange);
    }

    registerServiceWorkerWithUpdates({
      isNativePlatform: isNative,
      onUpdateReady: (registration) => {
        setWaitingRegistration(registration);
        setUpdateDismissed(false);
      },
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (displayMedia?.removeEventListener) {
        displayMedia.removeEventListener('change', handleDisplayChange);
      }
    };
  }, [isNative]);

  const triggerInstall = useCallback(async () => {
    if (!deferredPrompt) {
      return { outcome: 'unavailable' };
    }
    try {
      await deferredPrompt.prompt();
      const choiceResult = await deferredPrompt.userChoice;
      if (choiceResult?.outcome === 'accepted') {
        setDeferredPrompt(null);
        setIsInstalled(true);
      }
      return { outcome: choiceResult?.outcome || 'dismissed' };
    } catch {
      return { outcome: 'error' };
    }
  }, [deferredPrompt]);

  const applyUpdate = useCallback(() => {
    return activateWaitingServiceWorker(waitingRegistration);
  }, [waitingRegistration]);

  const dismissUpdate = useCallback(() => {
    setUpdateDismissed(true);
  }, []);

  const installState = computeInstallButtonState({
    hasDeferredPrompt: Boolean(deferredPrompt),
    isInstalled,
    isNative,
  });

  return (
    <PwaContext.Provider
      value={{
        canInstall: installState.visible,
        isInstalled,
        isNative,
        platform,
        updateAvailable: Boolean(waitingRegistration && !updateDismissed && !isNative),
        triggerInstall,
        applyUpdate,
        dismissUpdate,
      }}
    >
      {children}
    </PwaContext.Provider>
  );
};

export const usePwaInstall = () => useContext(PwaContext);
