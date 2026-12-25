// Sends unsaved changes again by itself after a failed save, instead of waiting for the next edit:
// as soon as the connection is back or the tab is looked at again, and every now and then for
// failures the browser doesn't announce (the server was down, the Wi-Fi had no internet).
const RETRY_EVERY = 30_000;

export function watchForRetry(isFailing: () => boolean, retry: () => void) {
  const attempt = () => {
    if (isFailing() && navigator.onLine && document.visibilityState === "visible") retry();
  };
  window.addEventListener("online", attempt);
  document.addEventListener("visibilitychange", attempt);
  const timer = window.setInterval(attempt, RETRY_EVERY);
  return () => {
    window.removeEventListener("online", attempt);
    document.removeEventListener("visibilitychange", attempt);
    window.clearInterval(timer);
  };
}
