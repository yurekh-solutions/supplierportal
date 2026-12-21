type InstrumentedWindow = Window & {
  __RITZYARD_PRERENDER__?: boolean;
  dataLayer?: Array<{ event: 'supplier_application_accepted' }>;
};

const runtime = typeof window === 'undefined' ? undefined : window as InstrumentedWindow;
export const isPrerender = runtime?.__RITZYARD_PRERENDER__ === true;

// Enable only after the site has approved an analytics configuration and its consent policy.
export function recordAcceptedApplication() {
  if (!runtime || isPrerender || import.meta.env.VITE_ENABLE_LEAD_EVENTS !== 'true') return;
  try {
    (runtime.dataLayer ??= []).push({ event: 'supplier_application_accepted' });
  } catch {
    // Analytics must never turn an accepted form submission into an error.
  }
}
