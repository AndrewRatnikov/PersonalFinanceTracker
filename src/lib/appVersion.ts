// package.json has no version field, so the app version is a constant. In its
// own module so that code which must not open IndexedDB at import can read it.
export const APP_VERSION = '1.0.0'
