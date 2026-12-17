import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { settings } from '../meta/state.ts';
import { privateMode } from './privacy.ts';

const native = Capacitor.isNativePlatform();

function vib(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}

export const haptic = {
  /** The single haptic of a private turn step (same for every role); works while private mode mutes the rest. */
  turn() {
    if (!settings.haptics) return;
    native ? void Haptics.impact({ style: ImpactStyle.Medium }) : vib(14);
  },
  light() {
    if (!settings.haptics || privateMode.on) return;
    native ? void Haptics.impact({ style: ImpactStyle.Light }) : vib(6);
  },
  medium() {
    if (!settings.haptics || privateMode.on) return;
    native ? void Haptics.impact({ style: ImpactStyle.Medium }) : vib(14);
  },
  heavy() {
    if (!settings.haptics || privateMode.on) return;
    native ? void Haptics.impact({ style: ImpactStyle.Heavy }) : vib(30);
  },
  success() {
    if (!settings.haptics || privateMode.on) return;
    native ? void Haptics.notification({ type: NotificationType.Success }) : vib([20, 40, 30]);
  },
  warning() {
    if (!settings.haptics || privateMode.on) return;
    native ? void Haptics.notification({ type: NotificationType.Warning }) : vib([30, 60, 30]);
  },
};
