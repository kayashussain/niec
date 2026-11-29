// Your email and signature (the /bulk page). Version 1.1 (the owner, 29 Nov 2026): the Follow-up section (one message to many
// students at once, step by step) was removed. What stays on this address is the person's own setup, which the student card's Email
// and WhatsApp buttons use: their email (address and password, checked with a test email), their signature picture and their
// WhatsApp number (sender-setup.js). /my-email and /message-templates still lead here.
(function () {
  const { el } = window.Portal;
  const view = document.getElementById('view');
  const card = el('div', 'p-card');
  card.append(el('h1', 'p-title', 'Your email and signature'),
    el('p', 'p-muted', 'Used when you press Email or WhatsApp on a student\'s card. A copy of every email you send goes to your own mailbox.'));
  const box = el('div');
  card.append(box);
  view.replaceChildren(card);
  window.SenderSetup.mount(box, { open: true }).catch((e) => box.replaceChildren(el('div', 'p-notice bad', e.message)));
})();
