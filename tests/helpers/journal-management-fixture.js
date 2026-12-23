export function installFixture() {
  const original = fetch;
  const uuid = n => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
  const defaults = [
    { id: uuid(1), content: 'Quiet morning. I read a Vietnamese book.', journal_date: '2026-10-02', created_at: '2026-12-06T10:00:00Z', ai_summary: 'Saved reading note.' },
    { id: uuid(2), content: 'Cà phê với bạn. We talked about exams.', journal_date: '2026-12-01', created_at: '2026-10-01T10:00:00Z', ai_summary: 'A conversation with a friend.' },
    { id: uuid(3), content: 'Another December page. A quiet walk.', journal_date: '2026-12-01', created_at: '2026-12-03T10:00:00Z', ai_summary: null },
  ].map(entry => ({ ...entry, updated_at: entry.created_at, ai_summarized_at: entry.ai_summary ? entry.created_at : null }));
  const f = window.__manage = { identity: Math.random(), defaults, requests: [], patchMode: 'success', listFail: 0, readFail: 0, revision: 0, artworkRescheduled: 0, holdCategory: null };
  f.artwork = {}; f.createdImages = []; f.revokedImages = [];
  const createImageURL = URL.createObjectURL.bind(URL), revokeImageURL = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = blob => { const url = createImageURL(blob); f.createdImages.push(url); return url; };
  URL.revokeObjectURL = url => { f.revokedImages.push(url); revokeImageURL(url); };
  f.rows = () => JSON.parse(localStorage.getItem('manage-test-rows') || JSON.stringify(defaults));
  f.write = rows => localStorage.setItem('manage-test-rows', JSON.stringify(rows));
  f.externalEdit = (id, changes) => f.write(f.rows().map(entry => entry.id === id ? { ...entry, ...changes, updated_at: `2026-12-07T12:00:${String(++f.revision).padStart(2,'0')}Z` } : entry));
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (url, options = {}) => {
    const parsed = new URL(url, location.origin), path = parsed.pathname, method = options.method || 'GET';
    if (!path.startsWith('/api/')) return original(url, options);
    const row = { path, query: parsed.search, method, body: typeof options.body === 'string' ? JSON.parse(options.body) : null, aborted: false };
    f.requests.push(row); options.signal?.addEventListener('abort', () => { row.aborted = true; });
    const user = localStorage.getItem('manage-test-user') || 'a';
    if (path === '/api/auth/me') return localStorage.getItem('manage-test-out') ? json({},401) : json({ id: user, email: `${user}@example.test` });
    if (path === '/api/auth/login') { localStorage.removeItem('manage-test-out'); return json({ id: user, email: `${user}@example.test` }); }
    if (path === '/api/auth/logout') { localStorage.setItem('manage-test-out','1'); return json({}); }
    f.chats ||= {};
    if (path === '/api/reflection-chats' && method === 'GET') {
      const context = parsed.searchParams.get('context');
      return json({ chats: Object.values(f.chats).filter(chat => !context || chat.context === context), next_cursor: null });
    }
    if(path === '/api/reflection-chats' && method === 'POST') {
      const body=JSON.parse(options.body), key=body.context || 'all';
      f.chats[key] ||= {id:uuid(200+Object.keys(f.chats).length),context:body.context,title:'Discussion',use_journals:true,revision:0,turns:[]};
      return json(f.chats[key],201);
    }
    const chatMatch=/^\/api\/reflection-chats\/([^/]+)(\/turns)?$/.exec(path);
    if(chatMatch) {
      const chat=Object.values(f.chats).find(c=>c.id===chatMatch[1]);if(!chat)return json({},404);
      if(chatMatch[2]) {const body=JSON.parse(options.body);const turn={turn_id:body.turn_id,revision:++chat.revision,message:body.message,reply:'A reply grounded in this day.',sources:[],outcome:'reflection',created_at:'2026-12-21T10:00:00Z'};chat.turns.push(turn);return json(turn);}
      return json({chat,turns:chat.turns,next_before_revision:null});
    }
    const rows = user === 'a' ? f.rows() : [];
    const artwork = /^\/api\/entries\/([^/]+)\/pixel-art\/(status|content)$/.exec(path);
    if (artwork) {
      const entry = rows.find(item => item.id === artwork[1]);
      if (!entry) return json({}, 404);
      const mode = f.artwork[entry.id];
      if (mode === 'error') return json({}, 503);
      if (artwork[2] === 'status') return json({ entry_id: entry.id,
        generation: { status: mode === 'ready' ? 'ready' : 'not_requested' }, image: mode === 'ready'
        ? { id: uuid(100), width: 128, height: 128, file_format: 'png', created_at: '2026-12-19T10:00:00Z',
          content_url: `/api/entries/${entry.id}/pixel-art/content` } : null });
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
      canvas.getContext('2d').fillRect(0, 0, 128, 128);
      return new Response(Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), char => char.charCodeAt(0)),
        { headers: { 'Content-Type': 'image/png' } });
    }
    if (path === '/api/entries/category-counts') {
      const counts = { personal: 0, study: 0, work: 0, habits: 0, other: 0, uncategorized: 0 };
      const p = parsed.searchParams;
      rows.filter(entry => (!p.get('q') || entry.content.toLowerCase().includes(p.get('q').toLowerCase())) &&
        (!p.get('start') || entry.journal_date >= p.get('start')) && (!p.get('end') || entry.journal_date <= p.get('end')))
        .forEach(entry => counts[entry.category || 'uncategorized']++);
      return json(counts);
    }
    if (path === '/api/entries' && method === 'GET') {
      if (f.listFail) return json({}, f.listFail);
      const { searchParams: params } = parsed;
      let result = rows.filter(entry => (!params.get('q') || entry.content.toLowerCase().includes(params.get('q').toLowerCase())) &&
        (!params.get('category') || (params.get('category') === 'uncategorized' ? !entry.category : entry.category === params.get('category'))) &&
        (!params.get('start') || entry.journal_date >= params.get('start')) && (!params.get('end') || entry.journal_date <= params.get('end')));
      const direction = params.get('sort') === 'oldest' ? 1 : -1;
      result.sort((a,b) => direction * ((params.has('sort') ? a.journal_date.localeCompare(b.journal_date) : 0) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)));
      const response = json(result);
      if ((f.holdList && params.get('q') === f.holdList) || (f.holdCategory && params.get('category') === f.holdCategory)) {
        await new Promise(resolve => { f.releaseList = resolve; });
      }
      return response;
    }
    const match = /^\/api\/entries\/([^/]+)(\/summary)?$/.exec(path);
    if (match) {
      const entry = rows.find(item => item.id === match[1]);
      if (!entry) return json({},404);
      if (match[2]) {
        if (f.holdSummary) await new Promise(resolve => { f.releaseSummary = resolve; });
        if (!options.signal?.aborted) f.externalEdit(entry.id, { ai_summary: 'An explicit new reflection.' });
        return json({ summary: 'An explicit new reflection.', summarized_at: '2026-12-07T12:00:01Z' });
      }
      if (method === 'GET') {
        if (f.readFail) return json({},f.readFail);
        const response = json(entry);
        if (f.holdReadId === entry.id) await new Promise(resolve => { f.releaseRead = resolve; });
        return response;
      }
      if (method === 'PATCH') {
        if (f.patchMode === 'hold') await new Promise(resolve => { f.releasePatch = resolve; });
        if (f.patchMode === '422') return json({ detail: 'Review the journal.' },422);
        if (f.patchMode === '401') return json({},401);
        if (f.patchMode === 'lost-before') throw new TypeError('Request lost');
        const body = JSON.parse(options.body), textChanged = 'content' in body && body.content.trim() !== entry.content;
        const updated = { ...entry, ...body, ...('content' in body ? { content: body.content.trim() } : {}), updated_at: `2026-12-07T12:00:${String(++f.revision).padStart(2,'0')}Z`,
          ...(textChanged ? { ai_summary: null, ai_summarized_at: null } : {}) };
        if (textChanged) f.artworkRescheduled++;
        f.write(f.rows().map(item => item.id === entry.id ? updated : item));
        if (f.patchMode === 'lost-after') throw new TypeError('Response lost after commit');
        if (f.patchMode === 'lost-check-fail') { f.readFail = 503; throw new TypeError('Response and reconciliation lost'); }
        return json(updated);
      }
      if (method === 'DELETE') { f.write(f.rows().filter(item => item.id !== entry.id)); return new Response(null,{status:204}); }
    }
    return json({},404);
  };
}
