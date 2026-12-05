/** Light / dark / system theme, stored per device in localStorage ("sas-theme"). */
export type ThemeChoice = "light" | "dark" | "system";
export const THEME_KEY = "sas-theme";

/** Runs in <head> before the page paints, so there is no flash of the wrong theme. */
export const THEME_BOOT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_KEY}")||"system";var d=c==="dark"||(c==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;
