// Trailing-edge debounce; call .flush() to run a pending call immediately.
export function debounce(fn, ms) {
  let timer = null;
  let args = null;
  const run = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    fn(...args);
  };
  const debounced = (...a) => {
    args = a;
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  };
  debounced.flush = run;
  return debounced;
}
