import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { PushNotifications } from '@capacitor/push-notifications';
import toast from 'react-hot-toast';

let initialized = false;

/**
 * Initializes Capacitor native Android behaviors (hardware back button,
 * offline/online network awareness, and FCM push token listeners) without
 * altering desktop/mobile web browser behavior.
 */
export function initNativeMobileBridge() {
  if (initialized) return;
  initialized = true;

  // Network connectivity handling (works on both Android and Web)
  if (Capacitor.isNativePlatform()) {
    Network.addListener('networkStatusChange', (status) => {
      if (!status.connected) {
        toast.error('इंटरनेट कनेक्शन बंद झाले आहे. (No internet connection.)', { id: 'network-offline' });
      } else {
        toast.dismiss('network-offline');
      }
    }).catch(() => {});

    // Android hardware back button: navigate back in SPA history before exiting
    CapApp.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack || window.history.length > 1) {
        window.history.back();
      } else {
        CapApp.exitApp();
      }
    }).catch(() => {});

    // Defensive FCM registration (requires android/app/google-services.json)
    PushNotifications.checkPermissions()
      .then(async (perm) => {
        if (perm.receive === 'prompt') {
          perm = await PushNotifications.requestPermissions();
        }
        if (perm.receive === 'granted') {
          await PushNotifications.register();
        }
      })
      .catch(() => {
        // Pending google-services.json on Android client
      });

    PushNotifications.addListener('registration', (token) => {
      if (token?.value) {
        sessionStorage.setItem('messmate_fcm_token', token.value);
      }
    }).catch(() => {});

    PushNotifications.addListener('registrationError', () => {
      // Pending Firebase Android configuration
    }).catch(() => {});
  }
}
