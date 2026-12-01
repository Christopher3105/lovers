/*
 * Native permission and push helper bundled only for the Android APK.
 * The regular website never loads this module.
 *
 * The build script replaces this flag using the Firebase JSON supplied to
 * the Android build. A missing config must never reach the native FCM call.
 */
import { Permission, Permissions } from "@capawesome/capacitor-permissions";
import { PushNotifications } from "@capacitor/push-notifications";

export const firebasePushConfigured = __LOVERS_FIREBASE_PUSH_CONFIGURED__;

const permissionByName = {
  microphone: Permission.Microphone,
};

/**
 * Ask Android for a permission and return true only when it is granted.
 * Notifications use the official Push Notifications plugin's permission API.
 */
export async function requestDevicePermission(name) {
  if (name === "notifications") {
    let status = await PushNotifications.checkPermissions();
    if (status.receive === "prompt" || status.receive === "prompt-with-rationale") {
      status = await PushNotifications.requestPermissions();
    }
    return status.receive === "granted";
  }

  const permission = permissionByName[name];
  if (!permission) {
    throw new Error("Unknown device permission: " + name);
  }

  const result = await Permissions.request({ permissions: [permission] });
  const status = result.statuses?.find((item) => item.permission === permission);
  return status?.state === "granted";
}

export { PushNotifications };
