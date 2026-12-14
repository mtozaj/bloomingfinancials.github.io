/* Contact page message form. Same safeguards as the consultation request:
 * inline validation, a single in-flight request, a 20 second limit, and a
 * clear failure message that keeps what the visitor typed. */
(function () {
  'use strict';
  var form = document.getElementById('contactForm');
  if (!form) return;
  form.noValidate = true;
  var container = document.getElementById('contactFormContainer');
  var thanks = document.getElementById('contact-thank-you');
  var thanksHeading = document.getElementById('contactThanksHeading');
  var previewNote = thanks.querySelector('[data-contact-preview-note]');
  var error = document.getElementById('contactError');
  var errorText = error.querySelector('[data-contact-error-text]');
  var button = document.getElementById('contactSubmit');
  var subject = document.getElementById('contactSubject');
  var preview = form.hasAttribute('data-preview');
  var required = ['contactName', 'contactEmail', 'contactMessage'].map(function (id) { return document.getElementById(id); });
  var messages = {
    contactName: 'Please enter your name.',
    contactEmail: 'Please enter your email address.',
    contactMessage: 'Please enter a message.'
  };
  var sending = false;

  function setFieldError(field, message) {
    var hint = document.getElementById(field.id + 'Error');
    hint.querySelector('[data-field-error-text]').textContent = message;
    hint.hidden = !message;
    if (message) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }
  function validate(field) {
    var message = '';
    if (!field.value.trim()) message = messages[field.id];
    else if (!field.validity.valid) message = 'Please enter a valid email address, such as name@example.com.';
    setFieldError(field, message);
    return !message;
  }
  function showError(message) {
    errorText.textContent = message;
    error.hidden = false;
    error.focus({ preventScroll: true });
    if (error.scrollIntoView) error.scrollIntoView({ block: 'nearest' });
  }
  function measureError(code) {
    if (preview || !window.BF || !window.BF.trackEvent) return;
    try { window.BF.trackEvent('inquiry_error',{lead_source:'contact_form', error_type:code}); } catch (_) {}
  }
  function deliver(data, signal) {
    if (preview) return new Promise(function (resolve) { window.setTimeout(function () { resolve({ ok: true, status: 200 }); }, 700); });
    return fetch(form.action, { method: 'POST', body: data, headers: { Accept: 'application/json' }, signal: signal });
  }

  required.forEach(function (field) {
    field.addEventListener('input', function () { if (field.hasAttribute('aria-invalid')) validate(field); });
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (sending) return;
    error.hidden = true;
    var invalid = required.filter(function (field) { return !validate(field); });
    if (invalid.length) { measureError('validation'); invalid[0].focus(); return; }
    form.querySelector('input[name="_subject"]').value = 'New message: ' + subject.options[subject.selectedIndex].text;
    var data = new FormData(form);
    var controller = new AbortController();
    var timeout = window.setTimeout(function () { controller.abort(); }, 20000);
    sending = true;
    button.disabled = true;
    button.textContent = 'Sending...';
    form.setAttribute('aria-busy', 'true');
    deliver(data, controller.signal).then(function (response) {
      if (!response.ok) {
        measureError(response.status===429?'busy':'provider');
        showError(response.status === 429
          ? 'We cannot accept another message right now. Please try again shortly, or contact us directly.'
          : 'Your message could not be sent. What you wrote is still here. Please try again, or contact us directly.');
        return;
      }
      if (previewNote) previewNote.hidden = !preview;
      container.hidden = true;
      thanks.hidden = false;
      thanksHeading.focus();
      if (thanks.scrollIntoView) thanks.scrollIntoView({ block: "nearest" });
      if (!preview && window.BF && window.BF.trackLead) {
        try { window.BF.trackLead('contact_form'); } catch (e) { /* tracking never blocks the form */ }
      }
    }).catch(function (e) {
      measureError(e && e.name==='AbortError'?'timeout':'network');
      showError(e && e.name === 'AbortError'
        ? 'We could not confirm delivery. What you wrote is still here. Please try again, or contact us directly.'
        : 'The connection was interrupted. What you wrote is still here. Please try again, or contact us directly.');
    }).then(function () {
      window.clearTimeout(timeout);
      sending = false;
      button.disabled = false;
      button.textContent = 'Send Message';
      form.removeAttribute('aria-busy');
    });
  });

  document.getElementById('contactReset').addEventListener('click', function () {
    form.reset();
    required.forEach(function (field) { setFieldError(field, ''); });
    error.hidden = true;
    thanks.hidden = true;
    container.hidden = false;
    required[0].focus();
  });
})();
