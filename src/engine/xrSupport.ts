import type * as THREE from 'three';

export interface XRStatus {
  nativeVRSupported: boolean;
  activeSession: XRSession | null;
}

export async function checkWebXRSupport(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { xr?: { isSessionSupported: (mode: string) => Promise<boolean> } };
  if (!nav.xr?.isSessionSupported) return false;
  try {
    return await nav.xr.isSessionSupported('immersive-vr');
  } catch {
    return false;
  }
}

export async function enterNativeVR(renderer: THREE.WebGLRenderer): Promise<XRSession | null> {
  const nav = navigator as Navigator & {
    xr?: {
      requestSession: (mode: string, opts?: Record<string, unknown>) => Promise<XRSession>;
    };
  };
  if (!nav.xr?.requestSession) return null;
  try {
    const session = await nav.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    });
    renderer.xr.enabled = true;
    await renderer.xr.setSession(session);
    return session;
  } catch {
    return null;
  }
}
