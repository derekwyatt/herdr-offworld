// Ctrl-click (Cmd-click on macOS) in terminals, for layouts that list "link-router" in
// their root "link_handlers":
//   an image path   -> a preview window with zoom controls (main.js)
//   any other file  -> the Neovide-hosted Neovim (helpers/open-file.sh), at :line:col if given
//   an http(s) URL  -> the default browser
// Windows + WSL: helpers run in WSL, where the terminals and Neovim live.
//   WSL as "This computer" (Settings > Machines, settings().wsl): the terminals have no machine,
//     exec without `on` already runs inside the distro, and link.path is a Linux path.
//   WSL added as a machine (before 0.1.19): helpers run with `on`; link.path is null (remote), so
//     the raw text is parsed and resolved against the terminal's folder.

import { exec, appHome, openOverlay, notify, window, settings } from "herdr";

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|svg|ico|tiff?)$/i;
const PREVIEW_DIR = ".link-previews"; // under the app home; hidden, so saving there reloads nothing

const windowsHome = () => /^[A-Za-z]:[\\/]/.test(appHome());
// "This computer" is a WSL distro: a terminal without a machine is a WSL one.
const wslLocal = () => Boolean(settings()?.wsl);
const posixPath = (p) => {
  const s = p.replaceAll("\\", "/"), m = /^([A-Za-z]):\/(.*)$/.exec(s);
  return m ? `/mnt/${m[1].toLowerCase()}/${m[2]}` : s;
};
const home = () => posixPath(appHome());
const helper = (name) => `${home()}/mods/link-router/helpers/${name}`;
// A machine's core runs programs with a plain PATH; nvim lives in ~/.local/bin.
const sh = (args, on, timeout = 25000) => exec("sh",
  ["-c", 'PATH="$HOME/.local/bin:$HOME/bin:$PATH"; export PATH; exec sh "$@"', "sh", ...args],
  on ? { on, timeout } : { timeout });

// "src/a.rs:42:7", "a.py(10,3)", "file:///home/me/x.md" -> { path, line, col }
export function parse(raw) {
  let s = String(raw ?? "").trim();
  if (/^file:/i.test(s)) {
    s = s.replace(/^file:\/\/[^/]*/i, "").replace(/^file:/i, "");
    try { s = decodeURIComponent(s); } catch {}
  }
  let m = /^(.*?):(\d+)(?::(\d+))?:?$/.exec(s);
  if (m && m[1]) return { path: m[1], line: m[2], col: m[3] ?? null };
  m = /^(.*?)\((\d+)(?:,\s*(\d+))?\)$/.exec(s);
  if (m && m[1]) return { path: m[1], line: m[2], col: m[3] ?? null };
  return { path: s, line: null, col: null };
}

function fail(title, error) {
  const body = String(error?.stderr || error?.message || error).trim().slice(0, 400);
  notify({ title, body, level: "error" });
}

// Bring a Windows program to the front. Run from Herdr itself (no `on`): Herdr holds the
// foreground after the click, and Windows lets the foreground app's children take it.
// With WSL as "This computer" the same call goes through the distro and back out to Windows
// (powershell.exe is on the distro's PATH); raise.ps1's Alt tap is what gets it the foreground then.
async function raise(name) {
  if (window()?.platform !== "windows") return;
  const script = `${appHome()}\\mods\\link-router\\helpers\\raise.ps1`;
  const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, name];
  await exec("powershell.exe", args, { timeout: 10000 }).catch(() => {});
}

async function openUrl(url, from) {
  if (window()?.platform === "macos") return exec("open", [url]);
  // Windows: its own URL handler, run from Herdr itself (no `on`), so the browser it starts may
  // take the foreground from Herdr. No shell in between, so "&" in a URL is safe.
  if (window()?.platform === "windows") return exec("rundll32.exe", ["url.dll,FileProtocolHandler", url], { timeout: 10000 });
  const r = await sh([helper("open-url.sh"), url], from ?? null);
  if (r.code !== 0) throw r;
}

async function previewImage(path, cwd, on) {
  const dir = `${home()}/${PREVIEW_DIR}`;
  const r = await sh([helper("stage-image.sh"), cwd ?? "/", path, dir], on);
  if (r.code !== 0) throw r;
  const [name, w0, h0] = r.stdout.trim().split(/\s+/);
  // A window, sized by its content (main.js): it grows and shrinks with the zoom.
  openOverlay({
    mod: "link-router", kind: "window", key: "link-preview",
    props: { image: `${PREVIEW_DIR}/${name}`, name: path.split("/").pop(), width: w0, height: h0 },
  });
}

async function openFile(p, cwd, on) {
  const r = await sh([helper("open-file.sh"), cwd ?? "/", p.path, p.line ?? "", p.col ?? ""], on, 25000);
  if (r.code !== 0) throw r;
  await raise("neovide");
}

export async function handleLink({ link, source }) {
  if (link.kind === "url") {
    // WSL as "This computer": Herdr's own opener starts the default browser straight from the
    // app, which keeps the right to bring it to the front. From here it would go through the distro.
    if (windowsHome() && wslLocal()) return "pass";
    try { await openUrl(link.url, source.machine ?? null); } catch (e) { fail("Couldn't open the link in the browser", e); }
    return "handled";
  }
  // Files: helpers run on the clicked terminal's machine. On Windows that must be WSL
  // (Neovim and the helpers live there); a Windows-side terminal keeps Herdr's own opener.
  const on = source.machine ?? null;
  if (windowsHome() && !on && !wslLocal()) return "pass";
  // Herdr gives the place itself when it knows it (link.line / link.column); else it is parsed.
  const parsed = parse(link.raw);
  const p = { path: link.path || parsed.path, line: link.line ?? parsed.line, col: link.column ?? parsed.col };
  if (!p.path) return "pass";
  if (IMAGE.test(p.path)) {
    try { await previewImage(p.path, source.cwd, on); } catch (e) { fail("Couldn't preview the image", e); }
    return "handled";
  }
  try { await openFile(p, source.cwd, on); } catch (e) { fail("Couldn't open the file in Neovide", e); }
  return "handled";
}
