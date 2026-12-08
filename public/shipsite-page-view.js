(() => {
  const script = document.currentScript;
  const projectId = script?.dataset.projectId;
  const environment = script?.dataset.environment;
  if (!projectId || !['preview', 'production'].includes(environment)) return;

  const events = (window.__shipsiteEvents ??= []);
  if (events.some(event => event.name === 'page_view')) return;

  const name = 'page_view';
  const path = script.dataset.path;
  const navigation = performance.getEntriesByType('navigation')[0];
  const entrance = navigation?.type !== 'reload'
    && (!document.referrer || new URL(document.referrer).hostname !== location.hostname);
  const body = new Blob([JSON.stringify({ name, path, props: entrance ? { entrance: true } : {}, projectId, environment })], { type: 'application/json' });

  events.push({ name, path, at: new Date().toISOString() });
  if (!navigator.sendBeacon?.('/api/_site/events', body)) {
    fetch('/api/_site/events', { method: 'POST', body, keepalive: true })
      .then(response => response.body?.cancel()).catch(() => {});
  }
})();
