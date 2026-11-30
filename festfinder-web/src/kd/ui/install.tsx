'use client';
/**
 * Installing FeestFinder (growth plan card F, decisions D17 and D18): one strip on a phone after
 * the first visit, part of the frame (a solid bar right above the tab bar, never floating over the
 * page), once per device and 30 days after "✕"; an "Cài ứng dụng" row in "Tôi"; and the steps for
 * each browser: Chrome's own prompt where it has one, else ⋮ › "Thêm vào màn hình chính"; Share ›
 * "Thêm vào MH chính" on an iPhone; "Mở trong Safari" inside another app's browser.
 */
import { useEffect, useState } from 'react';
import { CaretRightIcon, CheckIcon, DotsThreeIcon, DotsThreeVerticalIcon, ExportIcon, PlusSquareIcon, XIcon } from '@phosphor-icons/react/ssr';
import { FF } from '@/runtime/ff';
import { canPromptInstall, promptInstall } from '@/runtime/pwa';
import { pick, type Lang } from '../copy';
import { Button, LinkButton } from './actions';
import { dismissStrip, isInstalled } from './install-gate';
import { Sheet } from './sheet';

export type Platform = 'ios' | 'ios-chrome' | 'ios-webview' | 'android' | 'android-webview' | 'desktop';

/** The browsers inside Zalo, Facebook, Messenger, Instagram, TikTok and the like: none of them installs. */
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|Zalo|Line\/|Messenger|TikTok|musical_ly|BytedanceWebview|Snapchat|Twitter|GSA\//i;

/** Which steps fit this browser. */
export function platformOf(ua: string): Platform {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
  if (ios) return IN_APP.test(ua) ? 'ios-webview' : /CriOS|FxiOS|EdgiOS/.test(ua) ? 'ios-chrome' : 'ios';
  if (/Android/.test(ua)) return IN_APP.test(ua) || /; wv\)/.test(ua) ? 'android-webview' : 'android';
  return 'desktop';
}

/** Safari's own version ("Version/26.0"): from 26 the Share button sits behind "•••". */
export const safariVersion = (ua: string) => Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0);

const COPY = {
  title: { en: 'Install FeestFinder', vi: 'Cài FeestFinder' },
  install: { en: 'Install', vi: 'Cài' },
  row: { en: 'Install the app', vi: 'Cài ứng dụng' },
  installed: { en: 'Installed', vi: 'Đã cài' },
  dismiss: { en: 'Not now', vi: 'Để sau' },
  close: { en: 'Close', vi: 'Đóng' },
  iosShare: { en: 'Tap Share', vi: 'Bấm Chia sẻ' },
  iosMore: { en: 'Tap ••• then Share', vi: 'Bấm ••• rồi Chia sẻ' },
  iosChromeShare: { en: 'Tap Share in the address bar', vi: 'Bấm Chia sẻ trên thanh địa chỉ' },
  iosAdd: { en: 'Choose “Add to Home Screen” (scroll down if you don’t see it)', vi: 'Chọn “Thêm vào MH chính” (kéo xuống nếu chưa thấy)' },
  add: { en: 'Tap Add', vi: 'Bấm Thêm' },
  androidMenu: { en: 'Tap ⋮ at the top', vi: 'Bấm ⋮ ở góc trên' },
  androidAdd: { en: 'Choose “Add to Home screen”', vi: 'Chọn “Thêm vào màn hình chính”' },
  androidInstall: { en: 'Tap Install', vi: 'Bấm Cài đặt' },
  androidWebview: { en: 'Open in Chrome to install', vi: 'Mở trong Chrome để cài' },
  openChrome: { en: 'Open in Chrome', vi: 'Mở trong Chrome' },
  desktopMenu: { en: 'Open the browser’s menu', vi: 'Mở menu của trình duyệt' },
  desktopAdd: { en: 'Choose “Install FeestFinder”', vi: 'Chọn “Cài đặt FeestFinder”' },
  webview: { en: 'Open in Safari to install', vi: 'Mở trong Safari để cài' },
  pushNote: { en: 'Once installed, notifications work', vi: 'Cài xong, thông báo hoạt động' },
};

/** What the install parts need: whether it is installed, which steps fit, and the tap. */
export function useInstall() {
  const [state, setState] = useState<{ installed: boolean; platform: Platform; native: boolean } | null>(null);
  useEffect(() => {
    const update = () => setState({ installed: isInstalled(), platform: platformOf(navigator.userAgent), native: canPromptInstall() });
    update();
    window.addEventListener('ff:installable', update);
    window.addEventListener('ff:installed', update);
    return () => { window.removeEventListener('ff:installable', update); window.removeEventListener('ff:installed', update); };
  }, []);
  return state;
}

export function InstallSheet({ lang, platform, onClose }: { lang: Lang; platform: Platform; onClose: () => void }) {
  const T = pick(COPY, lang);
  const steps: [typeof ExportIcon, string][] = platform === 'ios'
    ? [safariVersion(navigator.userAgent) >= 26 ? [DotsThreeIcon, T.iosMore] : [ExportIcon, T.iosShare], [PlusSquareIcon, T.iosAdd], [CheckIcon, T.add]]
    : platform === 'ios-chrome'
      ? [[ExportIcon, T.iosChromeShare], [PlusSquareIcon, T.iosAdd], [CheckIcon, T.add]]
      : platform === 'android'
        ? [[DotsThreeVerticalIcon, T.androidMenu], [PlusSquareIcon, T.androidAdd], [CheckIcon, T.androidInstall]]
        : [[DotsThreeVerticalIcon, T.desktopMenu], [PlusSquareIcon, T.desktopAdd], [CheckIcon, T.add]];
  // An app's own browser cannot install: Chrome opens the same page (Android's intent link).
  const inChrome = typeof location === 'undefined' ? '' : `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;package=com.android.chrome;end`;
  return (
    <Sheet title={T.title} closeLabel={T.close} onClose={onClose}>
      {platform === 'ios-webview' ? (
        <p className="kd-t pb-4">{T.webview}</p>
      ) : platform === 'android-webview' ? (
        <div className="flex flex-col items-start gap-3 pb-4">
          <p className="kd-t">{T.androidWebview}</p>
          <LinkButton href={inChrome} external tone="acc">{T.openChrome}</LinkButton>
        </div>
      ) : (
        <ol className="flex flex-col gap-3 pb-4">
          {steps.map(([Icon, text], i) => (
            <li key={i} className="flex min-h-12 items-center gap-3">
              <span className="kd-num flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/5 text-fg-1">{i + 1}</span>
              <Icon size={22} aria-hidden="true" />
              <span className="kd-t">{text}</span>
            </li>
          ))}
          {platform === 'ios' ? <li className="kd-s">{T.pushNote}</li> : null}
        </ol>
      )}
    </Sheet>
  );
}

/** Tap to install: the browser's prompt when it has one, else the steps. Returns whether a sheet should open. */
async function install(): Promise<boolean> {
  if (await promptInstall()) return false;
  FF.track('install_prompt', { kind: 'steps' });
  return true;
}

/** The phone's strip above the tab bar: the frame renders it only when it shows (install-gate.ts). */
export function InstallBar({ lang }: { lang: Lang }) {
  const T = pick(COPY, lang);
  const st = useInstall();
  const [show, setShow] = useState(true);
  const [sheet, setSheet] = useState(false);
  if (!st || !show || st.installed) return sheet && st ? <InstallSheet lang={lang} platform={st.platform} onClose={() => setSheet(false)} /> : null;
  const close = () => { dismissStrip(); setShow(false); };
  return (
    <>
      <div className="kd-install" role="region" aria-label={T.title}>
        <img src="/ui/assets/ff-appicon.svg" alt="" width={32} height={32} className="size-8 rounded-lg" />
        <span className="kd-hs min-w-0 flex-1 kd-ell">{T.title}</span>
        <Button size="sm" onClick={async () => { if (await install()) setSheet(true); }}>{T.install}</Button>
        <button type="button" className="kd-ib -mr-2" aria-label={T.dismiss} onClick={close}><XIcon size={18} aria-hidden="true" /></button>
      </div>
      {sheet ? <InstallSheet lang={lang} platform={st.platform} onClose={() => setSheet(false)} /> : null}
    </>
  );
}

/** "Cài ứng dụng" in "Tôi": the steps or the prompt; "Đã cài" in the installed app. */
export function InstallRow({ lang, className }: { lang: Lang; className?: string }) {
  const T = pick(COPY, lang);
  const st = useInstall();
  const [sheet, setSheet] = useState(false);
  if (!st) return null;
  if (st.installed) {
    return <div className={className ?? 'kd-lrow min-h-13'}><span className="kd-h min-w-0 flex-1 kd-ell">{T.row}</span><span className="kd-s">{T.installed}</span></div>;
  }
  return (
    <>
      <button type="button" className={className ?? 'kd-lrow min-h-13 w-full text-left'} onClick={async () => { if (await install()) setSheet(true); }}>
        <span className="kd-h min-w-0 flex-1 kd-ell">{T.row}</span>
        <CaretRightIcon size={16} className="shrink-0 text-fg-3" aria-hidden="true" />
      </button>
      {sheet ? <InstallSheet lang={lang} platform={st.platform} onClose={() => setSheet(false)} /> : null}
    </>
  );
}
