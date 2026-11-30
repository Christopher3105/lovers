/*
 * Native permission helper bundled only for the Android APK.
 * The normal website does not import this module.
 */
import { Permission, Permissions } from "@capawesome/capacitor-permissions";

const permissionByName = {
  microphone: Permission.Microphone,
  notifications: Permission.Notifications,
};

/**
 * Ask Android for one runtime permission and return true only if granted.
 */
export async function requestDevicePermission(name) {
  const permission = permissionByName[name];
  if (!permission) {
    throw new Error(`Unknown device permission: ${name}`);
  }

  const result = await Permissions.request({ permissions: [permission] });
  const status = result.statuses?.find((item) => item.permission === permission);
  return status?.state === "granted";
}
