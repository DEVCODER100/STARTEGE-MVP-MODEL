// Light/dark for public pages. The dark colours live in app/globals.css and apply only
// to pages marked with the "site-theme" class, so the signed-in app stays light.
export const THEME_KEY = "stratege-theme";

// Runs in <head> before first paint: stored choice first, otherwise the device setting.
export const THEME_SCRIPT = `(function(){try{var m=matchMedia("(prefers-color-scheme: dark)");function a(){var s=null;try{s=localStorage.getItem("${THEME_KEY}")}catch(e){}document.documentElement.setAttribute("data-theme",s==="dark"||s==="light"?s:m.matches?"dark":"light")}a();m.addEventListener("change",a);addEventListener("storage",a)}catch(e){}})()`;
