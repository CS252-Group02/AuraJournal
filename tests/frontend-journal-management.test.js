import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { journalPresentation } from '../src/frontend/src/features/journal/entryText.js';
import { journalDateKey, journalDateLabel, groupJournalMonths } from '../src/frontend/src/features/journal/formatEntryDate.js';
import { entrySearchPath, journalSearchError, readSearchParams } from '../src/frontend/src/features/journal/journalSearch.js';
import { createJournalDraft, hasJournalChanges } from '../src/frontend/src/features/journal/journalValidation.js';
import { createJournalDraftStore } from '../src/frontend/src/features/journal/journalDraftStorage.js';

const base = { id: '11111111-1111-4111-8111-111111111111', content: 'Original journal.', journal_date: '2026-10-02',
  created_at: '2026-12-06T10:00:00Z', updated_at: '2026-12-06T10:00:00Z', ai_summary: 'Original note.' };
const draft = changes => createJournalDraft({ ...base, ...changes });

test('shared journal presentation prefers the saved title and derives a fallback for legacy entries', () => {
  assert.equal(journalPresentation({ ...base, title: 'Morning notes' }).title, 'Morning notes');
  assert.equal(journalPresentation({ ...base, title: 'Morning notes' }).preview, base.content);
  assert.equal(journalPresentation({ ...base, title: null }).title, 'Original journal');
  const long = journalPresentation({ ...base, content: '🌿'.repeat(5000) });
  assert.ok([...long.title].length <= 61); assert.ok([...long.preview].length <= 181);
  assert.ok(!long.title.includes('\uFFFD')); assert.equal(journalPresentation(base).hasReflection, true);
  assert.equal(journalPresentation({ content: 'Một ngày bình yên. A quiet walk.' }).preview, 'A quiet walk.');
});

test('journal dates remain calendar dates across timezones, leap dates and early years', () => {
  const path = new URL('../src/frontend/src/features/journal/formatEntryDate.js', import.meta.url).href;
  for (const timezone of ['America/Los_Angeles', 'Pacific/Kiritimati', 'Asia/Ho_Chi_Minh']) {
    const result = execFileSync(process.execPath, ['--input-type=module', '-e', `import {journalDateKey,journalDateLabel} from ${JSON.stringify(path)};process.stdout.write(JSON.stringify([journalDateKey(${JSON.stringify(base)}),journalDateLabel(${JSON.stringify(base)},{day:'numeric',month:'long',year:'numeric'})]));`], { env: { ...process.env, TZ: timezone }, encoding: 'utf8' });
    assert.equal(JSON.parse(result)[0], '2026-10-02'); assert.match(JSON.parse(result)[1], /October 2|2 October/);
  }
  assert.equal(journalDateKey({ ...base, journal_date: '2026-02-29' }), '');
  assert.match(journalDateLabel({ ...base, journal_date: '0001-01-01' }), /1/);
  const groups = groupJournalMonths([base, { ...base, id: 'b', journal_date: '2026-12-01' }, { ...base, id: 'c' }]);
  assert.equal(groups.length, 2); assert.equal(groups[0].entries.length, 2);
});

test('History always requests explicit journal-date sorting and validates search/date filters', () => {
  const read = input => readSearchParams(new URLSearchParams(input));
  assert.equal(entrySearchPath(read('')), '/api/entries?sort=newest');
  assert.equal(entrySearchPath(read('filter=ai&sort=oldest&q=book')), '/api/entries?q=book&sort=oldest');
  assert.equal(entrySearchPath(read('start=2024-02-29&end=2024-02-29')), '/api/entries?start=2024-02-29&end=2024-02-29&sort=newest');
  for (const input of ['start=2026-02-29', 'start=2026-12-02&end=2026-12-01', 'q=%00', 'q='+'x'.repeat(5001)]) {
    assert.ok(journalSearchError(read(input))); assert.equal(entrySearchPath(read(input)), null);
  }
});

async function loadServices() {
  const result = await build({ entryPoints: [fileURLToPath(new URL('../src/frontend/src/features/journal/journalServices.js', import.meta.url))],
    bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', plugins: [{ name: 'fake-api', setup(builder) {
      builder.onLoad({ filter: /[\\/]lib[\\/]api\.js$/ }, () => ({ contents: 'export const api=(...args)=>globalThis.__managementApi(...args);', loader: 'js' }));
    } }], });
  const module = { exports: {} };
  new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
  return module.exports;
}
const services = loadServices();

test('PATCH fields are partial and meaningful; content, date, combined and no-op edits preserve omission', async () => {
  const { journalChanges } = await services;
  assert.deepEqual(journalChanges(draft({ content: 'New text.' }), base), { content: 'New text.' });
  assert.deepEqual(journalChanges(draft({ journal_date: '2026-11-01' }), base), { journal_date: '2026-11-01' });
  assert.deepEqual(journalChanges(draft({ content: 'New.', journal_date: '2026-11-01' }), base), { content: 'New.', journal_date: '2026-11-01' });
  assert.deepEqual(journalChanges(draft({ content: ' Original journal. ' }), base), {});
  assert.equal(hasJournalChanges(draft(), base), false); assert.equal(hasJournalChanges(draft({ title: 'Recovered metadata' }), base), true);
  assert.deepEqual(journalChanges(draft({ title: ' New title ', category: 'work' }), base), { title: 'New title', category: 'work' });
  const titled = { ...base, title: 'A title', category: 'personal' };
  assert.equal(hasJournalChanges(createJournalDraft({ ...titled, title: ' A title ' }), titled), false);
  assert.deepEqual(journalChanges(draft(), titled), { title: null, category: null });
  assert.throws(() => journalChanges(draft({ category: 'unsupported' }), base), /Review/);
});

test('detail and update services use owner-scoped URLs and authoritative PATCH responses, never POST', async context => {
  const { readJournal, updateJournal } = await services;
  const calls = []; context.after(() => delete globalThis.__managementApi);
  globalThis.__managementApi = async (path, options) => {
    calls.push({ path, options });
    return options.method === 'PATCH' ? { ...base, ...options.body, ai_summary: null, updated_at: '2026-12-07T10:00:00Z' } : base;
  };
  assert.deepEqual(await readJournal(base.id), base);
  assert.equal(calls[0].path, '/api/entries/'+base.id); assert.equal(calls[0].options.cache, 'no-store');
  assert.equal((await updateJournal(base, { content: 'Updated.' })).ai_summary, null);
  assert.deepEqual(calls[1].options.body, { content: 'Updated.' }); assert.equal(calls[1].options.method, 'PATCH');
  globalThis.__managementApi = async () => ({ ...base, id: 'changed-id' });
  await assert.rejects(updateJournal(base, { content: 'Updated.' }), /could not be confirmed/);
  globalThis.__managementApi = async () => ({ ...base, created_at: 'changed-created-at' });
  await assert.rejects(updateJournal(base, { journal_date: '2026-11-01' }), /could not be confirmed/);
  globalThis.__managementApi = async () => base;
  await assert.rejects(updateJournal(base, { title: 'Missing title' }), /could not be confirmed/);
  await assert.rejects(updateJournal({ ...base, category: 'study' }, { category: null }), /could not be confirmed/);
});

test('saved edit recovery stores a whitelisted original snapshot and remains isolated from new/recorded/other edits', () => {
  const data = new Map(), storage = () => ({ getItem: key => data.get(key) ?? null, setItem: (key,value) => data.set(key,value), removeItem: key => data.delete(key) });
  const make = (userId, draftId) => createJournalDraftStore({ userId, draftId, storage });
  const edit = make('a','edit:'+base.id);
  edit.write(draft({ content: 'Recovered edit', title: 'Keep metadata' }), 'uncertain', { ...base, token: 'exclude', audio: 'exclude', ai_summary: 'exclude' });
  const recovered = edit.read();
  assert.equal(recovered.draft.content, 'Recovered edit'); assert.equal(recovered.draft.title, 'Keep metadata'); assert.equal(recovered.base.updated_at, base.updated_at);
  assert.deepEqual(Object.keys(recovered.base).sort(), ['category','content','created_at','id','journal_date','title','updated_at']);
  assert.equal(recovered.base.title, null); assert.equal(recovered.base.category, null);
  for (const [user, id] of [['a','new'],['a','record:take'],['a','edit:another'],['b','edit:'+base.id]]) assert.equal(make(user,id).read().status,'empty');
});

async function editFixture({ patch, profile, read, storage: suppliedStorage } = {}) {
  const slots = [], effects = [], cleanups = []; let cursor = 0, entry = { ...base }, server = { ...base }, epoch = 0, saved = null;
  const subscriptions = new Set(), calls = [], data = new Map();
  const storage = suppliedStorage || { getItem:key=>data.get(key)??null, setItem:(key,value)=>data.set(key,value), removeItem:key=>data.delete(key) };
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage'), previousWindow = globalThis.window;
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:storage});
  globalThis.window = { confirm:()=>true, dispatchEvent() { epoch++; subscriptions.forEach(fn=>fn()); } };
  const react = {
    useState(initial) { const index=cursor++; if(!(index in slots)) slots[index]=typeof initial==='function'?initial():initial;
      return [slots[index],value=>{slots[index]=typeof value==='function'?value(slots[index]):value;}]; },
    useRef(initial) { const index=cursor++; return slots[index] ||= {current:initial}; },
    useEffect(effect,deps) { const index=cursor++; if(!(index in slots)||deps?.some((value,i)=>!Object.is(value,slots[index]?.[i]))) { slots[index]=deps;effects.push(effect); } },
  };
  const adapters = { epoch:()=>epoch, subscribe:fn=>{subscriptions.add(fn);return()=>subscriptions.delete(fn);},
    async api(path,options={}) {
      calls.push({path,...options});
      if(path==='/api/auth/me') return profile?profile():{id:'a'};
      if(options.method==='PATCH') {
        if(patch) return patch(options, value=>{server=value;});
        server={...server,...options.body,updated_at:'2026-12-07T12:00:00Z'};return server;
      }
      return read?read(options,server):{...server};
    } };
  globalThis.__managementHooks=adapters;
  const output=await build({entryPoints:[fileURLToPath(new URL('../src/frontend/src/features/journal/useJournalEdit.js',import.meta.url))],
    bundle:true,write:false,platform:'node',format:'cjs',packages:'external',plugins:[{name:'edit-boundaries',setup(builder){
      builder.onLoad({filter:/[\\/]lib[\\/]api\.js$/},()=>({contents:'export const api=(...args)=>globalThis.__managementHooks.api(...args);export const getAuthEpoch=()=>globalThis.__managementHooks.epoch();export const subscribeAuthChanges=fn=>globalThis.__managementHooks.subscribe(fn);',loader:'js'}));
      builder.onLoad({filter:/useJournalNavigationGuard\.js$/},()=>({contents:'export const useJournalNavigationGuard=()=>{};',loader:'js'}));
    }}]});
  const module={exports:{}},require=createRequire(import.meta.url);
  new Function('require','module','exports',output.outputFiles[0].text)(name=>name==='react'?react:require(name),module,module.exports);
  function render() {
    cursor=0;
    const result=module.exports.useJournalEdit({userId:'a',entry,onSaved:value=>{saved=value;entry=value;},onCancel(){},onServerChanged:value=>{entry=value;}});
    while(effects.length) cleanups.push(effects.shift()());
    return result;
  }
  render();
  return {get view(){return render();},calls,get saved(){return saved;},get server(){return server;},
    changeServer(value){server=value;},expire(){epoch++;subscriptions.forEach(fn=>fn());},
    cleanup(){cleanups.forEach(fn=>fn?.());delete globalThis.__managementHooks;globalThis.window=previousWindow;
      if(previousStorage)Object.defineProperty(globalThis,'sessionStorage',previousStorage);else delete globalThis.sessionStorage;},
    get stored(){return [...data.values()].map(raw=>JSON.parse(raw));}};
}
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};

test('edit timeout reconciles before retry, preserves its draft and never creates a journal',async context=>{
  const fixture=await editFixture({patch:({signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))});
  context.after(fixture.cleanup);context.mock.timers.enable({apis:['setTimeout']});
  fixture.view.change('content','Timed-out update.');const pending=fixture.view.save();await flush();context.mock.timers.tick(30000);await pending;
  assert.equal(fixture.view.status,'uncertain');assert.equal(fixture.saved,null);assert.equal(fixture.stored[0].attempt,'uncertain');
  assert.ok(fixture.calls.filter(call=>call.path.endsWith(base.id)&&!call.method).length>=2);
  await fixture.view.save();assert.equal(fixture.calls.filter(call=>call.method==='PATCH').length,1);assert.equal(fixture.calls.some(call=>call.method==='POST'),false);
});

test('edit preflight detects newer content and requires an explicit baseline decision',async context=>{
  const fixture=await editFixture();context.after(fixture.cleanup);
  fixture.view.change('content','Local draft.');fixture.changeServer({...base,content:'Newer server content.',updated_at:'2026-12-07T11:00:00Z'});
  await fixture.view.save();assert.equal(fixture.view.conflict,true);assert.equal(fixture.calls.some(call=>call.method==='PATCH'),false);
  assert.equal(fixture.view.draft.draft.content,'Local draft.');fixture.view.keepAgainstLatest();await fixture.view.save();
  assert.equal(fixture.saved.content,'Local draft.');assert.equal(fixture.calls.filter(call=>call.method==='PATCH').length,1);
});

test('unmount/session changes abort edits and reject late mutation results',async context=>{
  let release;
  const fixture=await editFixture({patch:options=>new Promise(resolve=>{release=()=>resolve({...base,...options.body});})});
  context.after(fixture.cleanup);fixture.view.change('content','Account-private edit.');const pending=fixture.view.save();await flush();fixture.expire();
  const request=fixture.calls.find(call=>call.method==='PATCH');assert.equal(request.signal.aborted,true);release();await pending;
  assert.equal(fixture.saved,null);assert.equal(fixture.stored[0].attempt,'uncertain');
});
