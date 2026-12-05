import type { State, WallpaperSettings } from '../shared/domain';
import { localDate } from '../shared/domain';
import { execFile } from 'node:child_process';
export function escapeXml(s: string): string {
  return s.replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!,
  );
}
export function wallpaperSvg(state: State, w: WallpaperSettings): string {
  const today = localDate(),
    tasks = state.tasks.filter((t) => t.date === today),
    day = state.days.find((d) => d.date === today),
    goal = state.goals.find((g) => g.status === 'active');
  const x =
    w.layout === 'center' ? w.width * 0.25 : w.layout === 'right' ? w.width * 0.5 : w.width * 0.09;
  const size = w.fontSize,
    contentWidth = w.width * 0.42,
    maxChars = Math.max(20, Math.floor(contentWidth / (size * 0.57)));
  const cut = (s: string) => escapeXml(s.length > maxChars ? s.slice(0, maxChars - 1) + '…' : s);
  let y = w.height * 0.25;
  const lines: string[] = [];
  const text = (s: string, fontSize: number, color = w.text, weight = 400) => {
    lines.push(
      `<text x="${x}" y="${y}" font-size="${fontSize}" fill="${color}" font-weight="${weight}">${s}</text>`,
    );
    y += fontSize * 1.7;
  };
  text('F O C U S   3 6 5', size * 0.65, w.accent, 600);
  y += size * 0.4;
  text(
    escapeXml(
      new Date(`${today}T12:00:00`).toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    ),
    size * 0.8,
  );
  y += size * 0.4;
  if (w.showGoal) text(cut(goal?.title ?? 'Make room for what matters.'), size * 1.5, w.text, 600);
  text(
    `${day?.percent ?? 0}% complete  ·  ${tasks.filter((t) => t.completed).length} done  ·  ${tasks.filter((t) => !t.completed).length} remaining`,
    size * 0.8,
    w.accent,
  );
  lines.push(
    `<rect x="${x}" y="${y}" width="${contentWidth}" height="5" rx="2.5" fill="${w.text}" opacity="0.12"/><rect x="${x}" y="${y}" width="${(contentWidth * (day?.percent ?? 0)) / 100}" height="5" rx="2.5" fill="${w.accent}"/>`,
  );
  y += size * 2;
  if (w.showTasks)
    for (const t of [...tasks]
      .sort(
        (a, b) =>
          Number(a.completed) - Number(b.completed) ||
          ['high', 'medium', 'low'].indexOf(a.priority) -
            ['high', 'medium', 'low'].indexOf(b.priority),
      )
      .slice(0, 5))
      text(
        `${t.completed ? '✓' : '○'}  ${cut(t.title)}`,
        size * 0.85,
        t.completed ? w.accent : w.text,
      );
  if (w.showQuote) {
    y = Math.max(y + size, w.height * 0.84);
    text('Small steps. Taken every day.', size * 0.75, w.accent);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w.width}" height="${w.height}" viewBox="0 0 ${w.width} ${w.height}"><rect width="100%" height="100%" fill="${w.background}"/><circle cx="${w.width * 0.88}" cy="${w.height * 0.12}" r="${w.height * 0.6}" fill="${w.accent}" opacity="0.035"/><circle cx="${w.width * 0.88}" cy="${w.height * 0.12}" r="${w.height * 0.43}" fill="none" stroke="${w.accent}" stroke-width="1" opacity="0.12"/><g font-family="${w.font},${w.font === 'Georgia' ? 'DejaVu Serif,serif' : w.font === 'Consolas' ? 'DejaVu Sans Mono,monospace' : 'DejaVu Sans,sans-serif'}">${lines.join('')}</g></svg>`;
}
function powershell(script: string): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        Buffer.from(script, 'utf16le').toString('base64'),
      ],
      { windowsHide: true, timeout: 15000 },
      (err, out, stderr) =>
        err
          ? reject(new Error(`Windows wallpaper operation failed: ${stderr || err.message}`))
          : resolve(out.trim()),
    ),
  );
}
export async function getWindowsWallpaper(): Promise<string> {
  if (process.platform !== 'win32')
    throw new Error(
      'Setting the desktop wallpaper is available in the Windows desktop application. You can still preview and export your wallpaper.',
    );
  return powershell("(Get-ItemProperty 'HKCU:\\Control Panel\\Desktop').WallPaper");
}
export async function setWindowsWallpaper(file: string): Promise<void> {
  if (process.platform !== 'win32')
    throw new Error('Desktop wallpaper integration requires Windows.');
  const safe = file.replace(/'/g, "''");
  await powershell(
    `Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class FocusWallpaper { [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool SystemParametersInfo(int a, int b, string c, int d); }'; if (-not [FocusWallpaper]::SystemParametersInfo(20, 0, '${safe}', 3)) { throw 'Windows rejected the wallpaper update' }`,
  );
}
