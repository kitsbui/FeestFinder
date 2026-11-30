/**
 * Whether the install button shows on this page (ui/install-button.tsx), with none of its code: the
 * frame (web/chrome.tsx) asks here and loads the button, its icon and its sheet only when it will
 * show (a phone, not installed, not put away in the last 7 days).
 */

const DISMISS_KEY = 'ff:install-button-dismissed';
/** Set by runtime/pwa.ts on `appinstalled`, cleared by the head's line when Chrome offers to install again. */
export const INSTALLED_KEY = 'ff:installed';
const WEEK = 7 * 86_400_000;

/** A phone, not a tablet: an iPhone, or an Android whose agent says "Mobile" (an Android tablet's does not; an iPad is not a phone). */
export const isPhone = (ua: string) => /iPhone|iPod/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua));

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };

/** Whether this window is the installed app. */
export function isInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  try { if (matchMedia('(display-mode: standalone)').matches) return true; } catch { /* no matchMedia */ }
  if ((navigator as Navigator & { standalone?: boolean }).standalone) return true;
  // Installed from this browser (Chrome's appinstalled): its tabs stop offering it.
  if (read(INSTALLED_KEY) === '1') return true;
  return new URLSearchParams(location.search).get('source') === 'app';
}

/** The button's rule: a phone, not installed, not put away in the last 7 days. */
export function shouldShowInstall(o: { installed: boolean; phone: boolean; dismissedAt: number | null; now: number }): boolean {
  if (o.installed || !o.phone) return false;
  if (o.dismissedAt && o.now - o.dismissedAt < WEEK) return false;
  return true;
}

/** Whether the button shows on this page. */
export function installButtonShows(): boolean {
  return shouldShowInstall({ installed: isInstalled(), phone: isPhone(navigator.userAgent), dismissedAt: Number(read(DISMISS_KEY) ?? '') || null, now: Date.now() });
}

/** "×": not for 7 days. */
export function dismissInstallButton() { write(DISMISS_KEY, String(Date.now())); }
