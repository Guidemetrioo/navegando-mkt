export const WORKSPACE_VIEWS = ['home','dashboard','mes','semana','escala','minha-agenda','ponto','banco-horas','relatorios','arquivos','clientes','briefing','controle-edicao','reembolsos','feedback','metricas-reels','mural-ugc','backups','financeiro','whatsapp'] as const;
export type WorkspaceView = typeof WORKSPACE_VIEWS[number];
const KEY = 'navegandoNavigation';
type Entry = { owner: string; views: WorkspaceView[] };
type BrowserPort = Pick<Window, 'history' | 'location' | 'addEventListener' | 'removeEventListener'>;

// UI navigation only: no records, credentials or form contents enter browser history.
export function connectViewHistory(browser: BrowserPort, owner: string, allowed: (view: WorkspaceView) => boolean, onChange: (views: WorkspaceView[]) => void) {
  const valid = (view: unknown): view is WorkspaceView => typeof view === 'string' && WORKSPACE_VIEWS.includes(view as WorkspaceView) && allowed(view as WorkspaceView);
  function read(): Entry | null {
    const entry = browser.history.state?.[KEY];
    if (!entry || entry.owner !== owner || !Array.isArray(entry.views) || !entry.views.length || !entry.views.every(valid)) return null;
    return entry;
  }
  function write(views: WorkspaceView[], replace = false) {
    const url = new URL(browser.location.href);
    url.searchParams.set('tela', views[views.length - 1]);
    const state = { ...browser.history.state, [KEY]: { owner, views } };
    if (replace) browser.history.replaceState(state, '', url);
    else browser.history.pushState(state, '', url);
  }
  const requested = new URL(browser.location.href).searchParams.get('tela');
  const initial = read()?.views ?? (valid(requested) ? [requested] : ['home'] as WorkspaceView[]);
  write(initial, true);
  onChange(initial);
  const pop = () => {
    const views = read()?.views ?? ['home'];
    if (!read()) write(views, true);
    onChange(views);
  };
  browser.addEventListener('popstate', pop);
  return {
    sync(views: WorkspaceView[]) {
      const safe = views.filter(valid);
      const next = safe.length ? safe : ['home'] as WorkspaceView[];
      if (JSON.stringify(read()?.views) !== JSON.stringify(next)) write(next);
    },
    back() { if ((read()?.views.length ?? 0) > 1) browser.history.back(); },
    dispose() { browser.removeEventListener('popstate', pop); },
  };
}
