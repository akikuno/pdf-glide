// Browser-only simulation. Native platform exports are not modified.
export * from "react-native-web";
import { Platform as WebPlatform, StatusBar as WebStatusBar } from "react-native-web";
const android = new URLSearchParams(window.location.search).has("android");
export const Platform = android ? { ...WebPlatform, OS: "android" } : WebPlatform;
export const StatusBar = android ? { currentHeight: 36 } : WebStatusBar;
