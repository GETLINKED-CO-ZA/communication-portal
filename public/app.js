const $ = id => document.getElementById(id);
const room = new URLSearchParams(location.search).get('room');
let role, token, count = 0, stage = '', current = 'home', timer;
const QUESTIONS = ['What do you need done, and what is it for?', 'What does a successful result look like to you?', 'When do you need it, and are there any key dates?', 'What is your budget for this project?'];

async function api(action, data = {}) {
  const r = await fetch('/api/portal', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, room, role, token, ...data }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}
function go(name) {
  if (name === current) return;
  const from = $(current), to = $(name);
  current = name;
  from.classList.remove('show');
  setTimeout(() => { from.classList.remove('on'); to.classList.add('on'); to.offsetWidth; to.classList.add('show'); }, 1750);
}
function el(tag, props = {}) { return Object.assign(document.createElement(tag), props); }

function form(title, fields, button, submit) {
  const sheet = el('div', { className: 'sheet', hidden: true });
  const opener = el('button', { textContent: title });
  const back = el('button', { type: 'button', className: 'plain', textContent: 'Back to chat' });
  const f = el('form');
  f.style.display = 'contents';
  f.append(back, el('h2', { textContent: title }));
  const inputs = fields.map((x, i) => {
    const input = el(x.long ? 'textarea' : 'input', { id: 'f' + i, required: !x.optional, placeholder: x.hint || '' });
    if (x.label) f.append(el('label', { textContent: x.label, htmlFor: input.id }));
    if (x.points) {
      const list = el('ul');
      list.append(...x.points.split(/\n+|(?<=[.!?;])\s+/).filter(p => p.trim()).map(p => el('li', { textContent: p.trim() })));
      f.append(list);
    }
    input.setAttribute('aria-label', x.label || x.hint);
    f.append(input);
    return input;
  });
  f.append(el('button', { textContent: button }));
  f.onsubmit = e => { e.preventDefault(); act(() => submit(inputs.map(i => i.value))); };
  opener.onclick = () => sheet.hidden = false;
  back.onclick = () => sheet.hidden = true;
  sheet.append(f);
  $('panel').append(opener);
  document.querySelector('.app').append(sheet);
}
async function act(fn) {
  try { const s = await fn(); if (s) draw(s); } catch (e) { alert(e.message); }
}

function draw(s) {
  if (s.done) { clearTimeout(timer); return go('bye'); }
  $('status').textContent = s.ready ? 'You are the ' + role : 'Waiting for the other person to join';
  $('text').disabled = !s.ready;
  if (s.messages.length !== count) {
    count = s.messages.length;
    $('log').replaceChildren(...s.messages.map(m => {
      const d = el('div', { className: 'msg ' + (m.who === role ? 'me' : m.who) });
      d.append(el('b', { textContent: m.who === role ? 'You' : m.who === 'link' ? 'LINK' : m.who === 'seeker' ? 'Seeker' : 'Freelancer' }), m.text);
      return d;
    }));
    $('log').scrollTop = $('log').scrollHeight;
  }
  $('float').hidden = !(role === 'seeker' && s.replied && !s.asked);
  const next = !s.ready ? '' : s.details ? 'finish' : role === 'seeker' && !s.questions ? 'ask' : role === 'freelancer' && s.asked ? 'details' : role === 'freelancer' && s.questions && !s.replied ? 'reply' : '';
  if (next === stage) return;
  stage = next;
  $('panel').replaceChildren();
  document.querySelector('.sheet')?.remove();
  if (next === 'ask') {
    const fields = QUESTIONS.map(q => ({ label: q, long: true }));
    for (let n = 1; n <= 3; n++) fields.push({ hint: `Custom section ${n}: heading (optional)`, optional: true }, { hint: `Custom section ${n}: details`, optional: true, long: true });
    form('Answer the project questions', fields, 'Send my answers', v => api('answers', {
      items: [...QUESTIONS.map((q, i) => ({ q, a: v[i] })), ...[4, 6, 8].map(i => ({ q: v[i], a: v[i + 1] }))]
    }));
  }
  if (next === 'reply') {
    const asks = ['Can you do this for the Seeker?', 'Can you deliver this result? Explain how.', 'Can you meet this timing?', 'What will you charge, and what is included? The Seeker\u2019s budget:'];
    const fields = s.questions.map((x, i) => ({ label: asks[i] || 'What is your answer for: ' + x.q, points: x.a, long: true }));
    form('Answer Seeker', fields, 'Send my response', v => api('answers', { items: fields.map((x, i) => ({ q: x.label.replace(' The Seeker\u2019s budget:', ''), a: v[i] })) }));
  }
  if (next === 'details') form('Share your details', [{ label: 'Contact number for calls' }, { label: 'WhatsApp number' }, { label: 'Email address' }], 'Send my details', ([call, whatsapp, email]) => api('details', { call, whatsapp, email }));
  if (next === 'finish') {
    const b = el('button', { textContent: 'Finished in portal' });
    b.onclick = async () => { b.disabled = true; await act(() => api('finish')); b.disabled = false; };
    $('panel').append(b);
  }
}
async function poll() {
  clearTimeout(timer);
  try { draw(await api('poll')); } catch (e) { $('status').textContent = 'Reconnecting'; }
  if (!$('bye').classList.contains('on') && current !== 'bye') timer = setTimeout(poll, 3000);
}
$('roles').onclick = e => {
  const card = e.target.closest('[data-role]');
  if (!card) return;
  role = card.dataset.role;
  [...$('roles').children].forEach(b => b.style.opacity = b === card ? 1 : .45);
  $('login').hidden = false;
  $('email').focus();
};
$('login').onsubmit = async e => {
  e.preventDefault();
  $('err').textContent = '';
  try { token = (await api('join', { email: $('email').value })).token; go('chat'); poll(); }
  catch (x) { $('err').textContent = x.message; }
};
$('send').onsubmit = e => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (text) act(async () => { const s = await api('say', { text }); $('text').value = ''; grow($('text')); return s; });
};
$('float').onclick = () => act(() => api('ask'));
if (!room) { $('roles').hidden = true; $('err').textContent = 'Please open the portal using the link LINK sent you.'; }
function grow(t) { t.style.height = 'auto'; if (t.value) t.style.height = t.scrollHeight + 2 + 'px'; }
document.addEventListener('input', e => { if (e.target.tagName === 'TEXTAREA') grow(e.target); });
$('text').onkeydown = e => {
  if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); $('send').requestSubmit(); }
};
