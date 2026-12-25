export type NativePlatform = "windows" | "android" | "web";

export interface NativeStatus {
  platform: NativePlatform;
  autostartEnabled: boolean;
  pilotReady: boolean;
  screenWidth: number;
  screenHeight: number;
}

export interface ScreenCaptureResult {
  width: number;
  height: number;
  dataUrl: string;
}

interface TauriCoreApi {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface TauriEventApi {
  listen: (event: string, cb: (ev: { payload: unknown }) => void) => Promise<() => void>;
}

interface DoomAndroidBridge {
  isNative?: () => boolean;
  isPilotEnabled?: () => boolean;
  openAccessibilitySettings?: () => void;
  openApp?: (appName: string) => string;
  pilotTap?: (normX: number, normY: number) => boolean;
  pilotSwipe?: (x1: number, y1: number, x2: number, y2: number, durationMs: number) => boolean;
  pilotType?: (text: string) => boolean;
  pilotGlobalAction?: (action: string) => boolean;
  getScreenSize?: () => string;
}

declare global {
  interface Window {
    __TAURI__?: {
      core?: TauriCoreApi;
      event?: TauriEventApi;
    };
    __TAURI_INTERNALS__?: {
      invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
    DoomAndroid?: DoomAndroidBridge;
  }
}

function getTauriInvoke(): TauriCoreApi["invoke"] | null {
  if (typeof window === "undefined") return null;
  if (window.__TAURI__?.core?.invoke) return window.__TAURI__.core.invoke;
  if (window.__TAURI_INTERNALS__?.invoke) return window.__TAURI_INTERNALS__.invoke;
  return null;
}

export function detectNativePlatform(): NativePlatform {
  if (typeof window === "undefined") return "web";
  if (getTauriInvoke()) return "windows";
  if (window.DoomAndroid?.isNative?.()) return "android";
  return "web";
}

export async function getNativeStatus(): Promise<NativeStatus> {
  const platform = detectNativePlatform();

  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        const res = await invoke<{
          autostart_enabled: boolean;
          screen_width: number;
          screen_height: number;
        }>("native_get_status");
        return {
          platform: "windows",
          autostartEnabled: Boolean(res?.autostart_enabled),
          pilotReady: true,
          screenWidth: res?.screen_width || 1920,
          screenHeight: res?.screen_height || 1080,
        };
      } catch {
        return {
          platform: "windows",
          autostartEnabled: false,
          pilotReady: true,
          screenWidth: 1920,
          screenHeight: 1080,
        };
      }
    }
  }

  if (platform === "android" && window.DoomAndroid) {
    const sizeStr = window.DoomAndroid.getScreenSize?.() || "1080x2400";
    const [w, h] = sizeStr.split("x").map((n) => parseInt(n, 10) || 1080);
    return {
      platform: "android",
      autostartEnabled: true,
      pilotReady: Boolean(window.DoomAndroid.isPilotEnabled?.()),
      screenWidth: w,
      screenHeight: h,
    };
  }

  return {
    platform: "web",
    autostartEnabled: false,
    pilotReady: false,
    screenWidth: typeof window !== "undefined" ? window.screen.width : 1920,
    screenHeight: typeof window !== "undefined" ? window.screen.height : 1080,
  };
}

/**
 * 0.1-second local command detector (no AI call needed for instant app launching or system controls)
 */
export function matchInstantOsCommand(prompt: string): {
  matched: boolean;
  kind?: "open_app" | "system";
  target?: string;
} {
  const clean = prompt.trim();
  if (clean.length > 90) return { matched: false };

  const openMatch = clean.match(
    /^(?:hey\s+doom[,\s]+|doom[,\s]+|please\s+)?(?:open|launch|start|run)\s+([a-zA-Z0-9 .+\-_]{2,40})$/i
  );
  if (openMatch) {
    const target = openMatch[1].trim();
    if (!/\b(file|pdf|chat|project|tab|window|prompt)\b/i.test(target)) {
      return { matched: true, kind: "open_app", target };
    }
  }

  const sysMatch = clean.match(
    /^(?:hey\s+doom[,\s]+|doom[,\s]+)?(lock\s+screen|lock\s+pc|lock\s+laptop|mute|unmute|volume\s+up|volume\s+down|go\s+home|go\s+back)$/i
  );
  if (sysMatch) {
    return { matched: true, kind: "system", target: sysMatch[1].toLowerCase().trim() };
  }

  return { matched: false };
}

export async function nativeOpenApp(appName: string): Promise<{ ok: boolean; message: string }> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, message: "Native Windows bridge unavailable." };
    try {
      const msg = await invoke<string>("native_open_app", { appName });
      return { ok: true, message: msg || `Opened ${appName}` };
    } catch (e) {
      return { ok: false, message: String(e) };
    }
  }

  if (platform === "android" && window.DoomAndroid?.openApp) {
    const msg = window.DoomAndroid.openApp(appName);
    return { ok: !msg.toLowerCase().startsWith("error"), message: msg };
  }

  return {
    ok: false,
    message:
      "Local app launching runs inside the installed DOOM Windows (.exe) or Android (.apk) app.",
  };
}

export async function nativeSystemAction(action: string): Promise<{ ok: boolean; message: string }> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, message: "Native Windows bridge unavailable." };
    try {
      const msg = await invoke<string>("native_system_action", { action });
      return { ok: true, message: msg };
    } catch (e) {
      return { ok: false, message: String(e) };
    }
  }
  if (platform === "android" && window.DoomAndroid?.pilotGlobalAction) {
    const mapped = action.includes("back") ? "back" : "home";
    const ok = window.DoomAndroid.pilotGlobalAction(mapped);
    return { ok, message: ok ? `Executed Android ${mapped}` : "Enable DOOM Pilot Accessibility service first." };
  }
  return { ok: false, message: "System actions require the native DOOM app." };
}

export async function nativeCaptureScreen(): Promise<ScreenCaptureResult | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke<ScreenCaptureResult>("native_capture_screen");
  } catch {
    return null;
  }
}

export async function nativeMouseAction(params: {
  action: "click" | "double_click" | "right_click" | "move";
  normX: number;
  normY: number;
}): Promise<boolean> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return false;
    await invoke("native_mouse_action", {
      action: params.action,
      normX: Math.max(0, Math.min(1000, Math.round(params.normX))),
      normY: Math.max(0, Math.min(1000, Math.round(params.normY))),
    });
    return true;
  }
  if (platform === "android" && window.DoomAndroid?.pilotTap) {
    return Boolean(window.DoomAndroid.pilotTap(params.normX, params.normY));
  }
  return false;
}

export async function nativeTypeText(text: string): Promise<boolean> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return false;
    await invoke("native_type_text", { text });
    return true;
  }
  if (platform === "android" && window.DoomAndroid?.pilotType) {
    return Boolean(window.DoomAndroid.pilotType(text));
  }
  return false;
}

export async function nativePressKey(key: string): Promise<boolean> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return false;
    await invoke("native_press_key", { key });
    return true;
  }
  if (platform === "android" && window.DoomAndroid?.pilotGlobalAction) {
    return Boolean(window.DoomAndroid.pilotGlobalAction(key));
  }
  return false;
}

export async function nativeScroll(delta: number): Promise<boolean> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return false;
    await invoke("native_scroll", { delta });
    return true;
  }
  if (platform === "android" && window.DoomAndroid?.pilotSwipe) {
    const down = delta < 0;
    return Boolean(
      window.DoomAndroid.pilotSwipe(500, down ? 720 : 280, 500, down ? 280 : 720, 320)
    );
  }
  return false;
}

export async function nativeSetAutostart(enabled: boolean): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    return await invoke<boolean>("native_set_autostart", { enabled });
  } catch {
    return false;
  }
}

export function openAndroidPilotSettings(): void {
  window.DoomAndroid?.openAccessibilitySettings?.();
}

export async function subscribeNativeEvents(handlers: {
  onWake?: () => void;
  onPilotAbort?: () => void;
}): Promise<() => void> {
  const unsubs: Array<() => void> = [];
  if (typeof window !== "undefined" && window.__TAURI__?.event?.listen) {
    if (handlers.onWake) {
      const u1 = await window.__TAURI__.event.listen("doom-wake", () => handlers.onWake?.());
      unsubs.push(u1);
    }
    if (handlers.onPilotAbort) {
      const u2 = await window.__TAURI__.event.listen("doom-pilot-abort", () =>
        handlers.onPilotAbort?.()
      );
      unsubs.push(u2);
    }
  }
  return () => {
    for (const u of unsubs) {
      try {
        u();
      } catch {
        // ignore
      }
    }
  };
}
