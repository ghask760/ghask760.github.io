(() => {
  const panel = document.getElementById('incident-controls');
  const search = document.getElementById('incident-search');
  const archive = document.getElementById('incident-archive');
  const status = document.getElementById('incident-status');
  const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  const triageCategories = new Set(['tprm', 'data breach', 'software supply chain']);
  const publicSource = href => {
    try {
      const url = new URL(href);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
      // Do not carry tracking, session or signed parameters into the triage link.
      url.search = '';
      return url.href;
    } catch { return null; }
  };
  const corrections = new Map([
    ['https://msrc.microsoft.com/update-guide/vulnerability/ADV260002', '15 Dec 2026: clarified that the reported volume was measured in Guardio’s own telemetry.'],
    ['https://www.mass.gov/doc/2026-2229-deloitte-llp/download#page=1', '15 Dec 2026: linked the original filing and clarified that it does not establish client impact.']
  ]);
  const normalize = value => value.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[‐‑–—−]/g, '-').toLowerCase();
  const day = value => {
    const m = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/.exec(value.trim());
    if (!m || !months.includes(m[2])) return NaN;
    return Date.UTC(Number(m[3]), months.indexOf(m[2]), Number(m[1]));
  };
  if (!panel || !search || !archive || !status) return;
  const blocks = [...document.querySelectorAll('.daily-feed .daily-block')].map(section => ({
    section,
    date: day(section.querySelector('.day-heading span')?.textContent ?? ''),
    headingCount: section.querySelector('.day-heading span:nth-child(2)'),
    entries: [...section.querySelectorAll('.incident-card')].map(article => {
      const match = [...article.querySelectorAll('.incident-sources a')].find(a => corrections.has(a.getAttribute('href')));
      if (match) {
        const note = document.createElement('p');
        note.className = 'incident-correction';
        note.textContent = 'Editorial update: ' + corrections.get(match.getAttribute('href'));
        article.append(note);
      }
      const evidence = article.querySelector('.incident-meta span:nth-child(3)');
      if (evidence) {
        evidence.setAttribute('aria-label', 'Evidence: ' + evidence.textContent);
        evidence.title = 'Evidence: ' + evidence.textContent;
      }
      const haystack = normalize(article.textContent);
      const category = article.querySelector('.incident-meta span:nth-child(2)')?.textContent.trim().toLowerCase();
      const title = article.querySelector('h3')?.textContent.trim();
      const source = [...article.querySelectorAll('.incident-sources a')]
        .map(a => publicSource(a.getAttribute('href'))).find(Boolean);
      if (title && title.length <= 240 && source && source.length <= 300 && triageCategories.has(category) &&
          (article.classList.contains('severity-high') || article.classList.contains('severity-medium'))) {
        const cta = document.createElement('a');
        cta.className = 'incident-triage';
        cta.href = 'supplier-incident-triage-kit.html?' + new URLSearchParams({title, source});
        cta.textContent = 'Check our exposure';
        cta.setAttribute('aria-label', 'Check our exposure: ' + title);
        article.append(cta);
      }
      const cves = [...new Set((title?.match(/\bCVE-\d{4}-\d{4,}\b/gi) || []).map(x => x.toLowerCase()))];
      return {article, haystack, key: cves.length === 1 ? cves[0] : null, empty: article.classList.contains('empty-day')};
    })
  }));
  // Group only separately dated entries with an unambiguous vulnerability identifier.
  // Leave notices with multiple identifiers or no identifier distinct.
  const groups = new Map();
  for (const block of blocks) {
    for (const entry of block.entries) {
      if (!entry.key) continue;
      const previous = groups.get(entry.key);
      if (!previous) {
        entry.article.id = entry.key;
        groups.set(entry.key, {entry, block, updates: []});
      } else if (previous.block.date !== block.date) {
        entry.grouped = true;
        previous.updates.push({entry, block});
      }
    }
  }
  for (const [key, {entry, updates}] of groups) {
    if (!updates.length) continue;
    const permalink = document.createElement('a');
    permalink.href = '#' + key;
    permalink.textContent = 'Link to this issue';
    entry.article.append(permalink);
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = updates.length + (updates.length === 1 ? ' earlier update' : ' earlier updates');
    details.append(summary);
    for (const {entry: previous, block} of updates) {
      const date = document.createElement('p');
      date.textContent = block.section.querySelector('.day-heading span')?.textContent;
      details.append(date, previous.article);
    }
    entry.article.append(details);
    entry.haystack += ' ' + updates.map(({entry: u}) => u.haystack).join(' ');
    entry.details = details;
  }
  const dates = blocks.map(block => block.date).filter(Number.isFinite);
  const latest = dates.length ? Math.max(...dates) : NaN;
  if (!Number.isFinite(latest)) return; // A format change should never hide the feed.
  const cutoff = latest - 6 * 86400000;
  const format = new Intl.DateTimeFormat('en-GB', {dateStyle:'medium',timeZone:'UTC'});
  const render = () => {
    const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const block of blocks) {
      const inRange = archive.checked || !Number.isFinite(block.date) || block.date >= cutoff;
      let count = 0;
      let emptyVisible = false;
      for (const {article, haystack, grouped, empty, details} of block.entries) {
        if (grouped) continue;
        const linked = '#' + article.id === location.hash;
        const visible = linked || (inRange && terms.every(term => haystack.includes(term)));
        article.hidden = !visible;
        if (visible && empty) emptyVisible = true;
        if (visible && !empty) count++;
        if (details && (linked || terms.length)) details.open = true;
      }
      block.section.hidden = count === 0 && !emptyVisible;
      if (block.headingCount) block.headingCount.textContent = count + (count === 1 ? ' item' : ' items');
      shown += count;
    }
    const scope = archive.checked ? 'full archive' : format.format(cutoff) + ' to ' + format.format(latest);
    status.textContent = shown ? shown + (shown === 1 ? ' item · ' : ' items · ') + scope :
      'No matching items · ' + scope + (archive.checked ? '. Try a different search.' : '. Try the full archive.');
  };
  search.addEventListener('input', render);
  archive.addEventListener('change', render);
  const revealLinkedIssue = () => {
    render();
    if (/^#cve-\d{4}-\d{4,}$/.test(location.hash)) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
  };
  window.addEventListener('hashchange', revealLinkedIssue);
  panel.hidden = false;
  revealLinkedIssue();
})();