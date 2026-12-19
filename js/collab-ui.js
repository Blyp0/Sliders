// Share / Join dialogs for peer-to-peer collaboration.
(function (S) {
  const { $, h, toast, bus } = S;
  const C = S.collab, ui = S.ui;
  const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); toast(msg || 'Copied', 1400); } catch { toast('Select the text and copy it manually.'); } };
  const area = (value, ph, ro) => h('textarea', { rows: ro ? 2 : 3, readOnly: !!ro, value: value || '', placeholder: ph || '', class: 'code', 'aria-label': ph || 'code', onfocus: (ev) => ro && ev.target.select() });
  const nameField = () => h('label', { class: 'fld col' }, 'Your name', h('input', { type: 'text', value: (C.me && C.me.name) || localStorage.getItem('sliders:name') || '', maxLength: 30, placeholder: 'Shown next to your cursor', onchange: (ev) => { C.setName(ev.target.value); C.renderBar(); } }));

  const advanced = () => h('details', { class: 'sec' }, h('summary', {}, 'Network options'), h('div', { class: 'sec-body' },
    h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', checked: C.cfg.stun, onchange: (ev) => { C.cfg.stun = ev.target.checked; C.saveCfg(); } }), 'Use public STUN servers (Google, Cloudflare) so people on different networks can connect. They only learn your network address, never your slides. Turn off for same-network sessions.'),
    h('label', { class: 'fld col' }, 'Your own relay (TURN) for strict networks. JSON, optional', h('textarea', { rows: 3, class: 'code', placeholder: '[{"urls":"turn:turn.example.com:3478","username":"user","credential":"secret"}]', value: C.cfg.turn || '', onchange: (ev) => { C.cfg.turn = ev.target.value.trim(); C.saveCfg(); } })),
    h('p', { class: 'muted' }, 'Finding each other uses public MQTT relays (HiveMQ, EMQX), but only for end-to-end encrypted handshake messages: the key is in your invite link and never leaves your browsers.')));

  // ----- manual code mode (no internet relay) -----
  function inviteFlow(box) {
    const holder = h('div', { class: 'collab-step' }, h('p', { class: 'muted' }, 'Creating invite\u2026'));
    box.append(holder);
    C.invite().then(({ rec, code, accept }) => {
      const reply = area('', 'Paste their reply code here');
      const status = h('div', { class: 'muted' }, '');
      C.onPeerOpen = (r) => { if (r === rec) { status.textContent = '\u2713 Connected!'; status.style.color = '#2f9e44'; } };
      holder.replaceChildren(h('b', {}, '1. Send this code to your collaborator'), area(code, '', true), h('div', { class: 'btnrow' }, h('button', { onclick: () => copy(code, 'Invite code copied') }, 'Copy code')),
        h('b', {}, '2. Paste their reply'), reply, h('div', { class: 'btnrow' }, h('button', { class: 'primary', onclick: async () => { try { await accept(reply.value); status.textContent = 'Connecting\u2026'; } catch (err) { toast(err.message || 'Could not use that code', 4000); } } }, 'Connect')), status);
    }).catch((err) => holder.replaceChildren(h('p', {}, 'Could not create an invite: ' + err.message)));
  }

  function joinManual(code) {
    const out = h('div', { class: 'collab-step' });
    const inp = area(code || '', 'Paste the invite code');
    const go = async () => {
      out.replaceChildren(h('p', { class: 'muted' }, 'Working\u2026'));
      try {
        const { code: reply } = await C.join(inp.value);
        C.joined = () => { d.close(); toast('Connected. This copy is saved separately in your browser.', 4000); };
        out.replaceChildren(h('b', {}, 'Send this reply back'), area(reply, '', true), h('div', { class: 'btnrow' }, h('button', { class: 'primary', onclick: () => copy(reply, 'Reply code copied') }, 'Copy reply')), h('p', { class: 'muted' }, 'This window closes when you are connected.'));
      } catch (err) { out.replaceChildren(h('p', { style: 'color:#e03131' }, err.message || 'That code did not work.')); C.stop(); }
    };
    const d = ui.dialog({ title: 'Join with a manual code', body: [nameField(), inp, out], buttons: [['Cancel', () => { if (!C.peers.size) C.stop(); }], ['Create reply', () => (go(), false), true]] });
  }

  ui.joinDialog = function (prefill) {
    const room = C.parseRoom(prefill);
    if (prefill && !room) return joinManual(prefill);
    const inp = h('input', { type: 'text', value: room || '', placeholder: 'Paste the invite link or code', style: 'width:100%', 'aria-label': 'Invite link or code' });
    const status = h('div', { class: 'muted' }, '');
    const go = async () => {
      try {
        C.joined = () => { d.close(); toast('Joined. The shared deck is a separate copy in your browser, so your own work is untouched.', 5000); };
        await C.joinRoom(inp.value);
        status.textContent = 'Looking for people in the room\u2026 this closes when you are connected.';
      } catch (err) { status.textContent = err.message; status.style.color = '#e03131'; C.stop(); }
    };
    const d = ui.dialog({ title: 'Join a session', body: [h('p', { class: 'muted' }, 'You will see the shared presentation. Your current presentation stays saved in this browser.'), nameField(), h('label', { class: 'fld col' }, 'Invite link or code', inp), status, advanced()], buttons: [['Cancel', () => { if (!C.peers.size) C.stop(); }], ['Join', () => (go(), false), true]] });
    if (room) inp.readOnly = false;
    return d;
  };

  let drawFn = null;
  bus.on('collab-ui', () => drawFn && drawFn());

  ui.def('collab.dialog', 'Share and collaborate\u2026', null, () => {
    const box = h('div', { class: 'collab' });
    let dlg;
    const people = () => h('div', { class: 'people' }, [...C.roster.values()].map((p) => h('div', { class: 'person' }, h('span', { class: 'avatar', style: { background: p.color } }, (p.name[0] || '?').toUpperCase()), p.name + (p.id === C.me.id ? ' (you)' : ''))));
    const draw = () => {
      if (!dlg || !dlg.box.isConnected) { drawFn = null; return; }
      box.replaceChildren();
      if (!C.on) {
        box.append(h('p', {}, 'Edit together in real time, directly between your computers. No account, no server holding your slides: everyone connects to everyone, so it keeps working if anyone leaves.'), nameField(),
          h('div', { class: 'btnrow' }, h('button', { class: 'primary', onclick: async () => { try { await C.createRoom(); } catch (err) { toast(err.message, 5000); } draw(); } }, 'Start a session'), h('button', { onclick: () => { dlg.close(); ui.joinDialog(); } }, 'Join with a link or code'), h('button', { onclick: () => { box.replaceChildren(nameField(), h('div', { id: 'invite-slot' })); inviteFlow($('#invite-slot', box)); box.append(h('div', { class: 'btnrow' }, h('button', { onclick: () => { C.stop(); draw(); } }, 'Back'))); } }, 'Manual codes (no internet relay)')), advanced());
        return;
      }
      if (C.room) {
        const link = C.link();
        box.append(h('b', {}, C.synced ? 'Session is live' : 'Joining\u2026'), h('p', { class: 'muted' }, 'Anyone with this link can join and edit. Send it only to people you trust.'),
          area(location.protocol === 'file:' ? C.room.code : link, '', true), h('div', { class: 'btnrow' }, location.protocol === 'file:' ? null : h('button', { class: 'primary', onclick: () => copy(link, 'Invite link copied') }, 'Copy link'), h('button', { class: location.protocol === 'file:' ? 'primary' : '', onclick: () => copy(C.room.code, 'Room code copied') }, 'Copy code')),
          location.protocol === 'file:' ? h('p', { class: 'muted' }, 'You are running Sliders from a file, so send the code: others choose Share \u203A Join with a link or code in their own copy.') : null,
          !C.room.online ? h('p', { style: 'color:#e8590c' }, 'Cannot reach the relay right now. Check your connection; existing connections keep working.') : null);
      } else box.append(h('b', {}, 'Manual session'));
      box.append(h('h4', {}, 'People'), people(), h('div', { class: 'btnrow' }, h('button', { class: 'danger', onclick: () => { C.stop(); draw(); } }, 'Leave session')), advanced());
    };
    dlg = ui.dialog({ title: 'Share', wide: true, body: box, onClose: () => { drawFn = null; C.renderBar(); C.onPeerOpen = null; } });
    drawFn = draw;
    draw();
  });
})(window.S);
