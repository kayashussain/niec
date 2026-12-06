// Your email and signature (the /bulk page). Version 1.1 (the owner, 29 Nov 2026): the Follow-up section (one message to many
// students at once, step by step) was removed. What stays on this address is the person's own setup, which the student card's Email
// and WhatsApp buttons use: their email (address and password, checked with a test email), their signature picture and their
// WhatsApp number (sender-setup.js). /my-email and /message-templates still lead here.
(function () {
  const { el } = window.Portal;
  const view = document.getElementById('view');
  // The title sits in the page head, as on every other page (5 Dec 2026); the setup is the card under it.
  const head = el('div', 'p-head');
  const words = el('div');
  words.append(el('h1', '', 'Add email'),
    el('p', 'p-sub', 'Used when you press Email or WhatsApp on a student\'s card. A copy of every email you send goes to your own mailbox.'));
  head.append(words);
  const card = el('div', 'p-card');
  const box = el('div');
  card.append(box);
  view.replaceChildren(head, card);
  window.SenderSetup.mount(box, { open: true }).catch((e) => box.replaceChildren(el('div', 'p-notice bad', e.message)));
})();
