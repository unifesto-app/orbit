// The widgets are an extra: when a step of theirs fails, the app goes on without it.
// What failed, and the native error's code: never its message, which can carry a path or a URL.
export const warn = (what: string, e?: unknown) => {
  const code = (e as { code?: unknown } | null | undefined)?.code;
  console.warn(`Widgets: ${what}${typeof code === 'string' && /^[A-Z_]+$/.test(code) ? ` (${code})` : ''}`);
};
export const quiet = (what: string, f: () => unknown) => {
  try {
    void Promise.resolve(f()).catch((e) => warn(what, e));
  } catch (e) {
    warn(what, e);
  }
};
