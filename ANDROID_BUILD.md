# Lovers Android APK

This repository can build an Android APK from the existing Lovers website using Capacitor.

## Build an APK with GitHub

1. Open the repository on GitHub.
2. Open the **Actions** tab.
3. Select **Build Lovers Android APK**.
4. Press **Run workflow** and confirm.
5. When the workflow finishes successfully, open that workflow run.
6. Download the **lovers-debug-apk** artifact and extract it.
7. Install `app-debug.apk` on the Android device.

The workflow builds a debug APK for testing. It is not a Play Store release build.

## What the APK contains

The build script copies the website HTML, CSS, JavaScript, icons, stickers and related assets into the Android app. It does not delete or replace the existing GitHub Pages website.

The app still connects to the existing Supabase project, so an internet connection is needed for login, messages, gallery files and other cloud data.

When the website code changes, run the workflow again to create an APK containing those changes.

## App identity

- App name: Lovers
- Android application ID: `com.christopher3105.lovers`

The application ID should not be changed after people begin installing the app, because Android uses it to identify the installed application.

## Android permissions

The APK declares the permissions used by the app:

- **Microphone:** Android asks when the user taps the voice-message microphone. The permission is needed for voice recording.
- **Notifications:** Android asks after sign-in on Android 13 and newer. Earlier Android versions do not show this runtime prompt.

A user can deny either permission and later enable it in Android Settings → Apps → Lovers → Permissions.

## Notifications

The notification permission only allows the app to display notifications. It does **not** connect the app to a push service. Background message alerts still require Firebase Cloud Messaging, a Firebase Android configuration file, device-token registration, and a trusted server-side sender.

Do not put Firebase server credentials or a Supabase service-role key in website JavaScript or in the APK.
