// Share / Join dialogs for peer-to-peer collaboration.
(function (S) {
  const { $, h, toast, bus } = S;
  const C = S.collab, ui = S.ui;

  const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); toast(msg || 'Copied', 1400); } catch { toast('Select the text and copy it manually.'); } };
  const nameField = () => h('label', { class: 'fld col' }, 'Your name', h('input', { type: 'text', value: (C.me && C.me.name) || localStorage.getItem('sliders:name') || '', maxLength: 30, placeholder: 'Shown next to your cursor', onchange: (ev) => { C.me = C.me || { id: S.uid(), name: 'Guest', color: '#e8590c' }; C.setName(ev.target.value); C.renderBar(); try { localStorage.setItem('sliders:name', C.me.name); } catch {} } }));
  const stunField = () => h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', checked: C.stun, onchange: (ev) => (C.stun = ev.target.checked) }), 'Allow connections across the internet (asks a public STUN server for your network address only; your slides never pass through it. Turn off for same-network sessions.)');
  const area = (value, ph, ro) => h('textarea', { rows: 3, readOnly: !!ro, value: value || '', placeholder: ph || '', class: 'code', 'aria-label': ph || 'code', onfocus: (ev) => ro && ev.target.select() });

  function inviteFlow(box, dlg) {
    const holder = h('div', { class: 'collab-step' }, h('p', { class: 'muted' }, 'Creating invite\u2026'));
    box.append(holder);
    C.invite().then(({ rec, code, accept }) => {
      const base = location.href.split('#')[0], link = base + '#join=' + code;
      const reply = area('', 'Paste their reply code here');
      const status = h('div', { class: 'muted' }, 'Step 1: send them the link or code. Step 2: paste the reply they send back.');
      C.onPeerOpen = (r) => { if (r === rec) { status.textContent = '\u2713 Connected! They can edit now.'; status.style.color = '#2f9e44'; } };
      holder.replaceChildren(
        h('b', {}, '1. Send this to your collaborator'),
        area(link.length < 6000 ? link : code, '', true),
        h('div', { class: 'btnrow' }, h('button', { onclick: () => copy(link, 'Invite link copied') }, 'Copy link'), h('button', { onclick: () => copy(code, 'Invite code copied') }, 'Copy code only')),
        location.protocol === 'file:' ? h('p', { class: 'muted' }, 'This copy of Sliders runs from a file, so the link only opens on this computer. Send the code instead: they choose Share \u203A Join with a code in their own Sliders.') : null,
        h('b', {}, '2. Paste their reply'), reply,
        h('div', { class: 'btnrow' }, h('button', { class: 'primary', onclick: async () => { try { await accept(reply.value); status.textContent = 'Connecting\u2026'; } catch (err) { toast(err.message || 'Could not use that code', 4000); } } }, 'Connect')),
        status);
    }).catch((err) => { holder.replaceChildren(h('p', {}, 'Could not create an invite: ' + err.message)); });
  }

  ui.joinDialog = function (prefill) {
    const code = area(prefill || '', 'Paste the invite code or link');
    const out = h('div', { class: 'collab-step' });
    const go = async () => {
      out.replaceChildren(h('p', { class: 'muted' }, 'Working\u2026'));
      try {
        const { code: reply, hostName } = await C.join(code.value);
        C.joined = () => { d.close(); toast('Joined ' + (hostName || 'the session') + '. This copy is saved separately in your browser.', 4000); };
        const r = area(reply, '', true);
        out.replaceChildren(h('b', {}, 'Send this reply back to ' + (hostName || 'the host')), r, h('div', { class: 'btnrow' }, h('button', { class: 'primary', onclick: () => copy(reply, 'Reply code copied') }, 'Copy reply code')), h('p', { class: 'muted' }, 'Waiting for them to paste it\u2026 this window closes when you are connected.'));
      } catch (err) { out.replaceChildren(h('p', { style: 'color:#e03131' }, err.message || 'That code did not work.')); C.stop(); }
    };
    const d = ui.dialog({ title: 'Join a session', body: [h('p', { class: 'muted' }, 'You will see the host\u2019s presentation. Your current presentation stays saved in this browser.'), nameField(), stunField(), code, out], buttons: [['Cancel', () => { if (!C.peers.size) C.stop(); }], ['Create reply', () => (go(), false), true]] });
    return d;
  };

  ui.def('collab.dialog', 'Share and collaborate\u2026', null, () => {
    const box = h('div', { class: 'collab' });
    const draw = () => {
      box.replaceChildren();
      if (!C.on) {
        box.append(h('p', {}, 'Edit together in real time, directly between your computers. There is no server and no account: you exchange a short code once, then changes flow peer to peer.'), nameField(), stunField(),
          h('div', { class: 'btnrow' }, h('button', { class: 'primary', onclick: () => { C.renderBar(); draw2(); } }, 'Invite someone'), h('button', { onclick: () => { dlg.close(); ui.joinDialog(); } }, 'Join with a code')));
        return;
      }
      box.append(h('b', {}, C.host ? 'You are hosting' : 'You joined a session'), h('div', { class: 'people' }, [...C.roster.values()].map((p) => h('div', { class: 'person' }, h('span', { class: 'avatar', style: { background: p.color } }, (p.name[0] || '?').toUpperCase()), p.name + (p.id === C.me.id ? ' (you)' : '')))));
      if (C.host) box.append(h('h4', {}, 'Invite another person'), h('div', { id: 'invite-slot' }));
      box.append(h('div', { class: 'btnrow' }, C.host ? h('button', { class: 'primary', onclick: () => { const s = $('#invite-slot', box); s.replaceChildren(); inviteFlow(s, dlg); } }, 'New invite') : null, h('button', { class: 'danger', onclick: () => { C.stop(); draw(); } }, C.host ? 'Stop sharing' : 'Leave')));
    };
    const draw2 = () => { C.start && C.start(); box.replaceChildren(nameField(), h('div', { id: 'invite-slot' })); inviteFlow($('#invite-slot', box), dlg); box.append(h('div', { class: 'btnrow' }, h('button', { onclick: () => draw() }, 'Back'))); };
    draw();
    const dlg = ui.dialog({ title: 'Share', wide: true, body: box, onClose: () => { C.renderBar(); C.onPeerOpen = null; } });
    bus.on('collab-ui', draw);
  });
})(window.S);
