import { useEffect, useState } from 'react';
import {
  Palette,
  Timer,
  Image,
  Database,
  Check,
  Download,
  Upload,
  ShieldCheck,
  Monitor,
  RotateCcw,
  Save,
  Sun,
  Moon,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { bridge, useApp } from './store';
import { Field, Modal } from './components';
import {
  preferencesSchema,
  wallpaperSchema,
  type State,
  type Preferences,
  type WallpaperSettings,
} from '../shared/domain';
export function Settings({
  data,
  onClose,
  initial = 'appearance',
}: {
  data: State;
  onClose: () => void;
  initial?: string;
}) {
  const { run, busy } = useApp(),
    [tab, setTab] = useState(initial),
    [prefs, setPrefs] = useState<Preferences>(data.preferences),
    [wall, setWall] = useState<WallpaperSettings>(data.wallpaper),
    [svg, setSvg] = useState(''),
    [error, setError] = useState('');
  const p = <K extends keyof Preferences>(key: K, value: Preferences[K]) =>
    setPrefs((f) => ({ ...f, [key]: value }));
  const w = <K extends keyof WallpaperSettings>(key: K, value: WallpaperSettings[K]) =>
    setWall((f) => ({ ...f, [key]: value }));
  useEffect(() => {
    if (tab !== 'wallpaper') return;
    let alive = true;
    const timeout = setTimeout(() => {
      const parsed = wallpaperSchema.safeParse(wall);
      if (parsed.success)
        bridge
          .request('wallpaper.preview', parsed.data)
          .then((s) => {
            if (alive) {
              setSvg(s as string);
              setError('');
            }
          })
          .catch((e) => {
            if (alive) setError(String(e));
          });
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timeout);
    };
  }, [wall, tab]);
  async function save() {
    const schema = tab === 'wallpaper' ? wallpaperSchema : preferencesSchema;
    const result = schema.safeParse(tab === 'wallpaper' ? wall : prefs);
    if (!result.success) {
      setError(result.error.issues[0].message);
      return false;
    }
    if (await run(tab === 'wallpaper' ? 'wallpaper.save' : 'preferences.save', result.data)) {
      useApp.getState().notify('Your preferences have been saved');
      return true;
    }
    return false;
  }
  const chooseTheme = (theme: WallpaperSettings['theme']) => {
    const colors = {
      dark: ['#111d28', '#f4f7fa', '#67d5b4'],
      blue: ['#102f54', '#edf5ff', '#73b5ff'],
      white: ['#f4f1ea', '#21312e', '#16836b'],
      green: ['#102f29', '#eef7ed', '#a6d5a0'],
      custom: [wall.background, wall.text, wall.accent],
    }[theme];
    setWall((f) => ({ ...f, theme, background: colors[0], text: colors[1], accent: colors[2] }));
  };
  return (
    <Modal
      title="Make it your space."
      subtitle="A system that works the way you do."
      onClose={onClose}
      wide
    >
      <div className="settings-tabs">
        {[
          { id: 'appearance', label: 'Appearance', icon: Palette },
          { id: 'focus', label: 'Focus & targets', icon: Timer },
          { id: 'wallpaper', label: 'Wallpaper', icon: Image },
          { id: 'data', label: 'Your data', icon: Database },
        ].map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'active' : ''}
            onClick={() => {
              setTab(t.id);
              setError('');
            }}
          >
            <t.icon size={16} />
            {t.label}
          </button>
        ))}
      </div>
      <div className="settings-content">
        {tab === 'appearance' && (
          <>
            <div className="settings-heading">
              <h3>A calm place to get things done.</h3>
              <p>Choose a look that feels right for you.</p>
            </div>
            <div className="theme-options">
              {(['light', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  className={`theme-option ${prefs.theme === t ? 'selected' : ''}`}
                  onClick={() => p('theme', t)}
                >
                  <div className={`theme-mini ${t}`}>
                    <div />
                    <div>
                      <i />
                      <i />
                      <i />
                    </div>
                  </div>
                  <span>
                    {t === 'light' ? <Sun size={16} /> : <Moon size={16} />}{' '}
                    {t === 'light' ? 'Light & clear' : 'Dark & focused'}
                    {prefs.theme === t && <Check size={16} />}
                  </span>
                </button>
              ))}
            </div>
            <div className="settings-heading">
              <h3>Your accent color</h3>
              <p>A little personality. Just the right amount.</p>
            </div>
            <div className="accent-options">
              {['#16836b', '#3c74d8', '#8264cb', '#d68b35', '#d56879'].map((c) => (
                <button
                  key={c}
                  className={prefs.accent === c ? 'selected' : ''}
                  style={{ background: c }}
                  aria-label={`Accent ${c}`}
                  onClick={() => p('accent', c)}
                >
                  {prefs.accent === c && <Check size={18} />}
                </button>
              ))}
              <label className="custom-color">
                Custom
                <input
                  aria-label="Custom accent color"
                  type="color"
                  value={prefs.accent}
                  onChange={(e) => p('accent', e.target.value)}
                />
              </label>
            </div>
            <div className="settings-info">
              <ShieldCheck size={19} />
              <div>
                <strong>Yours, and only yours.</strong>
                <p>Preferences are saved locally and restored every time you open FOCUS 365.</p>
              </div>
            </div>
          </>
        )}
        {tab === 'focus' && (
          <>
            <div className="settings-heading">
              <h3>Find your own rhythm.</h3>
              <p>Durations are in minutes. Changes apply to your next session.</p>
            </div>
            <div className="form-grid three">
              <Field label="Focus duration">
                <input
                  type="number"
                  min="1"
                  max="240"
                  value={prefs.focus}
                  onChange={(e) => p('focus', Number(e.target.value))}
                />
              </Field>
              <Field label="Short break">
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={prefs.short}
                  onChange={(e) => p('short', Number(e.target.value))}
                />
              </Field>
              <Field label="Long break">
                <input
                  type="number"
                  min="1"
                  max="120"
                  value={prefs.long}
                  onChange={(e) => p('long', Number(e.target.value))}
                />
              </Field>
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={prefs.notifications}
                onChange={(e) => p('notifications', e.target.checked)}
              />
              Notify me when a session is complete
            </label>
            <div className="settings-heading spaced">
              <h3>Define a successful day.</h3>
              <p>
                Set explicit daily targets, or leave both at zero to use scheduled task completion.
              </p>
            </div>
            <div className="form-grid">
              <Field label="Completed tasks per day">
                <input
                  type="number"
                  min="0"
                  max="1000"
                  value={prefs.taskTarget}
                  onChange={(e) => p('taskTarget', Number(e.target.value))}
                />
              </Field>
              <Field label="Focused minutes per day">
                <input
                  type="number"
                  min="0"
                  max="1440"
                  value={prefs.focusTarget}
                  onChange={(e) => p('focusTarget', Number(e.target.value))}
                />
              </Field>
            </div>
            <div className="settings-info">
              <CheckCircle2 size={20} />
              <div>
                <strong>Real progress. A transparent calculation.</strong>
                <p>
                  With explicit targets, completion is the average of each target’s capped progress.
                  Otherwise it’s completed tasks divided by total tasks. Empty days are 0%.
                  Historical days keep their saved targets.
                </p>
              </div>
            </div>
          </>
        )}
        {tab === 'wallpaper' && (
          <>
            <div className="wallpaper-preview">
              {svg ? (
                <img
                  alt="Live wallpaper preview with your real productivity data"
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                />
              ) : (
                <span>Rendering your wallpaper…</span>
              )}
              <span>
                <Monitor size={12} />
                {wall.width} × {wall.height}
              </span>
            </div>
            <div className="wallpaper-theme-row">
              {(['dark', 'blue', 'white', 'green', 'custom'] as const).map((t) => (
                <button
                  key={t}
                  className={`wallpaper-theme ${wall.theme === t ? 'selected' : ''}`}
                  onClick={() => chooseTheme(t)}
                >
                  <i
                    style={{
                      background: {
                        dark: '#111d28',
                        blue: '#102f54',
                        white: '#f4f1ea',
                        green: '#102f29',
                        custom: wall.background,
                      }[t],
                    }}
                  />
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
            <div className="form-grid three">
              <Field label="Background">
                <input
                  type="color"
                  value={wall.background}
                  onChange={(e) => {
                    w('background', e.target.value);
                    w('theme', 'custom');
                  }}
                />
              </Field>
              <Field label="Text color">
                <input type="color" value={wall.text} onChange={(e) => w('text', e.target.value)} />
              </Field>
              <Field label="Accent">
                <input
                  type="color"
                  value={wall.accent}
                  onChange={(e) => w('accent', e.target.value)}
                />
              </Field>
              <Field label="Font style">
                <select
                  value={wall.font}
                  onChange={(e) => w('font', e.target.value as WallpaperSettings['font'])}
                >
                  <option>Segoe UI</option>
                  <option>Georgia</option>
                  <option>Consolas</option>
                </select>
              </Field>
              <Field label="Font size">
                <input
                  type="number"
                  min="18"
                  max="48"
                  value={wall.fontSize}
                  onChange={(e) => w('fontSize', Number(e.target.value))}
                />
              </Field>
              <Field label="Layout">
                <select
                  value={wall.layout}
                  onChange={(e) => w('layout', e.target.value as WallpaperSettings['layout'])}
                >
                  <option value="left">Left aligned</option>
                  <option value="center">Centered</option>
                  <option value="right">Right aligned</option>
                </select>
              </Field>
              <Field label="Resolution">
                <select
                  value={`${wall.width}x${wall.height}`}
                  onChange={(e) => {
                    const [width, height] = e.target.value.split('x').map(Number);
                    setWall((f) => ({ ...f, width, height }));
                  }}
                >
                  <option value="1920x1080">1920 × 1080 · Full HD</option>
                  <option value="2560x1440">2560 × 1440 · QHD</option>
                  <option value="3840x2160">3840 × 2160 · 4K</option>
                  <option value="1366x768">1366 × 768 · Laptop</option>
                  <option value={`${wall.width}x${wall.height}`}>
                    Custom {wall.width} × {wall.height}
                  </option>
                </select>
              </Field>
              <Field label="Custom width">
                <input
                  type="number"
                  min="800"
                  max="7680"
                  value={wall.width}
                  onChange={(e) => w('width', Number(e.target.value))}
                />
              </Field>
              <Field label="Custom height">
                <input
                  type="number"
                  min="600"
                  max="4320"
                  value={wall.height}
                  onChange={(e) => w('height', Number(e.target.value))}
                />
              </Field>
            </div>
            <div className="wallpaper-checks">
              {(
                [
                  { key: 'showGoal', label: 'Main goal' },
                  { key: 'showTasks', label: 'Today’s tasks' },
                  { key: 'showQuote', label: 'Daily motivation' },
                ] as const
              ).map((item) => (
                <label className="checkbox-row" key={item.key}>
                  <input
                    type="checkbox"
                    checked={wall[item.key]}
                    onChange={(e) => w(item.key, e.target.checked)}
                  />
                  {item.label}
                </label>
              ))}
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={wall.consent}
                onChange={(e) =>
                  setWall((f) => ({
                    ...f,
                    consent: e.target.checked,
                    autoUpdate: e.target.checked ? f.autoUpdate : false,
                  }))
                }
              />
              I allow FOCUS 365 to change my desktop wallpaper
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                disabled={!wall.consent}
                checked={wall.autoUpdate}
                onChange={(e) => w('autoUpdate', e.target.checked)}
              />
              Automatically update when my tasks or progress change
            </label>
            <div className="wallpaper-actions">
              <button
                className="button"
                disabled={busy}
                onClick={async () => {
                  if (await save()) await run('wallpaper.generate');
                }}
              >
                <Download size={15} />
                Save PNG
              </button>
              <button
                className="button"
                disabled={busy}
                onClick={() => void run('wallpaper.restore')}
              >
                <RotateCcw size={15} />
                Restore previous
              </button>
              <button
                className="button primary"
                disabled={!wall.consent || busy}
                onClick={async () => {
                  if (await save()) await run('wallpaper.apply', { consent: true });
                }}
              >
                <Monitor size={15} />
                Apply wallpaper
              </button>
            </div>
            {data.platform !== 'win32' && (
              <div className="settings-info compact">
                <AlertCircle size={17} />
                <p>
                  Wallpaper preview works here. Applying the desktop background requires Windows;
                  PNG export uses the Electron desktop application.
                </p>
              </div>
            )}
          </>
        )}
        {tab === 'data' && (
          <>
            <div className="settings-heading">
              <h3>Your progress belongs to you.</h3>
              <p>Everything lives on this device. No account. No cloud. No tracking.</p>
            </div>
            <div className="data-actions">
              {[
                {
                  title: 'Back up database',
                  body: 'A complete SQLite copy of your tasks, goals, history, and preferences.',
                  command: 'data.backup',
                  icon: Database,
                },
                {
                  title: 'Restore database',
                  body: 'Restore a previous backup. Current data is saved to a recovery copy first.',
                  command: 'data.restore',
                  icon: RotateCcw,
                },
                {
                  title: 'Export to JSON',
                  body: 'A portable, readable export of all your productivity information.',
                  command: 'data.export',
                  icon: Download,
                },
                {
                  title: 'Import from JSON',
                  body: 'Validate and replace data from a FOCUS 365 export. Invalid imports change nothing.',
                  command: 'data.import',
                  icon: Upload,
                },
              ].map((a) => (
                <div className="data-action" key={a.command}>
                  <div className="stat-icon green">
                    <a.icon size={20} />
                  </div>
                  <div>
                    <h3>{a.title}</h3>
                    <p>{a.body}</p>
                  </div>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => void run(a.command as 'data.export')}
                  >
                    {a.title}
                    <ArrowIcon />
                  </button>
                </div>
              ))}
            </div>
            <div className="settings-info">
              <ShieldCheck size={20} />
              <div>
                <strong>Built to keep your progress safe.</strong>
                <p>
                  Changes are transactionally saved to SQLite using atomic file replacement. The
                  previous database image is retained. Native file dialogs and restore confirmations
                  are available in the installed desktop application.
                </p>
              </div>
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </div>
      <div className="modal-footer settings-footer">
        <span>
          <ShieldCheck size={14} />
          Saved on your device
        </span>
        <button className="button" onClick={onClose}>
          Close
        </button>
        {tab !== 'data' && (
          <button className="button primary" disabled={busy} onClick={() => void save()}>
            <Save size={15} />
            Save preferences
          </button>
        )}
      </div>
    </Modal>
  );
}
function ArrowIcon() {
  return <span aria-hidden="true">↗</span>;
}
