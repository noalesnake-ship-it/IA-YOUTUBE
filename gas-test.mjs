// Exécute le VRAI Code.gs dans un bac à sable Node avec des simulations des services Google/Blotato/Claude.
// Vérifie aussi les limites de PropertiesService (9 Ko / valeur, 500 Ko au total).
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const code = fs.readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');

// ---------- Simulations ----------
const store = new Map();
const bytes = (s) => Buffer.byteLength(s, 'utf8');
const checkLimits = () => {
  let total = 0;
  for (const [k, v] of store) {
    assert.ok(bytes(v) <= 9 * 1024, `valeur ${k} > 9 Ko (${bytes(v)})`);
    total += bytes(k) + bytes(v);
  }
  assert.ok(total <= 500 * 1024, `propriétés > 500 Ko (${total})`);
};
const PropertiesService = {
  getScriptProperties: () => ({
    getProperties: () => Object.fromEntries(store),
    getProperty: (k) => store.get(k) ?? null,
    setProperty: (k, v) => { store.set(k, String(v)); checkLimits(); },
    setProperties: (o) => { for (const [k, v] of Object.entries(o)) store.set(k, String(v)); checkLimits(); },
    deleteProperty: (k) => store.delete(k),
  }),
};
const tzFmt = (date, tz, fmt) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(date).map((x) => [x.type, x.value]));
  if (p.hour === '24') p.hour = '00';
  if (fmt === 'yyyy-MM-dd') return `${p.year}-${p.month}-${p.day}`;
  if (fmt === 'HH:mm') return `${p.hour}:${p.minute}`;
  if (fmt === 'Z') {
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    const off = Math.round((asUtc - Math.floor(date.getTime() / 60000) * 60000) / 60000);
    const a = Math.abs(off);
    return (off < 0 ? '-' : '+') + String(Math.floor(a / 60)).padStart(2, '0') + String(a % 60).padStart(2, '0');
  }
  throw new Error('format non géré ' + fmt);
};
const sleeps = [];
const Utilities = {
  sleep: (ms) => sleeps.push(ms),
  getUuid: () => crypto.randomUUID(),
  formatDate: tzFmt,
};
let owner = 'moi@gmail.com', visitor = 'moi@gmail.com';
const Session = { getEffectiveUser: () => ({ getEmail: () => owner }), getActiveUser: () => ({ getEmail: () => visitor }) };
const LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) };
const triggers = [];
const ScriptApp = {
  getProjectTriggers: () => triggers.slice(),
  deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
  newTrigger: (fn) => ({ timeBased: () => ({ everyMinutes: (n) => ({ create: () => { const t = { getHandlerFunction: () => fn, n }; triggers.push(t); return t; } }) }) }),
};
const HtmlService = {
  createHtmlOutputFromFile: (f) => { const o = { f, setTitle() { return o; }, addMetaTag() { return o; } }; return o; },
  createHtmlOutput: (t) => ({ text: t }),
};

// ---- faux Blotato / Anthropic via UrlFetchApp
const calls = [];
const postBodies = [];
let videoPolls = 0;
let blotatoDown = 0;
const resp = (code, obj) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(obj) });
const UrlFetchApp = {
  fetch(url, opt) {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    calls.push(`${opt.method} ${path}`);
    const body = opt.payload ? JSON.parse(opt.payload) : {};
    if (path === '/v1/messages') {
      assert.equal(opt.headers['x-api-key'], 'sk-ant');
      const user = body.messages[0].content;
      if (user.startsWith('Niche')) return resp(200, { content: [{ type: 'text', text: JSON.stringify({ topic: 'Les poulpes', title: 'Pourquoi les poulpes ont 3 cœurs', scenes: [1, 2, 3, 4, 5].map((i) => ({ narration: `Narration ${i} é`, visual: `visual ${i}` })), description: 'Desc ?', hashtags: ['#science', 'poulpe', 'x y'] }) }] });
      const spam = user.includes('spam.example');
      return resp(200, { content: [{ type: 'text', text: JSON.stringify(spam ? { reply: null, reason: 'spam' } : { reply: 'Merci beaucoup pour ton message !', reason: 'ok' }) }] });
    }
    assert.equal(opt.headers['blotato-api-key'], 'bl-key');
    if (path === '/v2/users/me/accounts') return resp(200, { items: [{ id: '11', platform: 'youtube', fullname: 'Ma chaîne' }, { id: '22', platform: 'tiktok', username: 'moi' }] });
    if (path === '/v2/videos/from-templates') return resp(201, { item: { id: 'VID1', status: 'queueing' } });
    if (path === '/v2/videos/creations/VID1') {
      if (blotatoDown > 0) { blotatoDown--; return resp(503, { error: 'down' }); }
      videoPolls++;
      return resp(200, { item: videoPolls < 2 ? { id: 'VID1', status: 'generating-media', mediaUrl: null } : { id: 'VID1', status: 'done', mediaUrl: 'https://cdn.example/v.mp4' } });
    }
    if (path === '/v2/posts' && opt.method === 'post') { postBodies.push(body); return resp(201, { postSubmissionId: 'P-' + body.post.content.platform, ...(body.scheduledTime ? { scheduledTime: body.scheduledTime } : {}) }); }
    if (path.startsWith('/v2/posts/')) return resp(200, { status: 'published', publicUrl: 'https://youtu.be/abc' });
    return resp(404, { error: 'not found ' + path });
  },
};

// ---- faux service avancé YouTube
const now = () => new Date().toISOString();
const th = (id, author, chan, text, at = now(), replies = 0) => ({ id, snippet: { videoId: 'V1', canReply: true, totalReplyCount: replies, topLevelComment: { snippet: { authorDisplayName: author, authorChannelId: { value: chan }, textDisplay: text, publishedAt: at } } } });
const ytReplies = [];
const YouTube = {
  Channels: { list: () => ({ items: [{ id: 'UC_ME' }] }) },
  CommentThreads: {
    list: () => ({ items: [th('T_OK', 'Alice', 'UC_A', 'Super vidéo, merci !'), th('T_SPAM', 'Bot', 'UC_B', 'Gagne ici http://spam.example'), th('T_OWN', 'Moi', 'UC_ME', 'mon commentaire'), th('T_OLD', 'Vieux', 'UC_O', 'ancien', '2020-01-01T00:00:00Z'), th('T_ANS', 'Déjà', 'UC_X', 'répondu', now(), 2)] }),
  },
  Videos: { list: () => ({ items: [{ id: 'V1', snippet: { title: 'Titre V1' } }] }) },
  Comments: { insert: (res) => { ytReplies.push(res.snippet); return { id: 'R' }; } },
};

const ctx = vm.createContext({ PropertiesService, Utilities, Session, LockService, ScriptApp, HtmlService, UrlFetchApp, YouTube, console, Date, Math, JSON, Object, Array, String, Number, RegExp, Error, Intl });
vm.runInContext(code, ctx, { filename: 'Code.gs' });
const run = (src) => vm.runInContext(src, ctx);
const call = (fn, ...a) => { ctx.__a = a; return vm.runInContext(`${fn}(...__a)`, ctx); };

// ---------- Tests ----------
// 0. propriétaire uniquement
visitor = 'intrus@gmail.com';
assert.throws(() => call('ui_getState'), /propriétaire/);
assert.equal(call('doGet').text, 'Accès refusé');
visitor = '';
assert.throws(() => call('ui_saveConfig', { mode: 'live' }), /propriétaire/, 'e-mail vide (accès anonyme) refusé');
visitor = owner;
assert.equal(call('doGet').f, 'Index');

// 1. secrets jamais renvoyés au client
call('ui_saveSecrets', { blotato: 'bl-key', anthropic: 'sk-ant' });
assert.throws(() => call('ui_saveSecrets', { blotato: 'a b' }), /invalide/);
let st = call('ui_getState');
assert.deepEqual([st.env.blotato, st.env.anthropic, st.env.youtube], [true, true, true]);
assert.ok(!JSON.stringify(st).includes('bl-key') && !JSON.stringify(st).includes('sk-ant'));

// 2. fuseaux
assert.equal(run("zonedToUtc_('2026-12-14','18:00','Europe/Paris').toISOString()"), '2026-12-14T17:00:00.000Z');
assert.equal(run("zonedToUtc_('2026-07-14','18:00','Europe/Paris').toISOString()"), '2026-07-14T16:00:00.000Z');

// 3. config : validation + comptes
assert.throws(() => call('ui_saveConfig', { publishTime: '25:99' }), /HH:MM/);
call('ui_saveConfig', { generateTime: '23:59', niche: 'Poulpes', timezone: 'UTC', platforms: { youtube: { enabled: true, accountId: '11' }, tiktok: { enabled: true, accountId: '22' } }, EVIL: 1 });
assert.equal(call('ui_listAccounts').length, 2);

// 4. mode test : script seulement
let r = call('ui_run', true);
assert.equal(r.status, 'test');
assert.ok(!calls.some((c) => c.includes('from-templates') || c.endsWith('/v2/posts')), 'test = ni vidéo ni publication');
st = call('ui_getState');
assert.equal(st.runs[0].idea.hashtags.join(), 'science,poulpe,xy');

// 5. live : rendu lancé (rapide) puis publié par tick()
call('ui_saveConfig', { mode: 'live', publishTime: '00:00', comments: { enabled: false } }); // 00:00 UTC = passé => publication immédiate
r = call('ui_run', false);
assert.equal(r.status, 'rendering', JSON.stringify(r));
assert.throws(() => call('ui_run', false), /déjà en cours/);
run('tick()'); // 1er poll : generating-media
assert.equal(call('ui_getState').runs[0].status, 'rendering');
run('tick()'); // 2e poll : done => publication
st = call('ui_getState');
assert.equal(st.runs[0].status, 'done', JSON.stringify(st.runs[0]));
assert.equal(st.runs[0].mediaUrl, 'https://cdn.example/v.mp4');
assert.ok(postBodies.length === 2 && postBodies.every((b) => b.scheduledTime === undefined), 'immédiat attendu');
const yt = postBodies.find((b) => b.post.content.platform === 'youtube');
assert.equal(yt.post.target.containsSyntheticMedia, true);
assert.ok(yt.post.target.title.endsWith('#Shorts'));
assert.equal(postBodies.find((b) => b.post.content.platform === 'tiktok').post.target.isAiGenerated, true);
run('tick()'); // pas de double publication
assert.equal(postBodies.length, 2);

// 6. publication programmée (publishTime dans 2 h, si pas trop près de minuit UTC)
const h = new Date().getUTCHours();
if (h < 20) {
  postBodies.length = 0; videoPolls = 1;
  call('ui_saveConfig', { publishTime: `${String(h + 2).padStart(2, '0')}:${String(new Date().getUTCMinutes()).padStart(2, '0')}` });
  call('ui_run', false); run('tick()');
  assert.ok(postBodies.length === 2 && postBodies.every((b) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:00Z$/.test(b.scheduledTime)), JSON.stringify(postBodies.map((b) => b.scheduledTime)));
}

// 7. panne Blotato transitoire pendant le rendu : le run n'est PAS abandonné
postBodies.length = 0; videoPolls = 0; blotatoDown = 12; // 3 passages x (1 essai + 3 retries) tous en 503
call('ui_run', false);
run('tick()'); run('tick()'); run('tick()');
assert.equal(call('ui_getState').runs[0].status, 'rendering', '503 transitoires tolérés');
assert.equal(call('ui_getState').runs[0].pollErrors, 3);
run('tick()'); run('tick()');
assert.equal(call('ui_getState').runs[0].status, 'done');

// 8. échec rapide si compte non choisi (avant de dépenser des crédits)
const before = calls.filter((c) => c.endsWith('/from-templates')).length;
call('ui_saveConfig', { platforms: { tiktok: { accountId: '' } } });
r = call('ui_run', false);
assert.equal(r.status, 'failed');
assert.match(r.error, /non choisi/);
assert.equal(calls.filter((c) => c.endsWith('/from-templates')).length, before);
call('ui_saveConfig', { platforms: { tiktok: { accountId: '22' } } });

// 9. commentaires : review => brouillons ; spam / propre / ancien / déjà répondu ignorés
call('ui_saveConfig', { comments: { enabled: true, replyMode: 'review' } });
let c = call('ui_runComments');
assert.equal(c.checked, 2, JSON.stringify(c));
assert.equal(c.drafted, 1);
assert.equal(c.skipped, 1);
assert.equal(ytReplies.length, 0);
c = call('ui_runComments');
assert.equal(c.checked, 0, 'pas de doublon au passage suivant');
st = call('ui_getState');
assert.equal(st.drafts.length, 1);
assert.throws(() => call('ui_approveDraft', st.drafts[0].id, 'va sur http://x.com'), /lien/);
call('ui_approveDraft', st.drafts[0].id, 'Merci Alice !');
assert.equal(JSON.stringify(ytReplies), JSON.stringify([{ parentId: 'T_OK', textOriginal: 'Merci Alice !' }]));
assert.throws(() => call('ui_approveDraft', st.drafts[0].id), /introuvable/);
assert.equal(call('ui_getState').replied[0].reply, 'Merci Alice !');

// 10. mode auto
store.forEach((v, k) => { if (k.startsWith('ST_')) store.delete(k); }); // état vierge, secrets conservés
call('ui_saveConfig', { comments: { enabled: true, replyMode: 'auto' } });
ytReplies.length = 0;
c = call('ui_runComments');
assert.equal(c.sent, 1);
assert.ok(ytReplies.every((x) => x.parentId === 'T_OK'));

// 11. déclencheur
assert.equal(call('ui_setAutomation', true).triggers, true);
assert.equal(triggers.length, 1);
call('ui_setAutomation', true);
assert.equal(triggers.length, 1, 'pas de déclencheur en double');
assert.equal(call('ui_setAutomation', false).triggers, false);

// 12. robustesse du stockage : gros état => reste sous les limites, ne casse pas
call('ui_saveConfig', { comments: { enabled: false } });
run(`S_ = loadState_(); for (let i = 0; i < 4000; i++) S_.replied['Ugx' + i + 'x'.repeat(20)] = { reply: 'é'.repeat(60), comment: 'ü'.repeat(60), author: 'Zoé', at: '2026-01-01T00:00:00Z' };
for (let i = 0; i < 40; i++) S_.runs.push({ id: 'r' + i, status: 'done', posts: [], idea: { title: 'é'.repeat(80), scenes: [1,2,3,4,5,6].map(() => ({ narration: 'é'.repeat(200), visual: 'v'.repeat(150) })), description: 'd'.repeat(300), hashtags: [] } });
saveState_();`);
assert.ok(run('loadState_().runs.length') <= 30);
assert.ok(run('Object.keys(loadState_().replied).length') <= 2000);

// 13. tick lance la vidéo du jour une seule fois
store.forEach((v, k) => { if (k.startsWith('ST_')) store.delete(k); });
call('ui_saveConfig', { mode: 'test', generateTime: '00:00', timezone: 'UTC', comments: { enabled: false } });
const n0 = calls.filter((x) => x === 'post /v1/messages').length;
run('tick()'); run('tick()');
assert.equal(calls.filter((x) => x === 'post /v1/messages').length - n0, 1, 'une seule tentative par jour');

console.log('OK — Code.gs : tous les tests passent');
