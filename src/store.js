export function createStore() {
  const sessions = [];

  function deriveTitle(markdown, pageCount) {
    const m = markdown.match(/^#\s+(.+)$/m);
    return m ? m[1].trim() : `Page ${pageCount + 1}`;
  }

  function publish({ sessionId, cwd, pid, markdown, html, title, key }) {
    let session = sessions.find((s) => s.id === sessionId);
    let sessionCreated = false;
    if (!session) {
      const name = (cwd || 'session').replace(/\/+$/, '').split('/').pop();
      const time = new Date().toTimeString().slice(0, 5);
      session = {
        id: sessionId,
        label: `${name} - ${time}`,
        cwd,
        pid,
        createdAt: Date.now(),
        pages: [],
      };
      sessions.push(session);
      sessionCreated = true;
    }

    const now = Date.now();
    let page = key != null ? session.pages.find((p) => p.key === key) : undefined;
    let updated = false;
    if (page) {
      page.markdown = markdown;
      page.html = html;
      if (title) {
        page.title = title;
        page.titleExplicit = true;
      } else if (!page.titleExplicit) {
        const derived = markdown.match(/^#\s+(.+)$/m);
        if (derived) page.title = derived[1].trim();
      }
      page.updatedAt = now;
      updated = true;
    } else {
      page = {
        key: key ?? null,
        title: title || deriveTitle(markdown, session.pages.length),
        titleExplicit: !!title,
        markdown,
        html,
        createdAt: now,
        updatedAt: now,
      };
      session.pages.push(page);
    }

    return { session, page, pageIndex: session.pages.indexOf(page), updated, sessionCreated };
  }

  function getState() {
    return { sessions };
  }

  return { publish, getState };
}
