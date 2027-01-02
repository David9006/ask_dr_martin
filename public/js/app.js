(function () {
  'use strict';

  var ADM = window.ADM;
  var ai = ADM.ai;

  var STORAGE = {
    history: 'adm.qa.history',
    guidelines: 'adm.qa.guidelines',
    followups: 'adm.qa.followups'
  };
  var MAX_HISTORY = 20;
  var MAX_CACHED_GUIDELINES = 50;
  var TAB_NAMES = ['home', 'clubs', 'news', 'services', 'qa'];
  var SOUL_VIEW = 'soul';
  var SENSITIVE_QUERY_KEYS = /^(email|username|password|password2|currentpassword|newpassword|newpassword2|apikey)$/i;

  // A native form submit without method="post" can put credentials in the URL.
  // Strip any that slipped into the address bar so they are not kept in history.
  function scrubSensitiveQuery() {
    var search = location.search;
    if (!search || search.length < 2) return;
    var parts = search.slice(1).split('&').filter(Boolean);
    var kept = parts.filter(function (part) {
      var key = part.split('=')[0].replace(/\+/g, ' ');
      try {
        key = decodeURIComponent(key);
      } catch (err) {
        /* keep the raw key */
      }
      return !SENSITIVE_QUERY_KEYS.test(key);
    });
    if (kept.length === parts.length) return;
    var next = location.pathname + (kept.length ? '?' + kept.join('&') : '') + location.hash;
    try {
      window.history.replaceState(null, '', next);
    } catch (err) {
      /* ignore */
    }
  }
  scrubSensitiveQuery();

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }
  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function normalizeAccountRole(role) {
    return role === 'owner' || role === 'admin' ? role : 'user';
  }
  function userNameHtml(username, role) {
    var text = String(username == null ? '' : username);
    if (!text) return '';
    var normalized = normalizeAccountRole(role);
    return '<span class="role-name role-' + normalized + '">' + escapeHtml(text) + '</span>';
  }
  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      return fallback;
    }
  }
  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      /* private browsing: keep working without persistence */
    }
  }
  function formatDate(value, withYear) {
    var date = new Date(value);
    if (isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-GB', withYear
      ? { day: 'numeric', month: 'short', year: 'numeric' }
      : { day: 'numeric', month: 'short' });
  }

  /* ---------------------------------------------------------------- toast */

  var toastStack = $('#toast-stack');
  function toast(message, tone) {
    if (!toastStack) return;
    var previous = toastStack.lastElementChild;
    if (previous && previous.textContent === message) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (tone || 'info');
    el.textContent = message;
    toastStack.appendChild(el);
    setTimeout(function () {
      el.classList.add('leaving');
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 240);
    }, 4200);
  }

  /* ----------------------------------------------------------------- tabs */

  var tabButtons = $$('.tab');
  var tabPanels = {};
  var servicesView = $('#services-view');
  var soulView = $('#soul-view');

  TAB_NAMES.forEach(function (name) {
    tabPanels[name] = $('#panel-' + name);
  });

  function isViewName(name) {
    return TAB_NAMES.indexOf(name) >= 0 || name === SOUL_VIEW;
  }

  function tabFromHash() {
    var hash = location.hash.replace(/^#/, '').trim();
    return isViewName(hash) ? hash : 'home';
  }

  function replaceHash(name) {
    var hash = '#' + name;
    if (location.hash === hash) return;
    try {
      window.history.replaceState(null, '', hash);
    } catch (err) {
      location.hash = hash;
    }
  }

  function setSoulView(open) {
    if (servicesView) servicesView.hidden = open;
    if (soulView) soulView.hidden = !open;
    if (open) showSoulPage();
  }

  function activateTab(name, options) {
    if (name === SOUL_VIEW) {
      activateTab('services', { updateHash: false });
      setSoulView(true);
      if (!options || options.updateHash !== false) replaceHash(SOUL_VIEW);
      if (options && options.focusPanel && soulView) {
        soulView.focus({ preventScroll: true });
      }
      return;
    }
    if (TAB_NAMES.indexOf(name) < 0) name = 'home';

    tabButtons.forEach(function (btn) {
      var active = btn.dataset.tab === name;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
      btn.classList.toggle('is-active', active);
    });

    TAB_NAMES.forEach(function (key) {
      var panel = tabPanels[key];
      if (panel) panel.hidden = key !== name;
    });

    setSoulView(false);
    if (name === 'clubs') ensureClubLocation();
    if (name === 'home') fitLatestPreview();
    refreshNewsToggles(tabPanels[name]);
    syncHeroPlaceholder();

    if (!options || options.updateHash !== false) replaceHash(name);

    if (options && options.focusPanel && tabPanels[name]) {
      tabPanels[name].focus({ preventScroll: true });
    }
  }

  tabButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      activateTab(btn.dataset.tab);
      if (btn.dataset.tab === 'qa') showQAList(false);
    });

    btn.addEventListener('keydown', function (event) {
      var index = TAB_NAMES.indexOf(btn.dataset.tab);
      var next = null;
      if (event.key === 'ArrowRight') next = (index + 1) % TAB_NAMES.length;
      if (event.key === 'ArrowLeft') next = (index - 1 + TAB_NAMES.length) % TAB_NAMES.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = TAB_NAMES.length - 1;
      if (next === null) return;
      event.preventDefault();
      var target = tabButtons[next];
      activateTab(target.dataset.tab);
      if (target.dataset.tab === 'qa') showQAList(false);
      target.focus();
    });
  });

  window.addEventListener('hashchange', function () {
    var hash = location.hash.replace(/^#/, '').trim();
    if (isViewName(hash)) activateTab(hash, { updateHash: false });
  });

  /* ---------------------------------------------------------------- auth */

  var authForm = $('#auth-form');
  var accountPanel = $('#account-panel');
  var accountName = $('#account-name');
  var emailInput = $('#auth-email');
  var usernameInput = $('#auth-username');
  var usernameLabel = $('#auth-username-label');
  var usernameField = $('#auth-username-field');
  var passwordInput = $('#auth-password');
  var repeatInput = $('#auth-password2');
  var repeatLabel = $('#auth-repeat-label');
  var repeatField = $('#auth-repeat-field');
  var loginButton = $('#auth-login');
  var signupButton = $('#auth-signup');
  var switchButton = $('#auth-switch');
  var logoutButton = $('#auth-logout');
  var formError = $('#auth-form-error');

  var authMode = 'login';
  var authBusy = false;

  function fieldError(input, message) {
    if (!input) return;
    var describedBy = input.getAttribute('aria-describedby');
    var errorEl = describedBy ? document.getElementById(describedBy) : null;
    if (errorEl) {
      errorEl.textContent = message || '';
      errorEl.hidden = !message;
    }
    if (message) {
      input.setAttribute('aria-invalid', 'true');
    } else {
      input.removeAttribute('aria-invalid');
    }
  }

  function isEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
  }

  function setFormError(message) {
    if (!formError) return;
    formError.textContent = message || '';
    formError.hidden = !message;
  }

  function setAuthMode(mode) {
    authMode = mode;
    var signup = mode === 'signup';
    usernameLabel.hidden = !signup;
    usernameField.hidden = !signup;
    usernameInput.disabled = !signup;
    repeatLabel.hidden = !signup;
    repeatField.hidden = !signup;
    repeatInput.disabled = !signup;
    loginButton.hidden = signup;
    switchButton.hidden = !signup;
    signupButton.setAttribute('aria-pressed', signup ? 'true' : 'false');
    signupButton.classList.toggle('is-active', signup);
    passwordInput.autocomplete = signup ? 'new-password' : 'current-password';
    setFormError('');
    fieldError(repeatInput, '');
    fieldError(usernameInput, '');
  }

  function setAuthBusy(busy) {
    authBusy = busy;
    loginButton.disabled = busy;
    signupButton.disabled = busy;
    switchButton.disabled = busy;
    loginButton.textContent = busy && authMode === 'login' ? 'Logging in…' : 'Login';
    signupButton.textContent = busy && authMode === 'signup' ? 'Signing up…' : 'Sign Up';
  }

  function validateAuth(mode) {
    var email = emailInput.value.trim();
    var password = passwordInput.value;
    var ok = true;

    if (!email) {
      fieldError(emailInput, 'Enter your email address.');
      ok = false;
    } else if (!isEmail(email)) {
      fieldError(emailInput, 'Enter a valid email address.');
      ok = false;
    } else {
      fieldError(emailInput, '');
    }

    if (mode === 'signup') {
      var username = usernameInput.value.trim();
      if (!/^[a-zA-Z0-9._-]{3,20}$/.test(username)) {
        fieldError(usernameInput, 'Use 3-20 letters, numbers, dots, dashes or underscores.');
        ok = false;
      } else {
        fieldError(usernameInput, '');
      }
      if (password.length < 8) {
        fieldError(passwordInput, 'Use at least 8 characters.');
        ok = false;
      } else {
        fieldError(passwordInput, '');
      }
      if (repeatInput.value !== password) {
        fieldError(repeatInput, 'Passwords do not match.');
        ok = false;
      } else {
        fieldError(repeatInput, '');
      }
    } else if (!password) {
      fieldError(passwordInput, 'Enter your password.');
      ok = false;
    } else {
      fieldError(passwordInput, '');
    }

    return ok;
  }

  function authErrorMessage(err) {
    if (!err) return 'Something went wrong. Please try again.';
    if (err.code === 'offline') {
      return 'Cannot reach the account service. Start the local server (npm start) and try again.';
    }
    if (err.code === 'invalid_credentials') return 'Wrong email or password.';
    if (err.code === 'email_taken') return 'That email is already registered — try logging in.';
    if (err.code === 'invalid_email') return 'Enter a valid email address.';
    if (err.code === 'invalid_password') return 'Use a password with at least 8 characters.';
    if (err.code === 'invalid_username') return 'Use 3-20 letters, numbers, dots, dashes or underscores.';
    if (err.code === 'username_taken') return 'That username is taken — pick another one.';
    if (err.code === 'account_banned') return 'This account has been permanently banned.';
    return err.message || 'Something went wrong. Please try again.';
  }

  var feed = { items: [], total: 0, loaded: false, loading: false, error: false, pendingReset: false };

  function loadFeed(reset, options) {
    if (feed.loading) {
      // A sign-in can land while the first page is still in flight; remember to
      // reload so the `mine` labels match the new session.
      if (reset) feed.pendingReset = true;
      return;
    }
    var opts = options || {};
    feed.loading = true;
    var offset = reset ? 0 : feed.items.length;
    var quiet = Boolean(opts.quiet);

    ADM.auth.listQuestions({ offset: offset }).then(function (page) {
      feed.items = (reset ? [] : feed.items).concat(page.questions);
      feed.total = page.total;
      feed.loaded = true;
      feed.error = false;
      feed.loading = false;
      renderQAList();
      renderHome();
      runPendingReset();
    }).catch(function (err) {
      feed.loading = false;
      feed.error = true;
      renderQAList();
      runPendingReset();
      if (quiet || (err && err.code === 'invalid_session')) return;
      toast('Could not load the shared questions. Check the connection to the account service.', 'error');
    });
  }

  function runPendingReset() {
    if (!feed.pendingReset) return;
    feed.pendingReset = false;
    loadFeed(true, { quiet: true });
  }

  var appliedUserId;

  function accountRole(user) {
    return normalizeAccountRole(user && user.role);
  }

  function canAddNews(user) {
    return Boolean(user) && accountRole(user) !== 'user';
  }

  function syncNewsAccess(user) {
    if (!newsAddButton) return;
    newsAddButton.hidden = !canAddNews(user);
  }

  function applyAccountRoleName(user) {
    if (!accountName) return;
    var role = accountRole(user);
    accountName.classList.remove('role-user', 'role-admin', 'role-owner');
    accountName.classList.add('role-' + role);
    accountName.title = role === 'owner'
      ? 'Owner'
      : role === 'admin'
        ? 'Administrator'
        : 'Member';
  }

  function applyAccount(user) {
    var signedIn = Boolean(user);
    syncNotificationCenterVisibility(signedIn);
    authForm.hidden = signedIn;
    accountPanel.hidden = !signedIn;

    // AI settings follow the account when signed in, the browser otherwise.
    ai.adoptAccountSettings();

    // `mine` flags and the greeting in the answers depend on who is asking, so
    // the feed is re-read only when the identity actually changes.
    var identityChanged = appliedUserId !== (signedIn ? user.id : null);
    appliedUserId = signedIn ? user.id : null;

    if (signedIn) {
      accountName.textContent = user.username;
      accountPanel.title = user.email;
      applyAccountRoleName(user);
      syncSettingsAccess(user);
      syncNewsAccess(user);
      if (identityChanged) {
        notifications = [];
        notificationsLoaded = false;
        notificationKnown = null;
        setNotificationPanel(false);
        loadFeed(true, { quiet: true });
        loadClubs();
        loadSoulEntries();
        loadNotifications({ announce: false });
      }
      renderClubInvitePanel();
      syncHeroPlaceholder();
      return;
    }

    applyAccountRoleName(null);
    syncSettingsAccess(null);
    syncNewsAccess(null);
    renderQAList();
    renderHome();
    renderClubInvitePanel();
    showQAList(false);
    if (identityChanged) {
      loadFeed(true, { quiet: true });
      loadClubs();
      loadSoulEntries();
    }
  }

  function submitAuth(mode) {
    if (authBusy || !validateAuth(mode)) {
      var invalid = $('[aria-invalid="true"]', authForm);
      if (invalid) invalid.focus();
      return;
    }

    setAuthBusy(true);
    setFormError('');
    var email = emailInput.value.trim();
    var password = passwordInput.value;
    var action = mode === 'signup'
      ? ADM.auth.register(email, usernameInput.value.trim(), password)
      : ADM.auth.login(email, password);

    action.then(function (user) {
      setAuthBusy(false);
      passwordInput.value = '';
      repeatInput.value = '';
      setAuthMode('login');
      toast(
        mode === 'signup'
          ? 'Welcome, ' + user.username + '! Your answered questions are now saved to your account.'
          : 'Welcome back, ' + user.username + '!',
        'success'
      );
    }).catch(function (err) {
      setAuthBusy(false);
      setFormError(authErrorMessage(err));
    });
  }

  authForm.addEventListener('submit', function (event) {
    event.preventDefault();
    submitAuth(authMode);
  });

  switchButton.addEventListener('click', function () {
    setAuthMode('login');
    emailInput.focus();
  });

  signupButton.addEventListener('click', function () {
    if (authMode !== 'signup') {
      setAuthMode('signup');
      (emailInput.value.trim() ? usernameInput : emailInput).focus();
      return;
    }
    submitAuth('signup');
  });

  [emailInput, usernameInput, passwordInput, repeatInput].forEach(function (input) {
    input.addEventListener('input', function () {
      if (input.getAttribute('aria-invalid') === 'true') fieldError(input, '');
      setFormError('');
    });
  });

  logoutButton.addEventListener('click', function () {
    logoutButton.disabled = true;
    ADM.auth.logout().then(function () {
      logoutButton.disabled = false;
      emailInput.focus();
      toast('Logged out. New questions will be saved on this device only.', 'info');
    });
  });

  ADM.auth.onChange(applyAccount);

  /* -------------------------------------------------------- notifications */

  var headerLeft = $('#header-left');
  var notificationCenter = $('#notification-center');
  var notificationBell = $('#notification-bell');
  var notificationCount = $('#notification-count');
  var notificationPanel = $('#notification-panel');
  var notificationList = $('#notification-list');
  var notificationReadAll = $('#notification-read-all');
  var notifications = [];
  var notificationsLoaded = false;
  var notificationsLoading = false;
  var notificationKnown = null;
  var notificationPanelOpen = false;

  function syncNotificationCenterVisibility(signedIn) {
    if (notificationCenter) notificationCenter.hidden = !signedIn;
    if (headerLeft) headerLeft.classList.toggle('is-signed-out', !signedIn);
  }

  function formatNotificationTime(value) {
    var date = new Date(value);
    if (isNaN(date.getTime())) return '';
    return date.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function notificationUnreadCount() {
    return notifications.filter(function (item) { return !item.read; }).length;
  }

  function renderNotificationBadge() {
    var signedIn = Boolean(ADM.auth.getUser());
    var count = signedIn ? notificationUnreadCount() : 0;
    if (notificationCount) {
      notificationCount.hidden = count <= 0;
      notificationCount.textContent = count > 9 ? '9+' : String(count);
    }
    if (notificationBell) {
      var label = count > 0 ? 'Notifications (' + count + ' unread)' : 'Notifications';
      notificationBell.title = label;
      notificationBell.setAttribute('aria-label', label);
    }
  }

  function notificationHasDetails(item) {
    var details = item && item.details;
    return Boolean(details && typeof details === 'object' && Object.keys(details).length);
  }

  function renderNotifications(message) {
    renderNotificationBadge();
    if (!notificationList) return;
    if (!ADM.auth.getUser()) {
      if (notificationReadAll) notificationReadAll.hidden = true;
      notificationList.innerHTML = '';
      return;
    }
    if (message) {
      if (notificationReadAll) notificationReadAll.hidden = true;
      notificationList.innerHTML = '<p class="notification-empty">' + escapeHtml(message) + '</p>';
      return;
    }
    if (!notifications.length) {
      if (notificationReadAll) notificationReadAll.hidden = true;
      notificationList.innerHTML = '<p class="notification-empty">No notifications yet.</p>';
      return;
    }
    if (notificationReadAll) notificationReadAll.hidden = notificationUnreadCount() === 0;
    notificationList.innerHTML = notifications.map(function (item) {
      var unread = !item.read;
      var when = formatNotificationTime(item.createdAt);
      return (
        '<article class="notification-item' + (unread ? ' unread' : '') + '" data-notification-id="' + escapeHtml(item.id) + '">' +
          '<div class="notification-item-head">' +
            '<span class="notification-dot" aria-hidden="true"></span>' +
            '<strong>' + escapeHtml(item.title) + '</strong>' +
            (when ? '<time datetime="' + escapeHtml(item.createdAt) + '">' + escapeHtml(when) + '</time>' : '') +
          '</div>' +
          '<p class="notification-body">' + escapeHtml(item.body) + '</p>' +
          (notificationHasDetails(item)
            ? '<div class="notification-actions">' +
                '<button class="btn primary small" type="button" data-notification-view="' + escapeHtml(item.id) + '">Check details</button>' +
              '</div>'
            : '<div class="notification-actions">' +
                '<button class="notification-delete" type="button" data-notification-delete="' + escapeHtml(item.id) + '" aria-label="Delete notification" title="Delete notification">' +
                  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
                    '<path d="M4 7h16M9 7V5h6v2M7 7l1 12h8l1-12M10 11v5M14 11v5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
                  '</svg>' +
                '</button>' +
              '</div>') +
        '</article>'
      );
    }).join('');
  }

  function setNotificationPanel(open) {
    if (!notificationPanel || !notificationBell) return;
    notificationPanelOpen = Boolean(open);
    notificationPanel.hidden = !notificationPanelOpen;
    notificationBell.setAttribute('aria-expanded', notificationPanelOpen ? 'true' : 'false');
    if (notificationPanelOpen) loadNotifications({ showLoading: true, announce: false });
  }

  function loadNotifications(options) {
    var opts = options || {};
    if (!ADM.auth.getUser()) {
      notifications = [];
      notificationsLoaded = false;
      notificationKnown = null;
      renderNotifications();
      return Promise.resolve();
    }
    if (notificationsLoading) return Promise.resolve();
    notificationsLoading = true;
    if (opts.showLoading && !notificationsLoaded) renderNotifications('Loading notifications…');
    return ADM.auth.listNotifications().then(function (payload) {
      notificationsLoading = false;
      if (!ADM.auth.getUser()) return;
      notifications = payload.notifications || [];
      notificationsLoaded = true;
      var unread = notifications.filter(function (item) { return !item.read; });
      if (notificationKnown && opts.announce !== false) {
        var fresh = unread.filter(function (item) { return !notificationKnown[item.id]; });
        if (fresh.length) {
          toast(
            fresh.length === 1 ? 'New notification: ' + fresh[0].title : 'You have ' + fresh.length + ' new notifications.',
            'info'
          );
          if (notificationBell) {
            notificationBell.classList.remove('has-alert');
            void notificationBell.offsetWidth;
            notificationBell.classList.add('has-alert');
          }
        }
      }
      var known = {};
      notifications.forEach(function (item) { known[item.id] = true; });
      notificationKnown = known;
      renderNotifications();
    }).catch(function (err) {
      notificationsLoading = false;
      if (opts.showLoading) {
        renderNotifications(
          err && err.code === 'offline'
            ? 'Notifications are unavailable right now.'
            : 'Could not load notifications.'
        );
      }
    });
  }

  function setNotificationReadState(predicate) {
    var changed = false;
    notifications = notifications.map(function (item) {
      if (!item.read && predicate(item)) {
        changed = true;
        return {
          id: item.id,
          kind: item.kind,
          title: item.title,
          body: item.body,
          details: item.details,
          read: true,
          createdAt: item.createdAt
        };
      }
      return item;
    });
    return changed;
  }

  function markAllNotificationsRead() {
    if (!ADM.auth.getUser()) return;
    if (!setNotificationReadState(function () { return true; })) return;
    renderNotifications();
    ADM.auth.markAllNotificationsRead().catch(function () {
      loadNotifications({ announce: false });
    });
  }

  function deleteNotification(id) {
    var before = notifications.length;
    notifications = notifications.filter(function (item) { return item.id !== id; });
    if (notifications.length === before) return;
    renderNotifications();
    ADM.auth.deleteNotification(id).catch(function () {
      loadNotifications({ announce: false });
    });
  }

  function scrollToClubCard(clubId) {
    loadClubs().then(function () {
      var card = $$('.club-card').filter(function (el) {
        return el.getAttribute('data-club-id') === clubId;
      })[0];
      if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  function openClubReviewPanel(clubId) {
    var club = clubById(clubId);
    if (club) {
      openClubSettings(club, 'members');
      return;
    }
    loadClubs().then(function () {
      var fresh = clubById(clubId);
      if (!fresh) {
        toast('That club is no longer available.', 'info');
        return;
      }
      openClubSettings(fresh, 'members');
    });
  }

  // `details` is supplied by the notification itself, so other features can
  // plug in their own destinations without changing the notification center.
  function openNotificationDetails(item) {
    var details = item && item.details;
    if (!details || typeof details !== 'object') return;
    if (details.type === 'club_review' && details.clubId) {
      activateTab('clubs');
      openClubReviewPanel(details.clubId);
      return;
    }
    if (details.type === 'club' && details.clubId) {
      activateTab('clubs');
      scrollToClubCard(details.clubId);
      return;
    }
    if (typeof details.href === 'string' && details.href) {
      if (details.href.charAt(0) === '#') {
        var tab = details.href.slice(1);
        if (isViewName(tab)) activateTab(tab);
      } else {
        location.href = details.href;
      }
      return;
    }
    if (typeof details.tab === 'string' && isViewName(details.tab)) activateTab(details.tab);
  }

  function openNotification(item) {
    if (!item || !notificationHasDetails(item)) return;
    setNotificationPanel(false);
    deleteNotification(item.id);
    openNotificationDetails(item);
  }

  if (notificationBell) {
    notificationBell.addEventListener('click', function (event) {
      event.stopPropagation();
      setNotificationPanel(!notificationPanelOpen);
    });
  }

  if (notificationPanel) {
    notificationPanel.addEventListener('click', function (event) {
      event.stopPropagation();
    });
  }

  if (notificationList) {
    notificationList.addEventListener('click', function (event) {
      var deleteButton = event.target.closest('[data-notification-delete]');
      if (deleteButton) {
        deleteNotification(deleteButton.dataset.notificationDelete);
        return;
      }
      var viewButton = event.target.closest('[data-notification-view]');
      if (!viewButton) return;
      var id = viewButton.dataset.notificationView;
      var item = notifications.filter(function (entry) { return entry.id === id; })[0];
      if (item) openNotification(item);
    });
  }

  if (notificationReadAll) {
    notificationReadAll.addEventListener('click', markAllNotificationsRead);
  }

  document.addEventListener('click', function () {
    if (notificationPanelOpen) setNotificationPanel(false);
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && notificationPanelOpen) setNotificationPanel(false);
  });

  window.addEventListener('focus', function () {
    if (ADM.auth.getUser()) loadNotifications();
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && ADM.auth.getUser()) loadNotifications();
  });

  setInterval(function () {
    if (ADM.auth.getUser()) loadNotifications();
  }, 15000);

  /* ------------------------------------------------------------ data views */

  var clubsGrid = $('#clubs-grid');
  var clubInvitePanel = $('#club-invite-panel');
  var clubInviteBox = $('#club-invite-box');
  var clubInviteLinkInput = $('#club-invite-link');
  var clubInviteCopyButton = $('#club-invite-copy');
  var clubLocationBox = $('#club-location');
  var clubLocationText = $('#club-location-text');
  var clubLocateButton = $('#club-locate');
  var createClubButton = $('#open-create-club');
  var clubModal = $('#club-modal');
  var clubModalTitle = $('#club-modal-title');
  var clubModalLead = $('#club-modal-lead');
  var clubModalTabs = $('#club-modal-tabs');
  var clubTabs = $$('.settings-tab[data-club-tab]', clubModal);
  var clubDetailsPanel = $('#club-panel-details');
  var clubMembersPanel = $('#club-panel-members');
  var clubDetailsReadonly = $('#club-details-readonly');
  var clubMembersReadonlyHint = $('#club-members-readonly-hint');
  var clubMembersBody = $('#club-members-body');
  var clubCancelButton = $('#club-cancel');
  var clubForm = $('#club-form');
  var clubNameInput = $('#club-name');
  var clubCityRow = $('#club-city-row');
  var clubCityInput = $('#club-city');
  var clubCityStatus = $('#club-city-status');
  var clubLevelInput = $('#club-level');
  var clubScheduleInput = $('#club-schedule');
  var clubPlaceInput = $('#club-place');
  var clubPlaceLabel = $('#club-place-label');
  var clubBlurbInput = $('#club-blurb');
  var clubFormError = $('#club-form-error');
  var clubSubmitButton = $('#club-submit');
  var clubDeleteModal = $('#club-delete-modal');
  var clubDeleteTarget = $('#club-delete-target');
  var confirmClubDeleteButton = $('#confirm-club-delete');
  var remoteClubs = [];
  var clubLocation = { status: 'idle', city: '', cityEn: '', message: '' };
  var clubGeoRun = 0;
  var clubCityLookupRun = 0;
  var clubBusy = false;
  var editingClubId = null;
  var clubModalMode = 'create';
  var clubSettingsClubId = null;
  var clubSettingsTab = 'details';
  var clubFormReadonly = false;
  var clubMembersPayload = null;
  var clubMembersBusy = false;
  var pendingClubDelete = null;
  // Set when the page is opened from a private club's invite link.
  var clubInvite = { id: '', token: '', club: null, invited: false, busy: false };
  var newsList = $('#news-list');
  var newsAddButton = $('#open-add-news');
  var newsModal = $('#news-modal');
  var newsForm = $('#news-form');
  var newsTitleInput = $('#news-title');
  var newsDateInput = $('#news-date');
  var newsBodyInput = $('#news-body');
  var newsFormError = $('#news-form-error');
  var newsSubmit = $('#news-submit');
  var remoteNews = [];
  var newsLoadRun = 0;
  var newsBusy = false;
  var expandedNews = {};
  var servicesGrid = $('#services-grid');
  var soulForm = $('#soul-form');
  var soulModal = $('#soul-modal');
  var soulModalTitle = $('#soul-modal-title');
  var soulModalLead = $('#soul-modal-lead');
  var soulOpenButton = $('#open-soul-entry');
  var soulSearchForm = $('#soul-search');
  var soulSearchInput = $('#soul-search-input');
  var soulEntryTitle = $('#soul-entry-title');
  var soulEntryContent = $('#soul-entry-content');
  var soulFormError = $('#soul-form-error');
  var soulSubmit = $('#soul-submit');
  var soulList = $('#soul-list');
  var soulEmpty = $('#soul-empty');
  var soulDeleteModal = $('#soul-delete-modal');
  var soulDeleteTarget = $('#soul-delete-target');
  var confirmSoulDeleteButton = $('#confirm-soul-delete');
  var soulEntries = [];
  var soulLoadRun = 0;
  var soulBusy = false;
  var soulQuery = '';
  var editingSoulEntryId = null;
  var pendingSoulDelete = null;
  var guidelinesTitle = $('#guidelines-title');
  var guidelinesLead = $('#guidelines-lead');
  var guidelinesBody = $('#guidelines-body');

  var serviceIcons = {
    book: '<path d="M4 5.5c2.5-.8 5.5-.6 8 1 2.5-1.6 5.5-1.8 8-1V19c-2.5-.8-5.5-.6-8 1-2.5-1.6-5.5-1.8-8-1z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 6.5V20" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 9h8M8 12h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'
  };

  function allClubs() {
    var seen = {};
    remoteClubs.forEach(function (club) { seen[club.id] = true; });
    var fallback = (ADM.clubs || []).filter(function (club) { return !seen[club.id]; });
    return remoteClubs.concat(fallback);
  }

  function cleanCityName(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function normalizeCityName(value) {
    var text = cleanCityName(value);
    try {
      text = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    } catch (err) {
      /* String.normalize is unavailable in very old browsers */
    }
    text = text.toLowerCase().replace(/^city of\s+/, '');
    try {
      text = text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    } catch (err) {
      text = text.replace(/[^a-z0-9]+/g, ' ').trim();
    }
    return text
      .replace(/\s+/g, ' ')
      .replace(/\s+(city|municipality)$/, '')
      .replace(/市$/, '');
  }

  function locationCityKeys() {
    if (clubLocation.status !== 'ready') return [];
    var keys = [];
    [clubLocation.city, clubLocation.cityEn].forEach(function (name) {
      var key = normalizeCityName(name);
      if (key && keys.indexOf(key) === -1) keys.push(key);
    });
    return keys;
  }

  function clubIsNearby(club) {
    if (!club || club.mode === 'online') return false;
    var key = normalizeCityName(cleanCityName(club.city));
    return Boolean(key) && locationCityKeys().indexOf(key) !== -1;
  }

  function orderedClubs() {
    var keys = locationCityKeys();
    function membershipRank(club) {
      if (club.mine || club.myRole === 'owner') return 0;
      if (club.myStatus === 'active') return 1;
      return 2;
    }
    function locationRank(club) {
      if (keys.length) {
        if (club.mode !== 'online') {
          var key = normalizeCityName(cleanCityName(club.city));
          if (key && keys.indexOf(key) !== -1) return 0;
        }
        return club.mode === 'online' ? 1 : 2;
      }
      return club.mode === 'online' ? 0 : 1;
    }
    return allClubs()
      .map(function (club, index) { return { club: club, index: index }; })
      .sort(function (a, b) {
        return (
          membershipRank(a.club) - membershipRank(b.club) ||
          locationRank(a.club) - locationRank(b.club) ||
          a.index - b.index
        );
      })
      .map(function (entry) { return entry.club; });
  }

  function clubWhere(club) {
    if (club.mode === 'online') return club.place || 'Online';
    return [cleanCityName(club.city), club.place].filter(Boolean).join(' · ');
  }

  function renderClubLocation() {
    if (clubLocationText) {
      if (clubLocation.status === 'loading') {
        clubLocationText.textContent = 'Checking your location to put clubs in your city first…';
      } else if (clubLocation.status === 'ready' && clubLocation.city) {
        clubLocationText.innerHTML = 'Using your location: <strong>' + escapeHtml(clubLocation.city) + '</strong> — clubs in your city are shown first.';
      } else if (clubLocation.status === 'unavailable') {
        clubLocationText.textContent = (clubLocation.message ? clubLocation.message + ' ' : '') + 'Online clubs are shown first.';
      } else {
        clubLocationText.textContent = 'Use your location to see clubs in your city first. Without it, online clubs come first.';
      }
    }
    if (clubLocationBox) {
      clubLocationBox.classList.toggle('is-ready', clubLocation.status === 'ready');
      clubLocationBox.classList.toggle('is-unavailable', clubLocation.status === 'unavailable');
    }
    if (clubLocateButton) {
      clubLocateButton.disabled = clubLocation.status === 'loading';
      clubLocateButton.textContent = clubLocation.status === 'loading'
        ? 'Locating…'
        : clubLocation.status === 'ready'
          ? 'Update location'
          : clubLocation.status === 'unavailable'
            ? 'Try again'
            : 'Use my location';
    }
  }

  function renderClubs() {
    if (!clubsGrid) return;
    clubsGrid.innerHTML = orderedClubs().map(function (club) {
      var online = club.mode === 'online';
      var nearby = clubIsNearby(club);
      var cityLabel = cleanCityName(club.city);
      var isOwner = Boolean(club.mine || club.myRole === 'owner');
      var isJoined = !isOwner && club.myStatus === 'active';
      var isPending = club.myStatus === 'pending';
      var memberCount = Number(club.memberCount) || 0;
      var pendingCount = Number(club.pendingCount) || 0;
      var badges = [];
      if (online) {
        badges.push('<span class="badge online">Online</span>');
      } else if (nearby) {
        badges.push('<span class="badge near">Near you · ' + escapeHtml(cityLabel) + '</span>');
      } else {
        badges.push('<span class="badge">' + escapeHtml(cityLabel || 'In person') + '</span>');
      }
      if (club.visibility === 'private') badges.push('<span class="badge private">Private</span>');
      if (isOwner) badges.push('<span class="badge yours">Your club</span>');
      if (isJoined) {
        badges.push('<span class="badge joined">Joined</span>');
        if (club.myRole === 'moderator') badges.push('<span class="badge role-mod">Moderator</span>');
      } else if (isPending) {
        badges.push('<span class="badge pending">Request pending</span>');
      }
      badges.push('<span class="badge plain">' + escapeHtml(club.level || 'All levels') + '</span>');

      var actions = '';
      if (isOwner) {
        actions =
          '<button class="btn primary small" type="button" data-open-club-settings="' + escapeHtml(club.id) + '">Club settings</button>' +
          '<button class="btn ghost small danger" type="button" data-delete-club="' + escapeHtml(club.id) + '">Delete club</button>';
      } else if (isJoined) {
        actions =
          '<button class="btn primary small" type="button" data-open-club-settings="' + escapeHtml(club.id) + '">Club settings</button>' +
          '<button class="btn ghost small" type="button" data-leave-club="' + escapeHtml(club.id) + '">Leave club</button>';
      } else if (isPending) {
        actions =
          '<button class="btn primary small" type="button" disabled>Request pending</button>' +
          '<button class="btn ghost small danger" type="button" data-leave-club="' + escapeHtml(club.id) + '">Cancel request</button>';
      } else {
        actions = '<button class="btn primary small" type="button" data-join="' + escapeHtml(club.id) + '">Join this club</button>';
      }

      return (
        '<article class="item club-card' + (nearby ? ' is-nearby' : '') + (isOwner ? ' is-mine' : '') + (isJoined ? ' is-joined' : '') + '" data-club-id="' + escapeHtml(club.id) + '">' +
          '<div class="club-badges">' + badges.join('') + '</div>' +
          '<h3>' + escapeHtml(club.name) + '</h3>' +
          (club.author ? '<p class="item-meta club-host">Hosted by ' + (club.authorRole ? userNameHtml(club.author, club.authorRole) : escapeHtml(club.author)) + '</p>' : '') +
          '<dl class="meta">' +
            '<div><dt>When</dt><dd>' + escapeHtml(club.schedule || 'Flexible') + '</dd></div>' +
            '<div><dt>Where</dt><dd>' + escapeHtml(clubWhere(club)) + '</dd></div>' +
            '<div><dt>Members</dt><dd>' + memberCount + (pendingCount ? ' · ' + pendingCount + ' pending' : '') + '</dd></div>' +
          '</dl>' +
          (club.blurb ? '<p class="club-blurb">' + escapeHtml(club.blurb) + '</p>' : '') +
          '<div class="club-actions">' + actions + '</div>' +
        '</article>'
      );
    }).join('');
    renderClubLocation();
  }

  function applyClubPayload(club) {
    if (!club || !club.id) return;
    var found = false;
    remoteClubs = remoteClubs.map(function (item) {
      if (item.id === club.id) {
        found = true;
        return club;
      }
      return item;
    });
    if (!found) remoteClubs.unshift(club);
    renderClubs();
    renderHome();
  }

  function loadClubs() {
    return ADM.auth.listClubs().then(function (clubs) {
      remoteClubs = Array.isArray(clubs) ? clubs : [];
      renderClubs();
      renderHome();
    }).catch(function (err) {
      if (err && err.code === 'offline') return;
      toast('Could not load community clubs. Try again in a moment.', 'error');
    });
  }

  function renderClubInvitePanel() {
    if (!clubInvitePanel) return;
    var club = clubInvite.club;
    if (!club) {
      clubInvitePanel.hidden = true;
      clubInvitePanel.innerHTML = '';
      return;
    }
    var isOwner = Boolean(club.mine || club.myRole === 'owner');
    var isMember = !isOwner && club.myStatus === 'active';
    var isPending = !isOwner && club.myStatus === 'pending';
    var signedIn = Boolean(ADM.auth.getUser());
    var html =
      '<div class="club-invite-panel-head">' +
        '<span class="badge private">Private club</span>' +
        '<h3>' + escapeHtml(club.name) + '</h3>' +
      '</div>' +
      (club.author ? '<p class="club-host">Hosted by ' + (club.authorRole ? userNameHtml(club.author, club.authorRole) : escapeHtml(club.author)) + '</p>' : '') +
      '<dl class="meta">' +
        '<div><dt>When</dt><dd>' + escapeHtml(club.schedule || 'Flexible') + '</dd></div>' +
        '<div><dt>Where</dt><dd>' + escapeHtml(clubWhere(club)) + '</dd></div>' +
        '<div><dt>Members</dt><dd>' + (Number(club.memberCount) || 0) + '</dd></div>' +
      '</dl>' +
      (club.blurb ? '<p class="club-blurb">' + escapeHtml(club.blurb) + '</p>' : '');
    if (isOwner) {
      html +=
        '<div class="club-actions">' +
          '<button class="btn primary small" type="button" data-invite-settings="' + escapeHtml(club.id) + '">Club settings</button>' +
        '</div>';
    } else if (isMember) {
      html += '<p class="form-hint">You are already a member of this club — it is listed below.</p>';
    } else if (isPending) {
      html += '<p class="form-hint">Your join request is waiting for approval.</p>';
    } else {
      html +=
        '<div class="club-actions">' +
          '<button class="btn primary small" type="button" data-invite-join="' + escapeHtml(club.id) + '">' +
            (signedIn ? 'Join this club' : 'Log in to join') +
          '</button>' +
        '</div>';
    }
    clubInvitePanel.innerHTML = html;
    clubInvitePanel.hidden = false;
  }

  function readClubInviteFromUrl() {
    var params;
    try {
      params = new URLSearchParams(location.search);
    } catch (err) {
      return false;
    }
    var id = String(params.get('club') || '').trim();
    var token = String(params.get('invite') || '').trim();
    if (!id || !token) return false;
    clubInvite.id = id;
    clubInvite.token = token;
    return true;
  }

  function loadClubInvite() {
    if (!clubInvite.id || !clubInvite.token) return;
    ADM.auth.getClub(clubInvite.id, clubInvite.token).then(function (payload) {
      if (!payload || !payload.club) return;
      clubInvite.club = payload.club;
      clubInvite.invited = Boolean(payload.invited);
      renderClubInvitePanel();
      activateTab('clubs', { updateHash: false });
    }).catch(function (err) {
      if (err && err.code === 'offline') return;
      if (err && err.code === 'club_not_found') {
        toast('That private club invite link is no longer valid.', 'error');
        return;
      }
      toast(err && err.message ? err.message : 'Could not open that club invite link.', 'error');
    });
  }

  function promptLogin(message) {
    toast(message, 'error');
    if (!emailInput) return;
    emailInput.focus();
    emailInput.scrollIntoView({ block: 'center', behavior: 'smooth' });
    emailInput.classList.remove('pulse');
    void emailInput.offsetWidth;
    emailInput.classList.add('pulse');
  }

  function applyClubLocationFailure(run, message) {
    if (run !== clubGeoRun) return;
    clubLocation = { status: 'unavailable', city: '', cityEn: '', message: message || '' };
    renderClubs();
  }

  function requestClubLocation() {
    if (clubLocation.status === 'loading') return;
    var run = ++clubGeoRun;
    clubLocation = { status: 'loading', city: '', cityEn: '', message: '' };
    renderClubs();

    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      applyClubLocationFailure(run, 'Location is not supported in this browser.');
      return;
    }

    navigator.geolocation.getCurrentPosition(function (position) {
      if (run !== clubGeoRun) return;
      var coords = position && position.coords;
      if (!coords) {
        applyClubLocationFailure(run, 'We could not get your location.');
        return;
      }
      ADM.auth.reverseGeocode(coords.latitude, coords.longitude).then(function (place) {
        if (run !== clubGeoRun) return;
        var rawCity = place && place.city ? String(place.city).trim() : '';
        var rawCityEn = place && place.cityEn ? String(place.cityEn).trim() : '';
        var city = cleanCityName(rawCityEn || rawCity);
        if (!city) {
          applyClubLocationFailure(run, 'We could not identify your city.');
          return;
        }
        clubLocation = {
          status: 'ready',
          city: city,
          cityEn: city,
          message: ''
        };
        renderClubs();
      }).catch(function () {
        applyClubLocationFailure(run, 'We could not identify your city.');
      });
    }, function (error) {
      if (run !== clubGeoRun) return;
      var reason = 'Location is not available.';
      if (error && error.code === 1) reason = 'Location permission was denied.';
      else if (error && error.code === 3) reason = 'The location request timed out.';
      applyClubLocationFailure(run, reason);
    }, { enableHighAccuracy: false, timeout: 9000, maximumAge: 10 * 60 * 1000 });
  }

  function ensureClubLocation() {
    if (clubLocation.status === 'idle') requestClubLocation();
  }

  function currentClubMode() {
    if (!clubForm) return 'in_person';
    var checked = clubForm.querySelector('input[name="club-mode"]:checked');
    return checked ? checked.value : 'in_person';
  }

  function currentClubVisibility() {
    if (!clubForm) return 'public';
    var checked = clubForm.querySelector('input[name="club-visibility"]:checked');
    return checked && checked.value === 'private' ? 'private' : 'public';
  }

  function setClubVisibility(value) {
    var wanted = value === 'private' ? 'private' : 'public';
    if (!clubForm) return;
    $$('input[name="club-visibility"]', clubForm).forEach(function (input) {
      input.checked = input.value === wanted;
    });
  }

  function buildClubInviteLink(club) {
    if (!club || !club.id || !club.inviteToken) return '';
    return location.origin + location.pathname +
      '?club=' + encodeURIComponent(club.id) +
      '&invite=' + encodeURIComponent(club.inviteToken) +
      '#clubs';
  }

  // Owners of a private club get the share link inside the settings dialog.
  // The box follows the currently selected Public / Private option so it shows
  // as soon as Private is chosen and disappears when Public is chosen.
  function syncClubInviteBox(club) {
    if (!clubInviteBox) return;
    var isOwner = Boolean(club && (club.mine || club.myRole === 'owner'));
    var link = isOwner && currentClubVisibility() === 'private' ? buildClubInviteLink(club) : '';
    clubInviteBox.hidden = !link;
    if (clubInviteLinkInput) clubInviteLinkInput.value = link;
    if (clubInviteCopyButton) clubInviteCopyButton.disabled = !link;
  }

  function setClubFormError(message) {
    if (!clubFormError) return;
    clubFormError.textContent = message || '';
    clubFormError.hidden = !message;
  }

  function setClubCityStatus(message, isError) {
    if (!clubCityStatus) return;
    clubCityStatus.textContent = message || '';
    clubCityStatus.hidden = !message;
    clubCityStatus.classList.toggle('is-error', Boolean(isError));
  }

  function lookupClubCityOnMap() {
    if (!clubCityInput || clubFormReadonly || currentClubMode() !== 'in_person') return Promise.resolve('');
    var raw = cleanCityName(clubCityInput.value);
    if (raw.length < 2) {
      setClubCityStatus('', false);
      return Promise.resolve('');
    }
    var run = ++clubCityLookupRun;
    setClubCityStatus('Looking up "' + raw + '" on the map…', false);
    return ADM.auth.resolveCity(raw).then(function (place) {
      if (run !== clubCityLookupRun) return '';
      var city = cleanCityName(place && place.city);
      if (!city) {
        setClubCityStatus('Could not find that city on the map. Check the spelling.', true);
        return '';
      }
      if (clubCityInput && cleanCityName(clubCityInput.value) === raw) {
        clubCityInput.value = city;
      }
      setClubCityStatus('Map city: ' + city, false);
      return city;
    }).catch(function (err) {
      if (run !== clubCityLookupRun) return '';
      if (err && err.code === 'city_not_found') {
        setClubCityStatus('Could not find that city on the map. Check the spelling.', true);
      } else if (err && err.code === 'offline') {
        setClubCityStatus('Could not reach the map service. Try again in a moment.', true);
      } else {
        setClubCityStatus(err && err.message ? err.message : 'Could not look up that city on the map.', true);
      }
      return '';
    });
  }

  function syncClubModeFields() {
    var online = currentClubMode() === 'online';
    if (clubCityRow) clubCityRow.hidden = online;
    if (clubCityInput) clubCityInput.disabled = online;
    if (online) {
      clubCityLookupRun += 1;
      setClubCityStatus('', false);
    }
    if (clubPlaceLabel) {
      clubPlaceLabel.innerHTML = online
        ? 'How to join online <span class="label-note">(optional)</span>'
        : 'Meeting point <span class="label-note">(optional)</span>';
    }
    if (clubPlaceInput) {
      clubPlaceInput.placeholder = online
        ? 'e.g. Zoom link or group chat name'
        : 'e.g. Riverside Park, north gate';
    }
  }

  function setClubFormReadonly(readonly) {
    clubFormReadonly = Boolean(readonly);
    if (clubForm) {
      $$('input, select, textarea', clubForm).forEach(function (el) {
        el.disabled = clubFormReadonly;
      });
      if (!clubFormReadonly) syncClubModeFields();
    }
    if (clubDetailsReadonly) clubDetailsReadonly.hidden = !clubFormReadonly;
    if (clubSubmitButton) clubSubmitButton.hidden = clubFormReadonly;
    if (clubCancelButton) clubCancelButton.textContent = clubFormReadonly ? 'Close' : 'Cancel';
  }

  function fillClubForm(club) {
    if (clubNameInput) clubNameInput.value = club.name || '';
    var mode = club.mode === 'online' ? 'online' : 'in_person';
    var radio = clubForm ? clubForm.querySelector('input[name="club-mode"][value="' + mode + '"]') : null;
    if (radio) radio.checked = true;
    setClubVisibility(club.visibility === 'private' ? 'private' : 'public');
    if (clubCityInput) clubCityInput.value = cleanCityName(club.city || '');
    clubCityLookupRun += 1;
    setClubCityStatus('', false);
    if (clubLevelInput) clubLevelInput.value = club.level || 'All levels';
    if (clubScheduleInput) clubScheduleInput.value = club.schedule || '';
    if (clubPlaceInput) clubPlaceInput.value = club.place || '';
    if (clubBlurbInput) clubBlurbInput.value = club.blurb || '';
    syncClubModeFields();
    syncClubInviteBox(club);
  }

  function resetClubForm() {
    if (!clubForm) return;
    clubForm.reset();
    clubBusy = false;
    editingClubId = null;
    clubModalMode = 'create';
    clubSettingsClubId = null;
    clubSettingsTab = 'details';
    clubMembersPayload = null;
    clubMembersBusy = false;
    if (clubModalTitle) clubModalTitle.textContent = 'Create a club';
    if (clubModalLead) {
      clubModalLead.textContent = 'Any signed-in reader can start a club; it is listed straight away. Tell people which city you meet in, or make it fully online.';
    }
    if (clubModalTabs) clubModalTabs.hidden = true;
    if (clubDetailsPanel) clubDetailsPanel.hidden = false;
    if (clubMembersPanel) clubMembersPanel.hidden = true;
    if (clubMembersBody) clubMembersBody.innerHTML = '';
    if (clubMembersReadonlyHint) clubMembersReadonlyHint.hidden = true;
    if (clubSubmitButton) {
      clubSubmitButton.disabled = false;
      clubSubmitButton.textContent = 'Create club';
    }
    setClubFormReadonly(false);
    clubCityLookupRun += 1;
    setClubCityStatus('', false);
    if (clubCityInput) {
      clubCityInput.value = '';
      if (clubLocation.status === 'ready' && clubLocation.city) {
        clubCityInput.value = cleanCityName(clubLocation.city);
      }
    }
    syncClubModeFields();
    setClubVisibility('public');
    syncClubInviteBox(null);
    setClubFormError('');
  }

  function openCreateClub() {
    if (!ADM.auth.getUser()) {
      promptLogin('Log in first to create a club.');
      return;
    }
    resetClubForm();
    openModal(clubModal);
    if (clubNameInput) clubNameInput.focus();
  }

  function clubById(id) {
    return allClubs().filter(function (club) {
      return club.id === id;
    })[0] || null;
  }

  function setClubModalTab(name) {
    if (name !== 'details' && name !== 'members') name = 'details';
    clubSettingsTab = name;
    clubTabs.forEach(function (tab) {
      var active = tab.dataset.clubTab === name;
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    });
    if (clubDetailsPanel) clubDetailsPanel.hidden = name !== 'details';
    if (clubMembersPanel) clubMembersPanel.hidden = name !== 'members';
    if (name === 'members' && clubSettingsClubId) loadClubMembers(clubSettingsClubId);
  }

  function renderMembersPanel(payload) {
    if (!clubMembersBody || !payload) return;
    var canManage = Boolean(payload.canManage);
    if (clubMembersReadonlyHint) clubMembersReadonlyHint.hidden = canManage;
    var members = payload.members || [];
    var pending = payload.pending || [];
    var html = '';

    if (canManage) {
      html += '<section class="member-section">' +
        '<h3 class="member-section-title">Join requests <span class="count">' + pending.length + '</span></h3>';
      if (pending.length) {
        html += '<ul class="member-list">' + pending.map(function (request) {
          return '<li class="member-item">' +
            '<div class="member-who"><strong>' + userNameHtml(request.username, request.accountRole) + '</strong>' +
              '<span class="member-you">Requested ' + escapeHtml(formatDate(request.requestedAt, true)) + '</span></div>' +
            '<div class="member-actions">' +
              '<button class="btn primary small" type="button" data-approve-member="' + request.userId + '">Approve</button>' +
              '<button class="btn ghost small danger" type="button" data-reject-member="' + request.userId + '">Reject</button>' +
            '</div>' +
          '</li>';
        }).join('') + '</ul>';
      } else {
        html += '<p class="member-empty">No pending join requests.</p>';
      }
      html += '</section>';
    }

    html += '<section class="member-section">' +
      '<h3 class="member-section-title">Members <span class="count">' + members.length + '</span></h3>';
    if (members.length) {
      html += '<ul class="member-list">' + members.map(function (member) {
        var role = member.role === 'owner' || member.role === 'moderator' ? member.role : 'member';
        var roleLabel = role === 'owner' ? 'Owner' : role === 'moderator' ? 'Moderator' : 'Member';
        var controls = '';
        if (canManage && role !== 'owner' && !member.isSelf) {
          controls =
            '<div class="member-actions">' +
              '<select class="member-role-select" data-member-role="' + member.userId + '" data-previous-role="' + role + '" aria-label="Role for ' + escapeHtml(member.username) + '">' +
                '<option value="member"' + (role === 'member' ? ' selected' : '') + '>Member</option>' +
                '<option value="moderator"' + (role === 'moderator' ? ' selected' : '') + '>Moderator</option>' +
              '</select>' +
              '<button class="btn ghost small danger" type="button" data-remove-member="' + member.userId + '" data-member-name="' + escapeHtml(member.username) + '">Remove</button>' +
            '</div>';
        }
        return '<li class="member-item">' +
          '<div class="member-who"><strong>' + userNameHtml(member.username, member.accountRole) + '</strong>' +
            (member.isSelf ? '<span class="member-you">(you)</span>' : '') +
            '<span class="member-role ' + role + '">' + roleLabel + '</span></div>' +
          controls +
        '</li>';
      }).join('') + '</ul>';
    } else {
      html += '<p class="member-empty">No members yet.</p>';
    }
    html += '</section>';

    clubMembersBody.innerHTML = html;
  }

  function handleMembersPayload(payload) {
    if (!payload) return;
    clubMembersPayload = payload;
    if (payload.club) applyClubPayload(payload.club);
    renderMembersPanel(payload);
  }

  function loadClubMembers(clubId) {
    if (!clubMembersBody) return;
    clubMembersBusy = false;
    clubMembersBody.innerHTML = '<p class="member-empty">Loading members…</p>';
    ADM.auth.listClubMembers(clubId).then(function (payload) {
      if (clubSettingsClubId !== clubId) return;
      handleMembersPayload(payload);
    }).catch(function (err) {
      if (clubSettingsClubId !== clubId) return;
      if (err && err.code === 'club_not_found') {
        closeModal(clubModal);
        toast('That club no longer exists.', 'info');
        loadClubs();
        return;
      }
      clubMembersBody.innerHTML =
        '<p class="form-error">' +
          escapeHtml(err && err.message ? err.message : 'Could not load club members.') +
        '</p>';
    });
  }

  function runMemberAction(promise, successMessage) {
    if (clubMembersBusy || !clubSettingsClubId) return;
    var clubId = clubSettingsClubId;
    clubMembersBusy = true;
    if (clubMembersBody) {
      $$('button, select', clubMembersBody).forEach(function (el) { el.disabled = true; });
    }
    promise.then(function (payload) {
      clubMembersBusy = false;
      if (clubSettingsClubId !== clubId) return;
      if (payload) handleMembersPayload(payload);
      toast(successMessage, 'success');
      loadNotifications({ announce: false });
    }).catch(function (err) {
      clubMembersBusy = false;
      if (clubSettingsClubId !== clubId) return;
      if (err && err.code === 'invalid_session') {
        toast('Your session expired — log in again to manage members.', 'error');
      } else {
        toast(err && err.message ? err.message : 'Could not update members. Try again.', 'error');
      }
      loadClubMembers(clubId);
    });
  }

  function openClubSettings(club, preferredTab) {
    if (!club || !clubModal) return;
    var user = ADM.auth.getUser();
    var isOwner = Boolean(club.mine || club.myRole === 'owner');
    var isMember = Boolean(club.myStatus === 'active');
    if (!user) {
      promptLogin('Log in and join this club to view its members.');
      return;
    }
    if (!isOwner && !isMember) {
      toast('Only club members can view this club\'s members.', 'error');
      return;
    }
    var canManage = Boolean(club.canManage && user);

    resetClubForm();
    clubSettingsClubId = club.id;
    clubModalMode = 'settings';
    fillClubForm(club);
    editingClubId = isOwner ? club.id : null;
    if (clubModalTabs) clubModalTabs.hidden = false;
    if (clubModalTitle) clubModalTitle.textContent = 'Club settings';
    if (clubModalLead) {
      clubModalLead.textContent = isOwner
        ? 'Edit this club\'s details and manage join requests and member roles.'
        : canManage
          ? 'Review this club\'s details and manage join requests and member roles.'
          : 'View this club\'s details and members. Only the club owner and moderators can manage it.';
    }
    setClubFormReadonly(!isOwner);
    if (clubSubmitButton) clubSubmitButton.textContent = isOwner ? 'Save changes' : '';
    setClubModalTab(preferredTab === 'members' || !isOwner ? 'members' : 'details');
    openModal(clubModal);
  }

  function openClubDeleteConfirm(club) {
    if (!club || !club.mine || !clubDeleteModal) return;
    if (!ADM.auth.getUser()) {
      promptLogin('Log in first to manage your clubs.');
      return;
    }
    pendingClubDelete = club;
    if (clubDeleteTarget) {
      clubDeleteTarget.textContent = club.name || '';
      clubDeleteTarget.hidden = !club.name;
    }
    if (confirmClubDeleteButton) {
      confirmClubDeleteButton.disabled = false;
      confirmClubDeleteButton.textContent = 'Delete club';
    }
    openModal(clubDeleteModal);
  }

  function normalizeNewsArticle(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var title = String(raw.title == null ? '' : raw.title).trim();
    var body = String(raw.body == null ? '' : raw.body).replace(/\r\n?/g, '\n').trim();
    if (!title || !body) return null;
    return {
      id: raw.id ? String(raw.id) : fallbackId,
      date: raw.date ? String(raw.date) : '',
      title: title,
      body: body,
      createdAt: raw.createdAt ? String(raw.createdAt) : ''
    };
  }

  function newsTimeValue(item) {
    var parsed = new Date(item.createdAt || item.date || '').getTime();
    return isNaN(parsed) ? 0 : parsed;
  }

  function allNews() {
    var items = [];
    var seen = {};
    remoteNews.forEach(function (item) {
      if (!item || seen[item.id]) return;
      seen[item.id] = true;
      items.push(item);
    });
    (ADM.news || []).forEach(function (raw, index) {
      var item = normalizeNewsArticle(raw, 'seed-news-' + index);
      if (!item || seen[item.id]) return;
      seen[item.id] = true;
      items.push(item);
    });
    items.sort(function (left, right) {
      var leftDate = String(left.date || '');
      var rightDate = String(right.date || '');
      if (leftDate !== rightDate) return leftDate < rightDate ? 1 : -1;
      return newsTimeValue(right) - newsTimeValue(left);
    });
    return items;
  }

  function newsArticleHtml(item) {
    var expanded = Boolean(expandedNews[item.id]);
    return (
      '<li class="news-item" data-news-id="' + escapeHtml(item.id) + '">' +
        '<time datetime="' + escapeHtml(item.date) + '">' + escapeHtml(formatDate(item.date, true)) + '</time>' +
        '<h3>' + escapeHtml(item.title) + '</h3>' +
        '<p class="news-body' + (expanded ? '' : ' is-collapsed') + '">' + escapeHtml(item.body) + '</p>' +
        '<button class="btn ghost small news-toggle" type="button" data-news-toggle="' + escapeHtml(item.id) + '" aria-expanded="' + (expanded ? 'true' : 'false') + '" hidden>' + (expanded ? 'Show less' : 'Read more') + '</button>' +
      '</li>'
    );
  }

  function measureNewsBodyHeight(body) {
    var collapsed = body.classList.contains('is-collapsed');
    if (collapsed) body.classList.remove('is-collapsed');
    var height = body.scrollHeight;
    if (collapsed) body.classList.add('is-collapsed');
    return height;
  }

  function refreshNewsToggles(scope) {
    var root = scope || document;
    if (!root || !root.querySelectorAll) return;
    $$('.news-item', root).forEach(function (item) {
      var body = $('.news-body', item);
      var toggle = $('.news-toggle', item);
      if (!body || !toggle) return;
      if (!body.getClientRects().length) return;
      var style = window.getComputedStyle(body);
      var lineHeight = parseFloat(style.lineHeight);
      if (!isFinite(lineHeight) || lineHeight <= 0) {
        lineHeight = parseFloat(style.fontSize) * 1.65 || 22;
      }
      var fullHeight = measureNewsBodyHeight(body);
      var id = item.getAttribute('data-news-id') || '';
      var expanded = Boolean(expandedNews[id]);
      var overflows = fullHeight > lineHeight * 15 + 1;
      if (!overflows) {
        if (id) delete expandedNews[id];
        body.classList.remove('is-collapsed');
        toggle.hidden = true;
        toggle.textContent = 'Read more';
        toggle.setAttribute('aria-expanded', 'false');
        return;
      }
      body.classList.toggle('is-collapsed', !expanded);
      toggle.hidden = false;
      toggle.textContent = expanded ? 'Show less' : 'Read more';
      toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    });
  }

  function renderNews() {
    if (!newsList) return;
    newsList.innerHTML = allNews().map(newsArticleHtml).join('');
    refreshNewsToggles(newsList);
  }

  function loadNews() {
    if (!ADM.auth || typeof ADM.auth.listNews !== 'function') {
      renderNews();
      return;
    }
    newsLoadRun += 1;
    var run = newsLoadRun;
    ADM.auth.listNews().then(function (list) {
      if (run !== newsLoadRun) return;
      remoteNews = (Array.isArray(list) ? list : []).map(function (item, index) {
        return normalizeNewsArticle(item, 'remote-news-' + index);
      }).filter(Boolean);
      renderNews();
      renderHome();
    }).catch(function () {
      if (run !== newsLoadRun) return;
      renderNews();
      renderHome();
    });
  }

  function setNewsError(message) {
    if (!newsFormError) return;
    newsFormError.textContent = message || '';
    newsFormError.hidden = !message;
  }

  function setNewsBusy(busy) {
    newsBusy = Boolean(busy);
    if (!newsSubmit) return;
    newsSubmit.disabled = newsBusy;
    newsSubmit.textContent = newsBusy ? 'Publishing…' : 'Publish news';
  }

  function todayDateValue() {
    var now = new Date();
    var month = String(now.getMonth() + 1).padStart(2, '0');
    var day = String(now.getDate()).padStart(2, '0');
    return now.getFullYear() + '-' + month + '-' + day;
  }

  function openNewsModal() {
    if (!canAddNews(ADM.auth.getUser())) {
      toast('Only administrators and the Owner can add news articles.', 'error');
      return;
    }
    if (newsForm) newsForm.reset();
    if (newsDateInput) newsDateInput.value = todayDateValue();
    setNewsError('');
    setNewsBusy(false);
    openModal(newsModal);
  }

  if (newsAddButton) {
    newsAddButton.addEventListener('click', openNewsModal);
  }

  if (newsForm) {
    newsForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (newsBusy) return;
      if (!canAddNews(ADM.auth.getUser())) {
        closeModal(newsModal);
        toast('Only administrators and the Owner can add news articles.', 'error');
        return;
      }
      var title = newsTitleInput ? newsTitleInput.value.trim() : '';
      var articleBody = newsBodyInput ? newsBodyInput.value.trim() : '';
      var date = newsDateInput ? newsDateInput.value.trim() : '';
      setNewsError('');
      if (!title) {
        setNewsError('Enter a title for the news article.');
        if (newsTitleInput) newsTitleInput.focus();
        return;
      }
      if (title.length > 200) {
        setNewsError('Keep the title to 200 characters or fewer.');
        if (newsTitleInput) newsTitleInput.focus();
        return;
      }
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        setNewsError('Choose a valid date for the article.');
        if (newsDateInput) newsDateInput.focus();
        return;
      }
      if (!articleBody) {
        setNewsError('Write the news article content.');
        if (newsBodyInput) newsBodyInput.focus();
        return;
      }
      if (articleBody.length > 12000) {
        setNewsError('Keep the article to 12000 characters or fewer.');
        if (newsBodyInput) newsBodyInput.focus();
        return;
      }

      setNewsBusy(true);
      ADM.auth.createNews({ title: title, body: articleBody, date: date }).then(function (article) {
        setNewsBusy(false);
        var normalized = normalizeNewsArticle(article, 'news-' + Date.now());
        if (normalized) {
          remoteNews = [normalized].concat(remoteNews.filter(function (item) {
            return item.id !== normalized.id;
          }));
        }
        closeModal(newsModal);
        renderNews();
        renderHome();
        toast('News article published.', 'success');
      }).catch(function (err) {
        setNewsBusy(false);
        if (err && err.code === 'invalid_session') {
          closeModal(newsModal);
          promptLogin('Your session expired — log in again to add news.');
          return;
        }
        if (err && err.code === 'forbidden') {
          closeModal(newsModal);
          toast(err.message || 'Only administrators and the Owner can add news articles.', 'error');
          return;
        }
        setNewsError(err && err.message ? err.message : 'Could not publish the article. Try again.');
      });
    });
  }

  document.addEventListener('click', function (event) {
    var toggle = event.target.closest('[data-news-toggle]');
    if (!toggle) return;
    var id = toggle.getAttribute('data-news-toggle');
    if (!id) return;
    if (expandedNews[id]) delete expandedNews[id];
    else expandedNews[id] = true;
    refreshNewsToggles();
  });

  function renderServices() {
    if (!servicesGrid) return;
    servicesGrid.innerHTML = ADM.services.map(function (service) {
      var icon = serviceIcons[service.icon] || serviceIcons.chat;
      var inner =
        '<span class="service-icon" aria-hidden="true"><svg viewBox="0 0 24 24">' + icon + '</svg></span>' +
        '<h3>' + escapeHtml(service.name) + '</h3>' +
        '<p class="item-meta">' + escapeHtml(service.meta) + '</p>' +
        '<p>' + escapeHtml(service.body) + '</p>';
      if (service.view === SOUL_VIEW) {
        return '<a class="item service service-link" href="#' + SOUL_VIEW + '">' + inner + '</a>';
      }
      return '<article class="item service">' + inner + '</article>';
    }).join('');
  }

  function currentSoulUser() {
    return ADM.auth && typeof ADM.auth.getUser === 'function' ? ADM.auth.getUser() : null;
  }

  function normalizeSoulEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var title = String(raw.title == null ? '' : raw.title).trim().slice(0, 120);
    var content = String(raw.content == null ? '' : raw.content).trim().slice(0, 4000);
    if (!title || !content) return null;
    return {
      id: raw.id ? String(raw.id) : '',
      title: title,
      content: content,
      author: raw.author ? String(raw.author) : '',
      authorRole: normalizeAccountRole(raw.authorRole),
      mine: Boolean(raw.mine),
      createdAt: raw.createdAt || new Date().toISOString()
    };
  }

  function soulEntryById(id) {
    return soulEntries.filter(function (entry) {
      return entry.id === id;
    })[0] || null;
  }

  function renderSoulEntries() {
    if (!soulList) return;
    var entries = soulEntries.slice().sort(function (left, right) {
      var leftTime = new Date(left.createdAt).getTime() || 0;
      var rightTime = new Date(right.createdAt).getTime() || 0;
      return rightTime - leftTime;
    });
    var query = soulQuery.trim().toLowerCase();
    var visible = query
      ? entries.filter(function (entry) {
          return entry.title.toLowerCase().indexOf(query) >= 0 ||
            entry.content.toLowerCase().indexOf(query) >= 0;
        })
      : entries;
    if (soulEmpty) {
      soulEmpty.hidden = visible.length > 0;
      soulEmpty.textContent = entries.length
        ? 'No entries match your search.'
        : 'No entries yet. Use Add entry to create the first one.';
    }
    soulList.innerHTML = visible.map(function (entry) {
      var metaHtml = entry.mine ? 'You' : userNameHtml(entry.author || 'Reader', entry.authorRole);
      var date = formatDate(entry.createdAt, true);
      if (date) metaHtml += ' · ' + escapeHtml(date);
      var actions = entry.mine
        ? '<div class="soul-entry-actions">' +
            '<button class="btn ghost small" type="button" data-edit-soul="' + escapeHtml(entry.id) + '">Edit</button>' +
            '<button class="btn ghost small danger" type="button" data-delete-soul="' + escapeHtml(entry.id) + '">Delete</button>' +
          '</div>'
        : '';
      return (
        '<li class="soul-entry">' +
          '<div class="soul-entry-head">' +
            '<h4 class="soul-entry-tag">' + escapeHtml(entry.title) + '</h4>' +
            '<span class="soul-entry-meta">' + metaHtml + '</span>' +
          '</div>' +
          '<p class="soul-entry-content">' + escapeHtml(entry.content) + '</p>' +
          actions +
        '</li>'
      );
    }).join('');
  }

  function setSoulError(message) {
    if (!soulFormError) return;
    soulFormError.textContent = message || '';
    soulFormError.hidden = !message;
  }

  function soulSubmitLabel() {
    return editingSoulEntryId ? 'Save changes' : 'Add entry';
  }

  function setSoulBusy(busy) {
    soulBusy = Boolean(busy);
    if (soulSubmit) {
      soulSubmit.disabled = soulBusy;
      soulSubmit.textContent = soulBusy
        ? (editingSoulEntryId ? 'Saving…' : 'Adding…')
        : soulSubmitLabel();
    }
  }

  function clearSoulForm() {
    if (!soulForm) return;
    soulForm.reset();
    setSoulError('');
  }

  function setSoulModalMode(entry) {
    editingSoulEntryId = entry ? entry.id : null;
    if (soulModalTitle) soulModalTitle.textContent = entry ? 'Edit entry' : 'Add an entry';
    if (soulModalLead) {
      soulModalLead.textContent = entry
        ? 'Update the tag or content for this entry.'
        : 'Add a tag and some content to share on the Soul cultivating page.';
    }
    if (soulSubmit) {
      soulSubmit.disabled = soulBusy;
      soulSubmit.textContent = soulBusy
        ? (entry ? 'Saving…' : 'Adding…')
        : (entry ? 'Save changes' : 'Add entry');
    }
  }

  function openSoulModal() {
    if (!currentSoulUser()) {
      promptLogin('Log in first to add an entry.');
      return;
    }
    setSoulModalMode(null);
    clearSoulForm();
    openModal(soulModal);
  }

  function openSoulEdit(entry) {
    if (!entry || !entry.mine) return;
    if (!currentSoulUser()) {
      promptLogin('Log in first to manage your entries.');
      return;
    }
    setSoulModalMode(entry);
    clearSoulForm();
    if (soulEntryTitle) soulEntryTitle.value = entry.title || '';
    if (soulEntryContent) soulEntryContent.value = entry.content || '';
    openModal(soulModal);
  }

  function openSoulDeleteConfirm(entry) {
    if (!entry || !entry.mine || !soulDeleteModal) return;
    if (!currentSoulUser()) {
      promptLogin('Log in first to manage your entries.');
      return;
    }
    pendingSoulDelete = entry;
    if (soulDeleteTarget) {
      soulDeleteTarget.textContent = entry.title || '';
      soulDeleteTarget.hidden = !entry.title;
    }
    if (confirmSoulDeleteButton) {
      confirmSoulDeleteButton.disabled = false;
      confirmSoulDeleteButton.textContent = 'Delete entry';
    }
    openModal(soulDeleteModal);
  }

  function resetSoulSearch() {
    soulQuery = '';
    if (soulSearchInput) soulSearchInput.value = '';
  }

  if (soulOpenButton) {
    soulOpenButton.addEventListener('click', openSoulModal);
  }

  if (soulSearchForm) {
    soulSearchForm.addEventListener('submit', function (event) {
      event.preventDefault();
    });
  }

  if (soulSearchInput) {
    soulSearchInput.addEventListener('input', function () {
      soulQuery = soulSearchInput.value;
      renderSoulEntries();
    });
  }

  if (soulList) {
    soulList.addEventListener('click', function (event) {
      var editButton = event.target.closest('[data-edit-soul]');
      if (editButton) {
        var editEntry = soulEntryById(editButton.getAttribute('data-edit-soul'));
        if (editEntry) openSoulEdit(editEntry);
        return;
      }
      var deleteButton = event.target.closest('[data-delete-soul]');
      if (deleteButton) {
        var deleteEntry = soulEntryById(deleteButton.getAttribute('data-delete-soul'));
        if (deleteEntry) openSoulDeleteConfirm(deleteEntry);
      }
    });
  }

  if (confirmSoulDeleteButton) {
    confirmSoulDeleteButton.addEventListener('click', function () {
      if (!pendingSoulDelete || confirmSoulDeleteButton.disabled) return;
      var entry = pendingSoulDelete;
      confirmSoulDeleteButton.disabled = true;
      confirmSoulDeleteButton.textContent = 'Deleting…';

      ADM.auth.deleteSoulEntry(entry.id).then(function () {
        pendingSoulDelete = null;
        soulEntries = soulEntries.filter(function (item) {
          return item.id !== entry.id;
        });
        renderSoulEntries();
        closeModal(soulDeleteModal);
        toast('Entry deleted.', 'success');
      }).catch(function (err) {
        confirmSoulDeleteButton.disabled = false;
        confirmSoulDeleteButton.textContent = 'Delete entry';
        if (err && err.code === 'invalid_session') {
          pendingSoulDelete = null;
          closeModal(soulDeleteModal);
          promptLogin('Your session expired — log in again to manage your entries.');
          return;
        }
        if (err && err.code === 'soul_entry_not_found') {
          pendingSoulDelete = null;
          soulEntries = soulEntries.filter(function (item) {
            return item.id !== entry.id;
          });
          renderSoulEntries();
          closeModal(soulDeleteModal);
          toast('That entry was already deleted.', 'info');
          return;
        }
        toast(err && err.message ? err.message : 'Could not delete the entry. Try again.', 'error');
      });
    });
  }

  function loadSoulEntries() {
    if (!ADM.auth || typeof ADM.auth.listSoulEntries !== 'function') {
      renderSoulEntries();
      return;
    }
    soulLoadRun += 1;
    var run = soulLoadRun;
    ADM.auth.listSoulEntries().then(function (list) {
      if (run !== soulLoadRun) return;
      soulEntries = (Array.isArray(list) ? list : []).map(normalizeSoulEntry).filter(Boolean);
      renderSoulEntries();
    }).catch(function () {
      if (run !== soulLoadRun) return;
      renderSoulEntries();
    });
  }

  function showSoulPage() {
    renderSoulEntries();
    loadSoulEntries();
  }

  if (soulForm) {
    soulForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (soulBusy) return;
      if (!currentSoulUser()) {
        closeModal(soulModal);
        promptLogin('Log in first to manage your entries.');
        return;
      }
      var title = soulEntryTitle ? soulEntryTitle.value.trim() : '';
      var content = soulEntryContent ? soulEntryContent.value.trim() : '';
      setSoulError('');
      if (!title) {
        setSoulError('Enter a tag for your entry.');
        if (soulEntryTitle) soulEntryTitle.focus();
        return;
      }
      if (title.length > 120) {
        setSoulError('Keep the tag to 120 characters or fewer.');
        if (soulEntryTitle) soulEntryTitle.focus();
        return;
      }
      if (!content) {
        setSoulError('Write some content for your entry.');
        if (soulEntryContent) soulEntryContent.focus();
        return;
      }
      if (content.length > 4000) {
        setSoulError('Keep the content to 4000 characters or fewer.');
        if (soulEntryContent) soulEntryContent.focus();
        return;
      }

      var editingId = editingSoulEntryId;
      setSoulBusy(true);
      var action = editingId
        ? ADM.auth.updateSoulEntry(editingId, { title: title, content: content })
        : ADM.auth.createSoulEntry({ title: title, content: content });

      action.then(function (entry) {
        editingSoulEntryId = null;
        setSoulBusy(false);
        var normalized = normalizeSoulEntry(entry);
        if (normalized) {
          normalized.mine = true;
          normalized.author = normalized.author || currentSoulUser().username || '';
          normalized.authorRole = normalized.authorRole || accountRole(currentSoulUser());
          if (editingId) {
            soulEntries = soulEntries.map(function (item) {
              return item.id === editingId ? normalized : item;
            });
          } else {
            soulEntries = [normalized].concat(soulEntries.filter(function (item) {
              return item.id !== normalized.id;
            }));
          }
        }
        clearSoulForm();
        if (!editingId) resetSoulSearch();
        closeModal(soulModal);
        renderSoulEntries();
        toast(editingId ? 'Entry updated.' : 'Entry added.', 'success');
      }).catch(function (err) {
        setSoulBusy(false);
        if (err && err.code === 'invalid_session') {
          closeModal(soulModal);
          promptLogin('Your session expired — log in again.');
          return;
        }
        if (err && err.code === 'soul_entry_not_found' && editingId) {
          editingSoulEntryId = null;
          soulEntries = soulEntries.filter(function (item) {
            return item.id !== editingId;
          });
          closeModal(soulModal);
          renderSoulEntries();
          toast('That entry was already deleted.', 'info');
          return;
        }
        setSoulError(err && err.message ? err.message : (editingId ? 'Could not update your entry. Try again.' : 'Could not save your entry. Try again.'));
      });
    });
  }

  function normalizeGuidelines(raw) {
    return ADM.normalizeGuidelines ? ADM.normalizeGuidelines(raw) : null;
  }

  function readGuidelinesCache() {
    var cached = readJSON(STORAGE.guidelines, {});
    return cached && typeof cached === 'object' && !Array.isArray(cached) ? cached : {};
  }

  function cachedGuidelinesFor(id) {
    if (!id) return null;
    return normalizeGuidelines(readGuidelinesCache()[id]);
  }

  function cacheGuidelinesFor(id, guidelines) {
    var normalized = normalizeGuidelines(guidelines);
    if (!id || !normalized) return null;
    var cached = readGuidelinesCache();
    delete cached[id];
    cached[id] = normalized;
    var ids = Object.keys(cached);
    while (ids.length > MAX_CACHED_GUIDELINES) {
      delete cached[ids.shift()];
    }
    writeJSON(STORAGE.guidelines, cached);
    return normalized;
  }

  function uncacheGuidelinesFor(id) {
    if (!id) return;
    var cached = readGuidelinesCache();
    if (Object.prototype.hasOwnProperty.call(cached, id)) {
      delete cached[id];
      writeJSON(STORAGE.guidelines, cached);
    }
  }

  function renderGuidelineInline(text) {
    var source = String(text == null ? '' : text);
    if (ADM.markdown && typeof ADM.markdown.renderInline === 'function') {
      return ADM.markdown.renderInline(source);
    }
    return escapeHtml(source);
  }

  function renderGuidelineBlock(text) {
    if (ADM.markdown && typeof ADM.markdown.render === 'function') {
      return ADM.markdown.render(text);
    }
    return escapeHtml(text);
  }

  function renderGuidelines(guidelines) {
    var normalized = normalizeGuidelines(guidelines);
    if (guidelinesTitle) {
      guidelinesTitle.innerHTML = renderGuidelineInline(
        normalized
          ? (normalized.title || 'Guidelines for this question')
          : 'Running guidelines'
      );
    }
    if (guidelinesLead) {
      guidelinesLead.textContent = normalized
        ? 'Dr. Martin\'s short checklist for this question.'
        : 'Dr. Martin\'s short checklist before you lace up.';
    }
    if (!guidelinesBody) return;
    var sections = normalized ? normalized.sections : ADM.guidelines;
    guidelinesBody.innerHTML = sections.map(function (section) {
      return (
        '<section class="guideline">' +
          (section.title ? '<h3>' + renderGuidelineInline(section.title) + '</h3>' : '') +
          '<ul>' + section.items.map(function (line) {
            return '<li>' + renderGuidelineBlock(line) + '</li>';
          }).join('') + '</ul>' +
        '</section>'
      );
    }).join('');
  }

  function showGuidelinesLoading() {
    if (guidelinesTitle) guidelinesTitle.textContent = 'Guidelines';
    if (guidelinesLead) guidelinesLead.textContent = 'Dr. Martin is writing the guidelines for this answer…';
    if (guidelinesBody) guidelinesBody.innerHTML = '<p class="guidelines-loading">Just a moment.</p>';
  }

  if (clubsGrid) {
    clubsGrid.addEventListener('click', function (event) {
      var settingsButton = event.target.closest('[data-open-club-settings]');
      if (settingsButton) {
        var settingsClub = clubById(settingsButton.dataset.openClubSettings);
        if (settingsClub) openClubSettings(settingsClub);
        return;
      }

      var deleteButton = event.target.closest('[data-delete-club]');
      if (deleteButton) {
        var deleteClub = clubById(deleteButton.dataset.deleteClub);
        if (deleteClub) openClubDeleteConfirm(deleteClub);
        return;
      }

      var leaveButton = event.target.closest('[data-leave-club]');
      if (leaveButton) {
        var leaveClub = clubById(leaveButton.dataset.leaveClub);
        if (!leaveClub) return;
        if (!ADM.auth.getUser()) {
          promptLogin('Log in first to manage your clubs.');
          return;
        }
        var wasPending = leaveClub.myStatus === 'pending';
        leaveButton.disabled = true;
        ADM.auth.leaveClub(leaveClub.id).then(function (payload) {
          if (payload && payload.club) applyClubPayload(payload.club);
          if (clubSettingsClubId === leaveClub.id && clubModal && !clubModal.hidden) {
            closeModal(clubModal);
          }
          toast(wasPending ? 'Join request cancelled.' : 'You left ' + leaveClub.name + '.', 'success');
          loadNotifications({ announce: false });
        }).catch(function (err) {
          renderClubs();
          if (err && err.code === 'invalid_session') {
            promptLogin('Your session expired — log in again.');
            return;
          }
          if (err && err.code === 'membership_not_found') {
            loadClubs();
            toast('You are no longer a member of that club.', 'info');
            return;
          }
          toast(err && err.message ? err.message : 'Could not leave the club. Try again.', 'error');
        });
        return;
      }

      var joinButton = event.target.closest('[data-join]');
      if (!joinButton) return;

      var joinClub = clubById(joinButton.dataset.join);
      var user = ADM.auth.getUser();

      if (!user) {
        promptLogin('Log in first — clubs use your account to register you.');
        return;
      }
      if (!joinClub) return;

      joinButton.disabled = true;
      joinButton.textContent = 'Sending…';
      ADM.auth.joinClub(joinClub.id).then(function (payload) {
        if (payload && payload.club) applyClubPayload(payload.club);
        if (payload && payload.requestPending) {
          toast('Join request sent — a moderator or the owner needs to approve it.', 'success');
        } else {
          toast('You joined ' + joinClub.name + '.', 'success');
        }
        loadNotifications({ announce: false });
      }).catch(function (err) {
        renderClubs();
        if (err && err.code === 'invalid_session') {
          promptLogin('Your session expired — log in again.');
          return;
        }
        toast(err && err.message ? err.message : 'Could not send the join request. Try again.', 'error');
      });
    });
  }

  if (clubInvitePanel) {
    clubInvitePanel.addEventListener('click', function (event) {
      var settingsButton = event.target.closest('[data-invite-settings]');
      if (settingsButton) {
        if (clubInvite.club) openClubSettings(clubInvite.club, 'details');
        return;
      }

      var joinButton = event.target.closest('[data-invite-join]');
      if (!joinButton || clubInvite.busy || !clubInvite.club) return;

      if (!ADM.auth.getUser()) {
        promptLogin('Log in first to join this private club.');
        return;
      }

      var club = clubInvite.club;
      clubInvite.busy = true;
      joinButton.disabled = true;
      joinButton.textContent = 'Joining…';
      ADM.auth.joinClub(club.id, clubInvite.token).then(function (payload) {
        clubInvite.busy = false;
        if (payload && payload.club) applyClubPayload(payload.club);
        clubInvite.club = null;
        renderClubInvitePanel();
        loadClubs();
        toast(
          payload && payload.requestPending
            ? 'Join request sent — a moderator or the owner needs to approve it.'
            : 'You joined ' + club.name + '.',
          'success'
        );
        loadNotifications({ announce: false });
      }).catch(function (err) {
        clubInvite.busy = false;
        renderClubInvitePanel();
        if (err && err.code === 'invalid_session') {
          promptLogin('Your session expired — log in again.');
          return;
        }
        toast(err && err.message ? err.message : 'Could not join this club. Try again.', 'error');
      });
    });
  }

  if (clubInviteCopyButton) {
    clubInviteCopyButton.addEventListener('click', function () {
      var link = clubInviteLinkInput ? clubInviteLinkInput.value : '';
      if (!link) return;
      var done = function () {
        toast('Invite link copied.', 'success');
      };
      var fallback = function () {
        if (clubInviteLinkInput) {
          clubInviteLinkInput.focus();
          clubInviteLinkInput.select();
        }
        try {
          document.execCommand('copy');
          done();
        } catch (err) {
          toast('Select the link in the box above to copy it.', 'info');
        }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(done).catch(fallback);
      } else {
        fallback();
      }
    });
  }

  if (confirmClubDeleteButton) {
    confirmClubDeleteButton.addEventListener('click', function () {
      if (!pendingClubDelete || confirmClubDeleteButton.disabled) return;
      var club = pendingClubDelete;
      confirmClubDeleteButton.disabled = true;
      confirmClubDeleteButton.textContent = 'Deleting…';

      ADM.auth.deleteClub(club.id).then(function () {
        pendingClubDelete = null;
        remoteClubs = remoteClubs.filter(function (item) {
          return item.id !== club.id;
        });
        if (editingClubId === club.id) editingClubId = null;
        if (clubSettingsClubId === club.id) clubSettingsClubId = null;
        renderClubs();
        renderHome();
        closeModal(clubDeleteModal);
        toast('Club deleted.', 'success');
      }).catch(function (err) {
        confirmClubDeleteButton.disabled = false;
        confirmClubDeleteButton.textContent = 'Delete club';
        if (err && err.code === 'invalid_session') {
          pendingClubDelete = null;
          closeModal(clubDeleteModal);
          promptLogin('Your session expired — log in again to manage your clubs.');
          return;
        }
        if (err && err.code === 'club_not_found') {
          pendingClubDelete = null;
          remoteClubs = remoteClubs.filter(function (item) {
            return item.id !== club.id;
          });
          renderClubs();
          closeModal(clubDeleteModal);
          toast('That club was already deleted.', 'info');
          return;
        }
        toast(err && err.message ? err.message : 'Could not delete the club. Try again.', 'error');
      });
    });
  }

  clubTabs.forEach(function (tab, index) {
    tab.addEventListener('click', function () {
      setClubModalTab(tab.dataset.clubTab);
    });
    tab.addEventListener('keydown', function (event) {
      if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].indexOf(event.key) === -1) return;
      event.preventDefault();
      var next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % clubTabs.length;
      else if (event.key === 'ArrowLeft') next = (index - 1 + clubTabs.length) % clubTabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = clubTabs.length - 1;
      setClubModalTab(clubTabs[next].dataset.clubTab);
      clubTabs[next].focus();
    });
  });

  if (clubMembersBody) {
    clubMembersBody.addEventListener('click', function (event) {
      if (clubMembersBusy || !clubSettingsClubId) return;
      var approveButton = event.target.closest('[data-approve-member]');
      if (approveButton) {
        runMemberAction(
          ADM.auth.approveClubMember(clubSettingsClubId, approveButton.dataset.approveMember),
          'Member approved.'
        );
        return;
      }
      var rejectButton = event.target.closest('[data-reject-member]');
      if (rejectButton) {
        runMemberAction(
          ADM.auth.removeClubMember(clubSettingsClubId, rejectButton.dataset.rejectMember),
          'Join request rejected.'
        );
        return;
      }
      var removeButton = event.target.closest('[data-remove-member]');
      if (removeButton) {
        runMemberAction(
          ADM.auth.removeClubMember(clubSettingsClubId, removeButton.dataset.removeMember),
          'Removed ' + (removeButton.dataset.memberName || 'member') + '.'
        );
      }
    });
    clubMembersBody.addEventListener('change', function (event) {
      var select = event.target.closest('[data-member-role]');
      if (!select || clubMembersBusy || !clubSettingsClubId) return;
      var role = select.value === 'moderator' ? 'moderator' : 'member';
      var previous = select.dataset.previousRole || (role === 'moderator' ? 'member' : 'moderator');
      var promise = ADM.auth.updateClubMemberRole(clubSettingsClubId, select.dataset.memberRole, role).catch(function (err) {
        select.value = previous;
        throw err;
      });
      runMemberAction(
        promise,
        role === 'moderator' ? 'Member promoted to moderator.' : 'Moderator changed to member.'
      );
    });
  }

  if (createClubButton) {
    createClubButton.addEventListener('click', openCreateClub);
  }
  if (clubLocateButton) {
    clubLocateButton.addEventListener('click', requestClubLocation);
  }
  if (clubCityInput) {
    clubCityInput.addEventListener('blur', function () {
      lookupClubCityOnMap();
    });
  }
  if (clubForm) {
    $$('input[name="club-mode"]', clubForm).forEach(function (input) {
      input.addEventListener('change', function () {
        syncClubModeFields();
        setClubFormError('');
      });
    });
    $$('input[name="club-visibility"]', clubForm).forEach(function (input) {
      input.addEventListener('change', function () {
        syncClubInviteBox(clubSettingsClubId ? clubById(clubSettingsClubId) : null);
        setClubFormError('');
      });
    });
    clubForm.addEventListener('input', function (event) {
      if (clubFormError && !clubFormError.hidden) setClubFormError('');
      if (event.target === clubCityInput) {
        clubCityLookupRun += 1;
        setClubCityStatus('', false);
      }
    });
    clubForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (clubBusy || clubFormReadonly) return;

      var name = clubNameInput ? clubNameInput.value.trim() : '';
      var mode = currentClubMode();
      var city = mode === 'in_person' && clubCityInput ? cleanCityName(clubCityInput.value) : '';
      var level = clubLevelInput ? clubLevelInput.value : 'All levels';
      var schedule = clubScheduleInput ? clubScheduleInput.value.trim() : '';
      var place = clubPlaceInput ? clubPlaceInput.value.trim() : '';
      var blurb = clubBlurbInput ? clubBlurbInput.value.trim() : '';

      if (name.length < 3 || name.length > 80) {
        setClubFormError('Give your club a name of 3 to 80 characters.');
        if (clubNameInput) clubNameInput.focus();
        return;
      }
      if (mode === 'in_person' && (city.length < 2 || city.length > 80)) {
        setClubFormError('Enter the city where your club meets, or choose Fully online.');
        if (clubCityInput) clubCityInput.focus();
        return;
      }

      setClubFormError('');
      clubBusy = true;
      var isEdit = Boolean(editingClubId);
      var editId = editingClubId;
      if (clubSubmitButton) {
        clubSubmitButton.disabled = true;
        clubSubmitButton.textContent = isEdit ? 'Saving…' : 'Creating…';
      }

      var payload = {
        name: name,
        mode: mode,
        city: city,
        level: level,
        schedule: schedule,
        place: place,
        blurb: blurb,
        visibility: currentClubVisibility()
      };
      var action = isEdit ? ADM.auth.updateClub(editId, payload) : ADM.auth.createClub(payload);

      action.then(function (club) {
        if (!club) throw new Error('The server did not return the club.');
        applyClubPayload(club);
        clubBusy = false;
        if (clubSubmitButton) {
          clubSubmitButton.disabled = false;
          clubSubmitButton.textContent = isEdit ? 'Save changes' : 'Create club';
        }
        clubSettingsClubId = null;
        closeModal(clubModal);
        toast(
          isEdit
            ? 'Club updated — ' + club.name + '.'
            : club.visibility === 'private'
              ? 'Private club created — open Club settings to copy its invite link.'
              : 'Club created — ' + club.name + ' is now listed on the Clubs page.',
          'success'
        );
      }).catch(function (err) {
        clubBusy = false;
        if (clubSubmitButton) {
          clubSubmitButton.disabled = false;
          clubSubmitButton.textContent = isEdit ? 'Save changes' : 'Create club';
        }
        if (err && err.code === 'invalid_session') {
          closeModal(clubModal);
          promptLogin('Your session expired — log in again to manage your clubs.');
          return;
        }
        setClubFormError(err && err.message ? err.message : (isEdit ? 'Could not update the club. Try again.' : 'Could not create the club. Try again.'));
      });
    });
  }

  /* ---------------------------------------------------------------- modals */

  var settingsModal = $('#settings-modal');
  var guidelinesModal = $('#guidelines-modal');
  var lastFocused = null;

  function anyModalOpen() {
    return $$('.modal').some(function (modal) {
      return !modal.hidden;
    });
  }

  function openModal(modal) {
    if (!modal) return;
    lastFocused = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    var target = modal.querySelector('input') || modal.querySelector('button');
    if (target) target.focus();
  }

  function closeModal(modal) {
    if (!modal) return;
    modal.hidden = true;
    if (!anyModalOpen()) document.body.classList.remove('modal-open');
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
    lastFocused = null;
  }

  document.addEventListener('click', function (event) {
    var closer = event.target.closest('[data-close-modal]');
    if (closer) {
      closeModal(closer.closest('.modal'));
      return;
    }
    var guidelinesLink = event.target.closest('[data-open-guidelines]');
    if (guidelinesLink) {
      event.preventDefault();
      var entryHost = guidelinesLink.closest('[data-entry-key]');
      openGuidelinesModal(entryHost ? entryHost.getAttribute('data-entry-key') : null);
    }
  });

  document.addEventListener('keydown', function (event) {
    var modal = $$('.modal').filter(function (item) {
      return !item.hidden;
    })[0];
    if (!modal) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal(modal);
      return;
    }

    if (event.key === 'Tab') {
      var focusable = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', modal).filter(function (el) {
        return !el.disabled && el.offsetParent !== null;
      });
      if (!focusable.length) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  /* -------------------------------------------------------------- settings */

  var settingsForm = $('#settings-form');
  var baseInput = $('#ai-base');
  var modelInput = $('#ai-model');
  var keyInput = $('#ai-key');
  var toggleKeyButton = $('#toggle-key');
  var hintEl = $('#settings-hint');
  var settingsTabs = $$('.settings-tab[data-settings-tab]');
  var settingsPanels = {
    account: $('#settings-panel-account'),
    ai: $('#settings-panel-ai'),
    users: $('#settings-panel-users')
  };
  var settingsUsersTab = $('#settings-tab-users');
  var adminUsersBody = $('#admin-users-body');
  var adminUsers = [];
  var adminUsersBusy = false;
  var adminUsersRun = 0;
  var banUserModal = $('#ban-user-modal');
  var banUserTarget = $('#ban-user-target');
  var confirmBanUserButton = $('#confirm-ban-user');
  var pendingBanUser = null;
  var accountForm = $('#account-form');
  var accountSignedOut = $('#account-signed-out');
  var accountUsernameInput = $('#account-username');
  var accountEmailInput = $('#account-email');
  var accountCurrentPasswordInput = $('#account-current-password');
  var accountNewPasswordInput = $('#account-new-password');
  var accountRepeatPasswordInput = $('#account-new-password2');
  var accountFormError = $('#account-form-error');
  var accountSaveButton = $('#account-save');
  var accountResetButton = $('#account-reset');
  var accountBusy = false;

  function canManageAccounts(user) {
    return Boolean(user && (user.role === 'admin' || user.role === 'owner'));
  }

  function accountRoleLabel(role) {
    if (role === 'owner') return 'Owner';
    if (role === 'admin') return 'Admin';
    return 'User';
  }

  function syncSettingsAccess(user) {
    var allowed = canManageAccounts(user);
    if (settingsUsersTab) settingsUsersTab.hidden = !allowed;
    if (!allowed) {
      adminUsersRun += 1;
      adminUsersBusy = false;
      adminUsers = [];
      if (adminUsersBody) adminUsersBody.innerHTML = '';
      if (settingsPanels.users && !settingsPanels.users.hidden) {
        setSettingsTab(user ? 'account' : 'ai');
      }
    }
  }

  function fillSettingsForm() {
    var settings = ai.loadSettings();
    baseInput.value = settings.baseUrl;
    modelInput.value = settings.model;
    keyInput.value = settings.apiKey;

    var signedIn = Boolean(ADM.auth.getUser());
    hintEl.textContent = signedIn
      ? 'Saved to your account and encrypted at rest, so it follows you to any browser you sign in from. The key is sent only to the endpoint below when you ask a question.'
      : 'Saved in this browser only; the API key is encrypted at rest when browser crypto is available. Sign in to keep these settings on your account instead. The key is sent only to the endpoint below.';
  }

  function setAccountFormError(message) {
    if (!accountFormError) return;
    accountFormError.textContent = message || '';
    accountFormError.hidden = !message;
  }

  function fillAccountForm() {
    var user = ADM.auth.getUser();
    var signedIn = Boolean(user);
    if (accountSignedOut) accountSignedOut.hidden = signedIn;
    if (accountForm) accountForm.hidden = !signedIn;
    if (accountUsernameInput) accountUsernameInput.value = signedIn ? user.username || '' : '';
    if (accountEmailInput) accountEmailInput.value = signedIn ? user.email || '' : '';
    [accountCurrentPasswordInput, accountNewPasswordInput, accountRepeatPasswordInput].forEach(function (input) {
      if (input) input.value = '';
    });
    setAccountFormError('');
    accountBusy = false;
    if (accountSaveButton) {
      accountSaveButton.disabled = false;
      accountSaveButton.textContent = 'Save account';
    }
  }

  function setAdminUsersBusy(busy) {
    adminUsersBusy = Boolean(busy);
    if (!adminUsersBody) return;
    $$('select, button', adminUsersBody).forEach(function (el) {
      el.disabled = adminUsersBusy;
    });
  }

  function renderAdminUsers() {
    if (!adminUsersBody) return;
    if (!adminUsers.length) {
      adminUsersBody.innerHTML = '<p class="member-empty">No accounts found.</p>';
      return;
    }
    var me = ADM.auth.getUser();
    adminUsersBody.innerHTML = adminUsers.map(function (item) {
      var role = accountRole(item);
      var isSelf = me && Number(me.id) === Number(item.id);
      var isBanned = Boolean(item.banned);
      var actions = '<span class="role-badge ' + role + '">' + escapeHtml(accountRoleLabel(role)) + '</span>';
      if (isBanned) {
        actions += '<span class="role-badge banned">Banned</span>';
      }
      if (isSelf) {
        actions += '<span class="member-you">(you)</span>';
      } else if (role !== 'owner' && !isBanned) {
        actions +=
          '<select class="member-role-select" data-user-role-select="' + escapeHtml(item.id) + '" data-previous-role="' + role + '" aria-label="Role for ' + escapeHtml(item.username || '') + '">' +
            '<option value="user"' + (role === 'user' ? ' selected' : '') + '>User</option>' +
            '<option value="admin"' + (role === 'admin' ? ' selected' : '') + '>Admin</option>' +
          '</select>' +
          '<button class="btn ghost small danger" type="button" data-ban-user="' + escapeHtml(item.id) + '">Ban</button>';
      }
      return (
        '<div class="admin-user' + (isBanned ? ' is-banned' : '') + '">' +
          '<div class="admin-user-who">' +
            '<span class="admin-user-name">' + userNameHtml(item.username || '', role) + '</span>' +
            '<span class="admin-user-email">' + escapeHtml(item.email || '') + '</span>' +
          '</div>' +
          '<div class="admin-user-actions">' + actions + '</div>' +
        '</div>'
      );
    }).join('');
  }

  function openBanUserConfirm(item) {
    if (!item || item.banned || accountRole(item) === 'owner') return;
    var me = ADM.auth.getUser();
    if (me && Number(me.id) === Number(item.id)) return;
    pendingBanUser = item;
    if (banUserTarget) {
      var label = (item.username || '') + (item.email ? ' · ' + item.email : '');
      banUserTarget.textContent = label;
      banUserTarget.hidden = !label;
    }
    if (confirmBanUserButton) {
      confirmBanUserButton.disabled = false;
      confirmBanUserButton.textContent = 'Ban user';
    }
    openModal(banUserModal);
  }

  function loadAdminUsers() {
    if (!adminUsersBody || adminUsersBusy) return;
    if (!canManageAccounts(ADM.auth.getUser())) return;
    adminUsersBusy = true;
    var run = ++adminUsersRun;
    adminUsersBody.innerHTML = '<p class="member-empty">Loading accounts…</p>';
    ADM.auth.listAdminUsers().then(function (users) {
      if (run !== adminUsersRun) return;
      adminUsersBusy = false;
      adminUsers = users || [];
      renderAdminUsers();
    }).catch(function (err) {
      if (run !== adminUsersRun) return;
      adminUsersBusy = false;
      adminUsers = [];
      if (err && err.code === 'forbidden') {
        adminUsersBody.innerHTML = '<p class="form-error">Only administrators can manage accounts.</p>';
        return;
      }
      if (err && err.code === 'invalid_session') {
        adminUsersBody.innerHTML = '<p class="form-error">Your session expired — log in again to manage accounts.</p>';
        return;
      }
      adminUsersBody.innerHTML = '<p class="form-error">' +
        escapeHtml(err && err.message ? err.message : 'Could not load accounts. Check the connection and try again.') +
      '</p>';
    });
  }

  function setSettingsTab(name) {
    if (!settingsPanels.account || !settingsPanels.ai || !settingsPanels.users) return;
    if (name !== 'account' && name !== 'ai' && name !== 'users') name = 'account';
    if (name === 'users' && !canManageAccounts(ADM.auth.getUser())) {
      name = ADM.auth.getUser() ? 'account' : 'ai';
    }
    settingsTabs.forEach(function (tab) {
      var active = tab.dataset.settingsTab === name;
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    });
    settingsPanels.account.hidden = name !== 'account';
    settingsPanels.ai.hidden = name !== 'ai';
    settingsPanels.users.hidden = name !== 'users';
    if (name === 'users') loadAdminUsers();
  }

  function openSettings(preferredTab) {
    var user = ADM.auth.getUser();
    var signedIn = Boolean(user);
    var canManage = canManageAccounts(user);
    fillSettingsForm();
    fillAccountForm();
    syncSettingsAccess(user);
    var target = preferredTab === 'ai' || preferredTab === 'account' || (preferredTab === 'users' && canManage)
      ? preferredTab
      : (signedIn ? 'account' : 'ai');
    setSettingsTab(target);
    openModal(settingsModal);
    if (target === 'ai' && baseInput) baseInput.focus();
    else if (target === 'account' && signedIn && accountUsernameInput) accountUsernameInput.focus();
    ai.whenReady().then(fillSettingsForm);
  }

  settingsTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      setSettingsTab(tab.dataset.settingsTab);
    });
    tab.addEventListener('keydown', function (event) {
      if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].indexOf(event.key) === -1) return;
      event.preventDefault();
      var tabs = settingsTabs.filter(function (item) {
        return !item.hidden;
      });
      var index = tabs.indexOf(tab);
      if (index < 0) return;
      var next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      setSettingsTab(tabs[next].dataset.settingsTab);
      tabs[next].focus();
    });
  });

  if (adminUsersBody) {
    adminUsersBody.addEventListener('change', function (event) {
      var select = event.target.closest('[data-user-role-select]');
      if (!select || adminUsersBusy) return;
      var userId = select.getAttribute('data-user-role-select');
      var nextRole = select.value;
      if (!userId || (nextRole !== 'admin' && nextRole !== 'user')) return;
      setAdminUsersBusy(true);
      ADM.auth.setUserRole(userId, nextRole).then(function (updated) {
        adminUsersBusy = false;
        if (updated) {
          adminUsers = adminUsers.map(function (item) {
            return Number(item.id) === Number(updated.id) ? updated : item;
          });
        }
        renderAdminUsers();
        toast(
          nextRole === 'admin' ? 'Account promoted to administrator.' : 'Account changed to a normal user.',
          'success'
        );
      }).catch(function (err) {
        adminUsersBusy = false;
        renderAdminUsers();
        if (err && err.code === 'owner_role_fixed') {
          toast('The owner account\'s role cannot be changed.', 'error');
        } else if (err && err.code === 'cannot_change_own_role') {
          toast('You cannot change your own account role.', 'error');
        } else if (err && err.code === 'user_banned') {
          toast('Banned accounts cannot be changed.', 'error');
        } else if (err && err.code === 'forbidden') {
          toast('Only administrators can manage accounts.', 'error');
        } else if (err && err.code === 'invalid_session') {
          toast('Your session expired — log in again to manage accounts.', 'error');
        } else {
          toast(err && err.message ? err.message : 'Could not update the account role. Try again.', 'error');
        }
      });
    });

    adminUsersBody.addEventListener('click', function (event) {
      var button = event.target.closest('[data-ban-user]');
      if (!button || adminUsersBusy) return;
      var userId = button.getAttribute('data-ban-user');
      var target = adminUsers.filter(function (item) {
        return Number(item.id) === Number(userId);
      })[0];
      if (target) openBanUserConfirm(target);
    });
  }

  if (confirmBanUserButton) {
    confirmBanUserButton.addEventListener('click', function () {
      if (!pendingBanUser || confirmBanUserButton.disabled) return;
      var target = pendingBanUser;
      confirmBanUserButton.disabled = true;
      confirmBanUserButton.textContent = 'Banning…';
      setAdminUsersBusy(true);
      ADM.auth.banUser(target.id).then(function (updated) {
        adminUsersBusy = false;
        pendingBanUser = null;
        if (updated) {
          adminUsers = adminUsers.map(function (item) {
            return Number(item.id) === Number(updated.id) ? updated : item;
          });
        }
        closeModal(banUserModal);
        renderAdminUsers();
        toast('Account permanently banned.', 'success');
      }).catch(function (err) {
        adminUsersBusy = false;
        setAdminUsersBusy(false);
        confirmBanUserButton.disabled = false;
        confirmBanUserButton.textContent = 'Ban user';
        if (err && err.code === 'invalid_session') {
          pendingBanUser = null;
          closeModal(banUserModal);
          toast('Your session expired — log in again to manage accounts.', 'error');
          return;
        }
        if (err && err.code === 'owner_cannot_be_banned') {
          toast('The owner account cannot be banned.', 'error');
        } else if (err && err.code === 'cannot_ban_self') {
          toast('You cannot ban your own account.', 'error');
        } else if (err && err.code === 'forbidden') {
          toast('Only administrators can manage accounts.', 'error');
        } else if (err && err.code === 'user_not_found') {
          closeModal(banUserModal);
          pendingBanUser = null;
          toast('That account no longer exists.', 'info');
          loadAdminUsers();
        } else {
          toast(err && err.message ? err.message : 'Could not ban the account. Try again.', 'error');
        }
      });
    });
  }

  if (accountResetButton) {
    accountResetButton.addEventListener('click', function () {
      fillAccountForm();
    });
  }

  if (accountForm) {
    accountForm.addEventListener('input', function () {
      if (accountFormError && !accountFormError.hidden) setAccountFormError('');
    });
    accountForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (accountBusy) return;

      var user = ADM.auth.getUser();
      if (!user) {
        setAccountFormError('Log in or sign up at the top of the page to change your account details.');
        return;
      }

      var username = accountUsernameInput ? accountUsernameInput.value.trim() : '';
      var email = accountEmailInput ? accountEmailInput.value.trim() : '';
      var currentPassword = accountCurrentPasswordInput ? accountCurrentPasswordInput.value : '';
      var newPassword = accountNewPasswordInput ? accountNewPasswordInput.value : '';
      var repeatPassword = accountRepeatPasswordInput ? accountRepeatPasswordInput.value : '';

      if (!/^[a-zA-Z0-9._-]{3,20}$/.test(username)) {
        setAccountFormError('Use 3 to 20 letters, numbers, dots, dashes or underscores for the username.');
        if (accountUsernameInput) accountUsernameInput.focus();
        return;
      }
      if (!isEmail(email)) {
        setAccountFormError('Enter a valid email address.');
        if (accountEmailInput) accountEmailInput.focus();
        return;
      }

      var usernameChanged = username !== (user.username || '');
      var emailChanged = email.toLowerCase() !== String(user.email || '').toLowerCase();
      var passwordChanged = Boolean(newPassword || repeatPassword);

      if (!usernameChanged && !emailChanged && !passwordChanged) {
        setAccountFormError('Change your username, email or password first.');
        return;
      }
      if (passwordChanged) {
        if (newPassword.length < 8) {
          setAccountFormError('Use a new password with at least 8 characters.');
          if (accountNewPasswordInput) accountNewPasswordInput.focus();
          return;
        }
        if (newPassword !== repeatPassword) {
          setAccountFormError('The new passwords do not match.');
          if (accountRepeatPasswordInput) accountRepeatPasswordInput.focus();
          return;
        }
      }
      if ((emailChanged || passwordChanged) && !currentPassword) {
        setAccountFormError(emailChanged
          ? 'Enter your current password to change your email.'
          : 'Enter your current password to change your password.');
        if (accountCurrentPasswordInput) accountCurrentPasswordInput.focus();
        return;
      }

      setAccountFormError('');
      accountBusy = true;
      if (accountSaveButton) {
        accountSaveButton.disabled = true;
        accountSaveButton.textContent = 'Saving…';
      }

      ADM.auth.updateAccount({
        username: username,
        email: email,
        currentPassword: currentPassword || undefined,
        newPassword: passwordChanged ? newPassword : undefined
      }).then(function (updated) {
        if (!updated) throw new Error('The server did not return the updated account.');
        accountBusy = false;
        if (accountSaveButton) {
          accountSaveButton.disabled = false;
          accountSaveButton.textContent = 'Save account';
        }
        fillAccountForm();
        loadFeed(true, { quiet: true });
        loadClubs();
        toast(
          passwordChanged
            ? 'Account updated. Other devices have been signed out.'
            : 'Account updated.',
          'success'
        );
      }).catch(function (err) {
        accountBusy = false;
        if (accountSaveButton) {
          accountSaveButton.disabled = false;
          accountSaveButton.textContent = 'Save account';
        }
        if (err && err.code === 'invalid_session') {
          setAccountFormError('Your session expired — log in again to change your account.');
          return;
        }
        setAccountFormError(err && err.message ? err.message : 'Could not update your account. Try again.');
      });
    });
  }

  $('#open-settings').addEventListener('click', function () {
    openSettings();
  });

  toggleKeyButton.addEventListener('click', function () {
    var reveal = keyInput.type === 'password';
    keyInput.type = reveal ? 'text' : 'password';
    toggleKeyButton.textContent = reveal ? 'Hide' : 'Show';
    toggleKeyButton.setAttribute('aria-pressed', reveal ? 'true' : 'false');
  });

  $('#clear-key').addEventListener('click', function () {
    ai.clearApiKey().then(function () {
      keyInput.value = '';
      toast(ADM.auth.getUser()
        ? 'The API key was removed from your account.'
        : 'The API key was removed from this browser.', 'info');
    }).catch(function () {
      toast('Could not remove the key. Check the connection and try again.', 'error');
    });
  });

  settingsForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var baseUrl = baseInput.value.trim();
    var model = modelInput.value.trim();
    var apiKey = keyInput.value.trim();

    if (!/^https?:\/\/.+/i.test(baseUrl)) {
      toast('Enter a full endpoint URL starting with http:// or https://.', 'error');
      baseInput.focus();
      return;
    }
    if (!model) {
      toast('Enter the model name your endpoint expects.', 'error');
      modelInput.focus();
      return;
    }

    var signedIn = Boolean(ADM.auth.getUser());
    ai.saveSettings({ baseUrl: baseUrl, model: model, apiKey: apiKey }).then(function () {
      toast(
        apiKey
          ? (signedIn ? 'AI settings saved to your account.' : 'AI settings saved for this browser.')
          : 'Settings saved. Add an API key to get new AI answers.',
        apiKey ? 'success' : 'info'
      );
      closeModal(settingsModal);
    }).catch(function (err) {
      if (err && err.code === 'schema_missing') {
        toast('The server database needs its schema applied before settings can be saved.', 'error');
        return;
      }
      toast('Could not save the settings to your account. Check the connection and try again.', 'error');
    });
  });

  /* ------------------------------------------------------------------ Q&A */

  var heroForm = $('#hero-search');
  var heroInput = $('#hero-question');
  var qaList = $('#qa-list');
  var qaListView = $('#qa-list-view');
  var answerEl = $('#qa-answer');
  var answerBody = $('#qa-answer-body');
  var backButton = $('#qa-back');
  var lastQuestionButton = null;
  var deleteModal = $('#delete-modal');
  var deleteLead = $('#delete-lead');
  var deleteTarget = $('#delete-target');
  var confirmDeleteButton = $('#confirm-delete');
  var pendingDelete = null;
  var currentThread = null;
  var entrySeq = 0;
  var MAX_REANSWERS = 5;

  function nextEntryKey() {
    entrySeq += 1;
    return 'entry-' + entrySeq;
  }

  function remainingReanswers(source) {
    if (!source) return 0;
    if (typeof source.reanswersRemaining === 'number' && isFinite(source.reanswersRemaining)) {
      return Math.max(0, Math.min(MAX_REANSWERS, source.reanswersRemaining));
    }
    var used = typeof source.reanswerCount === 'number'
      ? source.reanswerCount
      : typeof source.reanswers === 'number' ? source.reanswers : 0;
    return Math.max(0, MAX_REANSWERS - Math.max(0, used));
  }

  function reanswerButtonLabel(remaining) {
    return 'Answer again (' + Math.max(0, remaining) + ' left)';
  }

  function reanswerButtonHtml(entry) {
    var remaining = Math.max(0, Number(entry && entry.reanswersRemaining) || 0);
    var attrs = 'class="btn ghost small" type="button" data-thread-action="reanswer" data-entry-key="' +
      escapeHtml(entry.key) + '"';
    if (remaining > 0) {
      return '<button ' + attrs + '>' + escapeHtml(reanswerButtonLabel(remaining)) + '</button>';
    }
    return '<button ' + attrs + ' disabled title="This question has already been answered again 5 times.">' +
      escapeHtml(reanswerButtonLabel(0)) + '</button>';
  }

  function scrollToQAPanel() {
    var panel = tabPanels.qa;
    if (panel && panel.scrollIntoView) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function isFollowUpMode() {
    return Boolean(
      tabPanels.qa && !tabPanels.qa.hidden &&
      answerEl && !answerEl.hidden &&
      currentThread && currentThread.entries && currentThread.entries.length
    );
  }

  function syncHeroPlaceholder() {
    if (!heroInput) return;
    heroInput.placeholder = isFollowUpMode() ? 'Follow up ...' : 'Your questions ...';
  }

  function abortActiveAi() {
    if (currentThread) {
      currentThread.entries.forEach(function (entry) {
        if (entry.busy) delete entry.busy;
      });
      if (currentThread.status && currentThread.status.kind === 'pending') currentThread.status = null;
    }
    if (!activeController) return;
    var controller = activeController;
    activeController = null;
    controller.abort();
  }

  function showQAAnswer() {
    if (!qaListView || !answerEl) return;
    qaListView.hidden = true;
    answerEl.hidden = false;
    syncHeroPlaceholder();
    scrollToQAPanel();
  }

  function showQAList(scrollToPanel) {
    if (!qaListView || !answerEl) return;
    abortActiveAi();
    currentThread = null;
    answerEl.hidden = true;
    qaListView.hidden = false;
    syncHeroPlaceholder();
    if (scrollToPanel) scrollToQAPanel();
  }

  if (backButton) {
    backButton.addEventListener('click', function () {
      showQAList(false);
      var target = lastQuestionButton && lastQuestionButton.isConnected
        ? lastQuestionButton
        : qaList.querySelector('.qa-item');
      if (target) target.focus();
    });
  }

  var history = readJSON(STORAGE.history, []);
  if (!Array.isArray(history)) history = [];

  var activeController = null;
  var askRun = 0;
  var guidelinesRun = 0;

  var SIGN_OFF = /^(best|kind|warm|warmest)?\s*(regards|wishes)\s*,?$/i;

  function formatAnswer(text) {
    if (ADM.markdown && typeof ADM.markdown.render === 'function') {
      return ADM.markdown.render(text);
    }
    return String(text || '').split(/\n{2,}/).map(function (block) {
      var trimmed = block.trim();
      return trimmed ? '<p>' + escapeHtml(trimmed) + '</p>' : '';
    }).join('');
  }

  function formatQuestion(text) {
    var source = String(text == null ? '' : text);
    if (ADM.markdown && typeof ADM.markdown.renderInline === 'function') {
      return ADM.markdown.renderInline(source);
    }
    return escapeHtml(source);
  }

  function answerHead(question, eyebrow, eyebrowHtml) {
    return (
      '<p class="answer-eyebrow">' + (eyebrowHtml || escapeHtml(eyebrow)) + '</p>' +
      '<h3 class="answer-question">' + formatQuestion(question) + '</h3>'
    );
  }

  function bindAnswerActions(question, fallback) {
    var settingsButton = $('#answer-open-settings');
    if (settingsButton) {
      settingsButton.addEventListener('click', function () {
        openSettings('ai');
      });
    }

    var archiveButton = $('#answer-use-archive');
    if (archiveButton && fallback) {
      archiveButton.addEventListener('click', function () {
        showAnswer({
          id: fallback.id,
          question: fallback.question,
          text: fallback.answer,
          eyebrow: 'From the archive',
          meta: 'Archived answer · ' + (fallback.author || 'reader'),
          guidelines: fallback.guidelines
        });
      });
    }

    var retryButton = $('#answer-retry');
    if (retryButton) {
      retryButton.addEventListener('click', function () {
        askQuestion(question);
      });
    }
  }

  function readLocalFollowUpMap() {
    var map = readJSON(STORAGE.followups, {});
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  }

  function writeLocalFollowUpMap(map) {
    writeJSON(STORAGE.followups, map);
  }

  function localFollowUpsFor(threadId) {
    if (!threadId) return [];
    var list = readLocalFollowUpMap()[threadId];
    return Array.isArray(list) ? list : [];
  }

  function storeLocalFollowUp(threadId, record) {
    if (!threadId || !record) return;
    var map = readLocalFollowUpMap();
    var list = Array.isArray(map[threadId]) ? map[threadId] : [];
    list.push(record);
    map[threadId] = list;
    writeLocalFollowUpMap(map);
  }

  function updateLocalFollowUp(threadId, id, record) {
    if (!threadId || !id || !record) return;
    var map = readLocalFollowUpMap();
    var list = Array.isArray(map[threadId]) ? map[threadId] : [];
    var changed = false;
    list = list.map(function (item) {
      if (item && item.id === id) {
        changed = true;
        return record;
      }
      return item;
    });
    if (!changed) return;
    map[threadId] = list;
    writeLocalFollowUpMap(map);
  }

  function removeLocalFollowUp(threadId, id) {
    if (!threadId || !id) return;
    var map = readLocalFollowUpMap();
    var list = Array.isArray(map[threadId]) ? map[threadId] : [];
    var next = list.filter(function (item) {
      return !item || item.id !== id;
    });
    if (next.length) map[threadId] = next;
    else delete map[threadId];
    writeLocalFollowUpMap(map);
  }

  function removeLocalFollowUpsForThread(threadId) {
    if (!threadId) return;
    var map = readLocalFollowUpMap();
    if (!Object.prototype.hasOwnProperty.call(map, threadId)) return;
    delete map[threadId];
    writeLocalFollowUpMap(map);
  }

  function createRootEntry(opts) {
    var id = opts.id || null;
    var localOnly = Boolean(opts.localOnly);
    var guidelines = normalizeGuidelines(opts.guidelines);
    if (!guidelines && id) guidelines = cachedGuidelinesFor(id);
    var canModify = Boolean(opts.canDelete && id);
    return {
      key: nextEntryKey(),
      id: id,
      question: opts.question || '',
      text: opts.text || '',
      eyebrow: opts.eyebrow || 'Dr. Martin answers',
      eyebrowHtml: opts.eyebrowHtml || '',
      meta: opts.meta || '',
      metaHtml: opts.metaHtml || '',
      guidelines: guidelines,
      canModify: canModify,
      localOnly: localOnly,
      reanswersRemaining: canModify ? remainingReanswers(opts) : 0,
      isFollowUp: false
    };
  }

  function entryFromLocalFollowUp(record) {
    return {
      key: nextEntryKey(),
      id: record.id || null,
      question: record.question || '',
      text: record.answer || '',
      eyebrow: 'Your follow-up',
      meta: 'Answered by Dr. Martin · ' + formatDate(record.at || new Date().toISOString()),
      guidelines: normalizeGuidelines(record.guidelines),
      canModify: true,
      localOnly: true,
      reanswersRemaining: remainingReanswers(record),
      isFollowUp: true
    };
  }

  function entryFromServerFollowUp(followUp) {
    var guidelines = normalizeGuidelines(followUp.guidelines);
    if (!guidelines) guidelines = cachedGuidelinesFor(followUp.id);
    return {
      key: nextEntryKey(),
      id: followUp.id,
      question: followUp.question || '',
      text: followUp.answer || '',
      eyebrow: followUp.mine ? 'Your follow-up' : 'Follow-up · ' + (followUp.author || 'reader'),
      eyebrowHtml: followUp.mine
        ? ''
        : escapeHtml('Follow-up · ') + userNameHtml(followUp.author || 'reader', followUp.authorRole),
      meta: 'Answered by Dr. Martin · ' + formatDate(followUp.createdAt),
      guidelines: guidelines,
      canModify: Boolean(followUp.mine),
      localOnly: false,
      reanswersRemaining: remainingReanswers(followUp),
      isFollowUp: true
    };
  }

  function currentEntryByKey(key) {
    if (!currentThread || !key) return null;
    return currentThread.entries.filter(function (entry) {
      return entry.key === key;
    })[0] || null;
  }

  function renderThreadEntry(entry) {
    var classes = 'thread-entry ' + (entry.isFollowUp ? 'thread-followup' : 'thread-root') +
      (entry.busy ? ' is-busy' : '');
    var html = '<article class="' + classes + '" data-entry-key="' + escapeHtml(entry.key) + '">' +
      answerHead(
        entry.question,
        entry.eyebrow || (entry.isFollowUp ? 'Your follow-up' : 'Dr. Martin answers'),
        entry.eyebrowHtml
      );
    if (entry.busy) {
      html +=
        '<div class="typing" role="status">' +
          '<span class="dot"></span><span class="dot"></span><span class="dot"></span>' +
          '<span class="typing-text">' + escapeHtml(entry.busy.message || 'Dr. Martin is reading your question again…') + '</span>' +
        '</div>' +
        '<div class="answer-actions">' +
          '<button class="btn ghost small" type="button" data-thread-action="cancel-reanswer" data-entry-key="' +
            escapeHtml(entry.key) + '">Cancel</button>' +
        '</div>';
    } else {
      html +=
        '<div class="answer-body">' + formatAnswer(entry.text) + '</div>' +
        '<div class="answer-foot"><span>' + (entry.metaHtml || escapeHtml(entry.meta || '')) + '</span>' +
          '<div class="answer-foot-actions">' +
            (entry.canModify ? reanswerButtonHtml(entry) : '') +
            (entry.canModify
              ? '<button class="btn ghost small danger" type="button" data-thread-action="delete" data-entry-key="' +
                  escapeHtml(entry.key) + '">' + (entry.isFollowUp ? 'Delete follow-up' : 'Delete question') + '</button>'
              : '') +
            '<button class="btn ghost small" type="button" data-thread-action="copy" data-entry-key="' +
              escapeHtml(entry.key) + '">Copy answer</button>' +
          '</div>' +
        '</div>';
    }
    html += '</article>';
    return html;
  }

  function renderThreadStatus(status) {
    var head = answerHead(status.question || '', 'Your follow-up');
    if (status.kind === 'pending') {
      return (
        '<article class="thread-entry thread-followup thread-status" data-status="pending">' +
          head +
          '<div class="typing" role="status">' +
            '<span class="dot"></span><span class="dot"></span><span class="dot"></span>' +
            '<span class="typing-text">' + escapeHtml(status.message || 'Dr. Martin is reading your follow-up…') + '</span>' +
          '</div>' +
          '<div class="answer-actions">' +
            '<button class="btn ghost small" type="button" data-thread-action="cancel-followup">Cancel</button>' +
          '</div>' +
        '</article>'
      );
    }
    if (status.kind === 'setup') {
      return (
        '<article class="thread-entry thread-followup thread-status" data-status="setup">' +
          head +
          '<div class="notice">' +
            '<strong class="notice-title">No AI key configured yet</strong>' +
            '<span>Add an API key in User settings to get an answer to this follow-up.</span>' +
          '</div>' +
          '<div class="answer-actions">' +
            '<button class="btn primary small" type="button" data-thread-action="open-settings">Open user settings</button>' +
            '<button class="btn ghost small" type="button" data-thread-action="retry-followup">Try again</button>' +
          '</div>' +
        '</article>'
      );
    }
    if (status.kind === 'cancelled') {
      return (
        '<article class="thread-entry thread-followup thread-status" data-status="cancelled">' +
          head +
          '<div class="notice"><strong>Request cancelled.</strong> Ask again whenever you are ready.</div>' +
          '<div class="answer-actions">' +
            '<button class="btn ghost small" type="button" data-thread-action="retry-followup">Try again</button>' +
          '</div>' +
        '</article>'
      );
    }
    var info = ai.describeError(status.error);
    return (
      '<article class="thread-entry thread-followup thread-status" data-status="error">' +
        head +
        '<div class="notice error">' +
          '<strong class="notice-title">' + escapeHtml(info.title) + '</strong>' +
          '<span>' + escapeHtml(info.message) + '</span>' +
        '</div>' +
        '<div class="answer-actions">' +
          (info.showSettings
            ? '<button class="btn primary small" type="button" data-thread-action="open-settings">Open user settings</button>'
            : '') +
          '<button class="btn ghost small" type="button" data-thread-action="retry-followup">Try again</button>' +
        '</div>' +
      '</article>'
    );
  }

  function renderThread() {
    if (!answerBody || !currentThread || !currentThread.entries.length) return;
    var entries = currentThread.entries;
    var html = '<div class="qa-thread">' + renderThreadEntry(entries[0]);
    var rest = entries.slice(1);
    if (rest.length || currentThread.status) {
      html += '<div class="thread-followups">';
      rest.forEach(function (entry) {
        html += renderThreadEntry(entry);
      });
      if (currentThread.status) html += renderThreadStatus(currentThread.status);
      html += '</div>';
    }
    html += '</div>';
    answerBody.innerHTML = html;
    bindThreadActions();
  }

  function copyEntryAnswer(entry) {
    if (!entry) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(entry.text).then(function () {
        toast('Answer copied.', 'success');
      }, function () {
        toast('Copying is not allowed in this browser.', 'error');
      });
    } else {
      toast('Copying is not available in this browser.', 'error');
    }
  }

  function bindThreadActions() {
    if (!answerBody) return;
    $$('[data-thread-action]', answerBody).forEach(function (button) {
      button.addEventListener('click', function () {
        var action = button.getAttribute('data-thread-action');
        var key = button.getAttribute('data-entry-key');
        var entry = key ? currentEntryByKey(key) : null;
        if (action === 'copy') {
          copyEntryAnswer(entry);
          return;
        }
        if (action === 'delete') {
          if (entry) openDeleteConfirm(entry);
          return;
        }
        if (action === 'reanswer') {
          if (entry) startReanswer(entry);
          return;
        }
        if (action === 'cancel-reanswer') {
          if (activeController) activeController.abort();
          return;
        }
        if (action === 'cancel-followup') {
          if (activeController) {
            activeController.abort();
            return;
          }
          if (currentThread && currentThread.status && currentThread.status.kind === 'pending') {
            var pendingQuestion = currentThread.status.question;
            askRun += 1;
            currentThread.status = { kind: 'cancelled', question: pendingQuestion };
            renderThread();
          }
          return;
        }
        if (action === 'retry-followup') {
          var question = currentThread && currentThread.status ? currentThread.status.question : '';
          if (question) askFollowUp(question);
          return;
        }
        if (action === 'open-settings') openSettings('ai');
      });
    });
  }

  function mergeServerFollowUps(thread, list) {
    if (!thread || !thread.entries.length) return;
    var root = thread.entries[0];
    var existing = thread.entries.slice(1);
    var existingById = {};
    var localEntries = [];
    existing.forEach(function (entry) {
      if (entry.id && !entry.localOnly) existingById[entry.id] = entry;
      else localEntries.push(entry);
    });
    var seen = {};
    var merged = (list || []).map(function (followUp) {
      if (!followUp || !followUp.id) return null;
      seen[followUp.id] = true;
      var existingEntry = existingById[followUp.id];
      if (!existingEntry) return entryFromServerFollowUp(followUp);
      existingEntry.question = followUp.question || existingEntry.question;
      existingEntry.text = followUp.answer || existingEntry.text;
      var serverGuidelines = normalizeGuidelines(followUp.guidelines);
      if (serverGuidelines) existingEntry.guidelines = serverGuidelines;
      existingEntry.canModify = Boolean(followUp.mine);
      existingEntry.reanswersRemaining = remainingReanswers(followUp);
      existingEntry.eyebrow = followUp.mine ? 'Your follow-up' : 'Follow-up · ' + (followUp.author || 'reader');
      existingEntry.eyebrowHtml = followUp.mine
        ? ''
        : escapeHtml('Follow-up · ') + userNameHtml(followUp.author || 'reader', followUp.authorRole);
      existingEntry.meta = 'Answered by Dr. Martin · ' + formatDate(followUp.createdAt);
      existingEntry.localOnly = false;
      return existingEntry;
    }).filter(Boolean);
    Object.keys(existingById).forEach(function (id) {
      if (!seen[id]) merged.push(existingById[id]);
    });
    localEntries.forEach(function (entry) {
      if (merged.indexOf(entry) < 0) merged.push(entry);
    });
    thread.entries = [root].concat(merged);
  }

  function loadThreadFollowUps(thread) {
    if (!thread || !thread.serverBacked || !thread.rootId) return;
    if (!ADM.auth || typeof ADM.auth.listFollowUps !== 'function') return;
    thread.loadRun += 1;
    var run = thread.loadRun;
    ADM.auth.listFollowUps(thread.rootId).then(function (list) {
      if (currentThread !== thread || run !== thread.loadRun) return;
      mergeServerFollowUps(thread, list);
      renderThread();
    }).catch(function () {
      /* keep the root visible even if the follow-ups cannot be loaded yet */
    });
  }

  function showAnswer(opts) {
    abortActiveAi();
    var root = createRootEntry(opts || {});
    var thread = {
      rootId: root.id,
      serverBacked: Boolean(root.id && !root.localOnly),
      entries: [root],
      status: null,
      loadRun: 0,
      rootReadyPromise: null
    };
    if (root.id) {
      localFollowUpsFor(root.id).forEach(function (record) {
        thread.entries.push(entryFromLocalFollowUp(record));
      });
    }
    currentThread = thread;
    guidelinesRun += 1;
    showQAAnswer();
    renderThread();
    if (thread.serverBacked) loadThreadFollowUps(thread);
  }

  function buildThreadHistory(beforeKey) {
    if (!currentThread || !currentThread.entries) return [];
    var items = [];
    for (var i = 0; i < currentThread.entries.length; i += 1) {
      var entry = currentThread.entries[i];
      if (beforeKey && entry.key === beforeKey) break;
      if (!entry.question || !entry.text) continue;
      items.push({ question: entry.question, answer: entry.text });
    }
    return items;
  }

  function applySavedRoot(thread, saved) {
    if (!thread || !thread.entries.length || !saved || !saved.answer) return;
    var root = thread.entries[0];
    var answer = saved.answer;
    root.id = answer.id || root.id;
    root.localOnly = Boolean(saved.localOnly || String(root.id).indexOf('h-') === 0);
    root.canModify = Boolean(root.id);
    root.reanswersRemaining = root.canModify ? remainingReanswers(answer) : 0;
    var savedGuidelines = normalizeGuidelines(answer.guidelines);
    if (savedGuidelines) root.guidelines = savedGuidelines;
    if (root.localOnly && answer.createdAt) {
      root.meta = 'Saved on this device · ' + formatDate(answer.createdAt);
    }
    thread.rootId = root.id;
    thread.serverBacked = Boolean(root.id && !root.localOnly);
    if (currentThread === thread) {
      renderThread();
      syncHeroPlaceholder();
    }
    if (!savedGuidelines && root.guidelines && root.id) {
      persistGeneratedGuidelines(root.id, root.localOnly, root.guidelines).then(function (stored) {
        if (!stored) return;
        root.guidelines = stored;
        if (currentThread === thread) renderThread();
      });
    }
  }

  function removeEntryFromThread(thread, entry) {
    if (!thread || !entry) return;
    thread.entries = thread.entries.filter(function (item) {
      return item.key !== entry.key;
    });
  }

  function saveLocalFollowUpEntry(thread, entry) {
    entry.localOnly = true;
    entry.canModify = true;
    entry.reanswersRemaining = MAX_REANSWERS;
    entry.id = 'hf-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    var at = new Date().toISOString();
    entry.meta = 'Answered by Dr. Martin · ' + formatDate(at);
    if (thread.rootId) {
      storeLocalFollowUp(thread.rootId, {
        id: entry.id,
        question: entry.question,
        answer: entry.text,
        guidelines: entry.guidelines,
        reanswers: 0,
        at: at
      });
    }
    if (currentThread === thread) renderThread();
  }

  function persistFollowUp(thread, entry, result) {
    var guidelines = normalizeGuidelines(result.guidelines);
    var user = ADM.auth.getUser();
    var canShare = Boolean(
      user && thread.serverBacked && thread.rootId &&
      String(thread.rootId).indexOf('h-') !== 0
    );
    if (canShare) {
      ADM.auth.saveFollowUp(thread.rootId, entry.question, result.text, guidelines).then(function (saved) {
        var followUp = saved && saved.followUp ? saved.followUp : null;
        if (!followUp) throw new Error('The server did not return the follow-up.');
        entry.id = followUp.id;
        entry.localOnly = false;
        entry.canModify = Boolean(followUp.mine);
        entry.reanswersRemaining = remainingReanswers(followUp);
        var storedGuidelines = normalizeGuidelines(followUp.guidelines);
        if (storedGuidelines) entry.guidelines = storedGuidelines;
        entry.meta = 'Answered by Dr. Martin · ' + formatDate(followUp.createdAt);
        entry.eyebrow = followUp.mine ? 'Your follow-up' : 'Follow-up · ' + (followUp.author || 'reader');
        entry.eyebrowHtml = followUp.mine
          ? ''
          : escapeHtml('Follow-up · ') + userNameHtml(followUp.author || 'reader', followUp.authorRole);
        if (currentThread === thread) renderThread();
        if (!storedGuidelines && entry.guidelines) {
          persistGeneratedGuidelines(entry.id, false, entry.guidelines).then(function (stored) {
            if (!stored) return;
            entry.guidelines = stored;
            if (currentThread === thread) renderThread();
          });
        }
      }).catch(function () {
        saveLocalFollowUpEntry(thread, entry);
        toast('That follow-up could not be saved to the shared list. Check the connection to the server.', 'error');
      });
      return;
    }

    saveLocalFollowUpEntry(thread, entry);
  }

  function updateLocalReansweredEntry(thread, entry, result) {
    var guidelines = normalizeGuidelines(result.guidelines);
    entry.text = result.text;
    entry.guidelines = guidelines;
    entry.reanswersRemaining = Math.max(0, (Number(entry.reanswersRemaining) || 0) - 1);
    delete entry.busy;
    var used = MAX_REANSWERS - entry.reanswersRemaining;

    if (entry.isFollowUp) {
      var threadId = thread.rootId;
      if (threadId && entry.id) {
        var records = localFollowUpsFor(threadId);
        var record = records.filter(function (item) {
          return item.id === entry.id;
        })[0] || null;
        if (record) {
          record.answer = result.text;
          record.guidelines = guidelines;
          record.reanswers = Math.max(Number(record.reanswers) || 0, used);
          updateLocalFollowUp(threadId, entry.id, record);
        }
      }
      uncacheGuidelinesFor(entry.id);
      return true;
    }

    var updated = null;
    history = history.map(function (item) {
      if (item.id !== entry.id) return item;
      item.answer = result.text;
      item.guidelines = guidelines;
      item.reanswers = Math.max(Number(item.reanswers) || 0, used);
      updated = item;
      return item;
    });
    if (!updated) {
      renderQAList();
      renderHome();
      if (currentThread === thread) {
        showQAList(false);
        toast('That question is no longer saved on this device.', 'error');
      }
      return false;
    }
    writeJSON(STORAGE.history, history);
    uncacheGuidelinesFor(entry.id);
    renderQAList();
    renderHome();
    return true;
  }

  function saveReansweredEntry(thread, entry, result) {
    var guidelines = normalizeGuidelines(result.guidelines);
    if (entry.localOnly || String(entry.id).indexOf('h-') === 0 || String(entry.id).indexOf('hf-') === 0) {
      var updatedLocal = updateLocalReansweredEntry(thread, entry, result);
      if (!updatedLocal) return;
      if (currentThread === thread) renderThread();
      toast('Answer updated — ' + entry.reanswersRemaining + ' left.', 'success');
      return;
    }

    ADM.auth.reanswerAnswer(entry.id, result.text, guidelines).then(function (saved) {
      var answer = saved && saved.answer ? saved.answer : null;
      if (!answer) throw new Error('The server did not return the updated answer.');
      entry.text = answer.answer;
      entry.guidelines = normalizeGuidelines(answer.guidelines);
      entry.reanswersRemaining = remainingReanswers(answer);
      delete entry.busy;
      uncacheGuidelinesFor(entry.id);
      feed.items.forEach(function (item) {
        if (item.id !== entry.id) return;
        item.answer = answer.answer;
        item.guidelines = answer.guidelines;
        item.reanswerCount = answer.reanswerCount;
        item.reanswersRemaining = answer.reanswersRemaining;
      });
      cacheFeedGuidelines(entry.id, answer.guidelines);
      renderQAList();
      renderHome();
      if (currentThread === thread) renderThread();
      toast('Answer updated — ' + entry.reanswersRemaining + ' left.', 'success');
    }).catch(function (err) {
      delete entry.busy;
      if (err && err.code === 'answer_not_found') {
        if (entry.isFollowUp) {
          removeEntryFromThread(thread, entry);
          if (currentThread === thread) renderThread();
          toast('That follow-up no longer exists.', 'error');
          return;
        }
        feed.items = feed.items.filter(function (item) {
          return item.id !== entry.id;
        });
        feed.total = Math.max(0, feed.total - 1);
        uncacheGuidelinesFor(entry.id);
        renderQAList();
        renderHome();
        if (currentThread === thread) showQAList(false);
        toast('That question no longer exists.', 'error');
        return;
      }
      if (err && err.code === 'reanswer_limit_reached') {
        entry.reanswersRemaining = 0;
        if (currentThread === thread) renderThread();
        toast(err.message || 'This question has already been answered again 5 times.', 'error');
        return;
      }
      if (currentThread === thread) renderThread();
      if (err && err.code === 'invalid_session') {
        toast('Your session expired — log in again to retry this question.', 'error');
        return;
      }
      toast((err && err.message) || 'Could not answer the question again. Try again.', 'error');
    });
  }

  function startReanswer(entry) {
    if (!entry || !entry.id || !entry.canModify || entry.busy) return;
    if (entry.reanswersRemaining <= 0) {
      toast('This question has already been answered again 5 times.', 'error');
      return;
    }
    if (!entry.localOnly && !ADM.auth.getUser()) {
      promptLogin('Log in again to retry this question.');
      return;
    }
    var thread = currentThread;
    if (!thread) return;
    abortActiveAi();
    var run = ++askRun;
    ai.whenReady().then(function (settings) {
      if (run !== askRun) return;
      if (!ai.isConfigured(settings)) {
        toast('Add an API key in User settings to answer questions again.', 'error');
        openSettings('ai');
        return;
      }
      if (currentThread !== thread || !currentEntryByKey(entry.key)) return;
      entry.busy = { message: 'Dr. Martin is reading your question again…' };
      renderThread();
      var controller = new AbortController();
      activeController = controller;
      var timedOut = false;
      var timer = setTimeout(function () {
        timedOut = true;
        controller.abort();
      }, 45000);
      var account = ADM.auth.getUser();
      ai.ask(entry.question, {
        settings: settings,
        signal: controller.signal,
        readerName: account ? account.username : '',
        history: buildThreadHistory(entry.key)
      }).then(function (result) {
        clearTimeout(timer);
        if (activeController !== controller) return;
        activeController = null;
        saveReansweredEntry(thread, entry, result);
      }).catch(function (err) {
        clearTimeout(timer);
        if (activeController !== controller) return;
        activeController = null;
        delete entry.busy;
        if (currentThread === thread) renderThread();
        if (err && err.name === 'AbortError') {
          if (timedOut) {
            var timeoutInfo = ai.describeError({ code: 'timeout' });
            toast(timeoutInfo.message, 'error');
          } else {
            toast('Cancelled — showing the previous answer.', 'info');
          }
          return;
        }
        var info = ai.describeError(err);
        toast(info.message || 'Could not answer the question again.', 'error');
      });
    }).catch(function () {
      delete entry.busy;
      if (currentThread === thread) renderThread();
      toast('Could not answer the question again. Try again.', 'error');
    });
  }

  function askFollowUp(rawQuestion) {
    var question = String(rawQuestion || '').trim();
    if (!question) {
      toast('Type a follow-up question first.', 'error');
      heroInput.focus();
      return;
    }
    var thread = currentThread;
    if (!thread || !thread.entries || !thread.entries.length) {
      askQuestion(question);
      return;
    }
    abortActiveAi();
    var run = ++askRun;
    thread.status = { kind: 'pending', question: question, message: 'Dr. Martin is reading your follow-up…' };
    renderThread();
    syncHeroPlaceholder();
    var ready = thread.rootReadyPromise ? Promise.resolve(thread.rootReadyPromise) : Promise.resolve();
    ready.then(function () {
      if (run !== askRun || currentThread !== thread) return;
      return ai.whenReady().then(function (settings) {
        if (run !== askRun || currentThread !== thread) return;
        if (!ai.isConfigured(settings)) {
          thread.status = { kind: 'setup', question: question };
          renderThread();
          return;
        }
        if (!thread.status || thread.status.kind !== 'pending') {
          thread.status = { kind: 'pending', question: question, message: 'Dr. Martin is reading your follow-up…' };
        }
        renderThread();
        var controller = new AbortController();
        activeController = controller;
        var timedOut = false;
        var timer = setTimeout(function () {
          timedOut = true;
          controller.abort();
        }, 45000);
        var account = ADM.auth.getUser();
        ai.ask(question, {
          settings: settings,
          signal: controller.signal,
          readerName: account ? account.username : '',
          history: buildThreadHistory(null)
        }).then(function (result) {
          clearTimeout(timer);
          if (activeController !== controller) return;
          activeController = null;
          if (currentThread !== thread) return;
          thread.status = null;
          var entry = {
            key: nextEntryKey(),
            id: null,
            question: question,
            text: result.text,
            eyebrow: 'Your follow-up',
            meta: 'Answered by Dr. Martin',
            guidelines: normalizeGuidelines(result.guidelines),
            canModify: false,
            localOnly: true,
            reanswersRemaining: 0,
            isFollowUp: true
          };
          thread.entries.push(entry);
          renderThread();
          persistFollowUp(thread, entry, result);
        }).catch(function (err) {
          clearTimeout(timer);
          if (activeController !== controller) return;
          activeController = null;
          if (currentThread !== thread) return;
          if (err && err.name === 'AbortError') {
            if (timedOut) {
              thread.status = { kind: 'error', question: question, error: { code: 'timeout' } };
            } else {
              thread.status = { kind: 'cancelled', question: question };
            }
          } else {
            thread.status = { kind: 'error', question: question, error: err };
          }
          renderThread();
        });
      });
    }).catch(function () {
      if (run !== askRun || currentThread !== thread) return;
      thread.status = { kind: 'error', question: question, error: null };
      renderThread();
    });
  }

  function saveHistoryGuidelines(id, guidelines) {
    if (!id) return null;
    var normalized = normalizeGuidelines(guidelines);
    if (!normalized) return null;
    var found = false;
    history.forEach(function (entry) {
      if (entry.id === id) {
        entry.guidelines = normalized;
        found = true;
      }
    });
    if (found) writeJSON(STORAGE.history, history);

    var map = readLocalFollowUpMap();
    var mapChanged = false;
    Object.keys(map).forEach(function (threadId) {
      var list = map[threadId];
      if (!Array.isArray(list)) return;
      list.forEach(function (record) {
        if (!record || record.id !== id) return;
        record.guidelines = normalized;
        found = true;
        mapChanged = true;
      });
    });
    if (mapChanged) writeLocalFollowUpMap(map);
    return found ? normalized : null;
  }

  function cacheFeedGuidelines(id, guidelines) {
    var normalized = normalizeGuidelines(guidelines);
    if (!id || !normalized) return;
    if (feed && Array.isArray(feed.items)) {
      feed.items.forEach(function (item) {
        if (item.id === id) item.guidelines = normalized;
      });
    }
  }

  function cacheThreadGuidelines(id, guidelines) {
    if (!id || !currentThread) return;
    var normalized = normalizeGuidelines(guidelines);
    currentThread.entries.forEach(function (entry) {
      if (entry.id === id && normalized) entry.guidelines = normalized;
    });
  }

  function persistGeneratedGuidelines(id, localOnly, guidelines) {
    var normalized = normalizeGuidelines(guidelines);
    if (!normalized) return Promise.resolve(null);

    if (localOnly || (id && (String(id).indexOf('h-') === 0 || String(id).indexOf('hf-') === 0))) {
      return Promise.resolve(saveHistoryGuidelines(id, normalized) || normalized);
    }
    if (!id) return Promise.resolve(normalized);

    if (!ADM.auth.getUser()) {
      cacheThreadGuidelines(id, normalized);
      return Promise.resolve(cacheGuidelinesFor(id, normalized));
    }

    return ADM.auth.saveGuidelines(id, normalized).then(function (saved) {
      var stored = saved && saved.answer ? normalizeGuidelines(saved.answer.guidelines) : null;
      if (!stored) stored = normalized;
      cacheFeedGuidelines(id, stored);
      cacheThreadGuidelines(id, stored);
      uncacheGuidelinesFor(id);
      return stored;
    }).catch(function () {
      cacheGuidelinesFor(id, normalized);
      cacheThreadGuidelines(id, normalized);
      toast('Guidelines were generated but could not be saved to the shared answer.', 'error');
      return normalized;
    });
  }

  function openGuidelinesModal(entryKey) {
    if (!currentThread) {
      renderGuidelines(null);
      openModal(guidelinesModal);
      return;
    }
    var entry = entryKey ? currentEntryByKey(entryKey) : currentThread.entries[0];
    if (!entry) {
      renderGuidelines(null);
      openModal(guidelinesModal);
      return;
    }
    if (entry.guidelines || !entry.question || !entry.text) {
      renderGuidelines(entry.guidelines);
      openModal(guidelinesModal);
      return;
    }

    var run = ++guidelinesRun;
    var question = entry.question;
    var answer = entry.text;
    var targetId = entry.id;
    var targetLocalOnly = entry.localOnly;
    var history = entry.isFollowUp ? buildThreadHistory(entry.key) : [];
    showGuidelinesLoading();
    openModal(guidelinesModal);

    ADM.ai.whenReady().then(function (settings) {
      if (run !== guidelinesRun) return;
      if (!ADM.ai.isConfigured(settings)) {
        renderGuidelines(null);
        return;
      }
      return ADM.ai.generateGuidelines(question, answer, { settings: settings, history: history }).then(function (generated) {
        if (!generated) {
          if (run === guidelinesRun) renderGuidelines(null);
          return;
        }
        if (run === guidelinesRun) {
          entry.guidelines = generated;
          renderGuidelines(generated);
        }
        return persistGeneratedGuidelines(targetId, targetLocalOnly, generated).then(function (stored) {
          if (!stored || run !== guidelinesRun) return;
          entry.guidelines = stored;
          renderGuidelines(stored);
        });
      }).catch(function () {
        if (run !== guidelinesRun) return;
        renderGuidelines(null);
      });
    }).catch(function () {
      if (run !== guidelinesRun) return;
      renderGuidelines(null);
    });
  }

  function openDeleteConfirm(entry) {
    if (!deleteModal || !entry || !entry.id) return;
    var isFollowUp = Boolean(entry.isFollowUp);
    pendingDelete = {
      id: entry.id,
      local: Boolean(entry.localOnly),
      isFollowUp: isFollowUp,
      entryKey: entry.key,
      threadId: currentThread ? currentThread.rootId : null,
      label: isFollowUp ? 'Delete follow-up' : 'Delete question'
    };
    if (deleteLead) {
      if (pendingDelete.local) {
        deleteLead.textContent = isFollowUp
          ? 'This removes the follow-up and its answer from this browser. This cannot be undone.'
          : 'This removes the question and its answer from this browser. This cannot be undone.';
      } else {
        deleteLead.textContent = isFollowUp
          ? 'This removes the follow-up and its answer from the shared Q&A for everyone. This cannot be undone.'
          : 'This removes the question, its answer, and its follow-ups from the shared Q&A for everyone. This cannot be undone.';
      }
    }
    if (deleteTarget) {
      deleteTarget.innerHTML = entry.question ? formatQuestion(entry.question) : '';
      deleteTarget.hidden = !entry.question;
    }
    if (confirmDeleteButton) {
      confirmDeleteButton.disabled = false;
      confirmDeleteButton.textContent = pendingDelete.label;
    }
    openModal(deleteModal);
  }

  if (confirmDeleteButton) {
    confirmDeleteButton.addEventListener('click', function () {
      if (!pendingDelete) return;
      var info = pendingDelete;
      var id = info.id;
      var label = info.label || 'Delete question';

      function removeFollowUpEntry() {
        if (!currentThread) return;
        var hadEntry = currentThread.entries.some(function (entry) {
          return entry.key === info.entryKey;
        });
        if (!hadEntry) return;
        currentThread.entries = currentThread.entries.filter(function (entry) {
          return entry.key !== info.entryKey;
        });
        renderThread();
      }

      function removeRootFromFeed() {
        feed.items = feed.items.filter(function (entry) {
          return entry.id !== id;
        });
        feed.total = Math.max(0, feed.total - 1);
      }

      if (info.local) {
        pendingDelete = null;
        closeModal(deleteModal);
        uncacheGuidelinesFor(id);
        if (info.isFollowUp) {
          if (info.threadId) removeLocalFollowUp(info.threadId, id);
          removeFollowUpEntry();
          toast('Follow-up deleted.', 'success');
          return;
        }
        history = history.filter(function (entry) {
          return entry.id !== id;
        });
        writeJSON(STORAGE.history, history);
        removeLocalFollowUpsForThread(id);
        renderQAList();
        renderHome();
        showQAList(false);
        toast('Question deleted.', 'success');
        return;
      }

      confirmDeleteButton.disabled = true;
      confirmDeleteButton.textContent = 'Deleting…';

      ADM.auth.deleteAnswer(id).then(function () {
        pendingDelete = null;
        closeModal(deleteModal);
        uncacheGuidelinesFor(id);
        if (info.isFollowUp) {
          removeFollowUpEntry();
          toast('Follow-up deleted.', 'success');
          return;
        }
        removeRootFromFeed();
        removeLocalFollowUpsForThread(id);
        renderQAList();
        renderHome();
        showQAList(false);
        toast('Question deleted.', 'success');
        var first = qaList && qaList.querySelector('.qa-item');
        if (first) first.focus();
      }).catch(function (err) {
        if (err && err.code === 'answer_not_found') {
          pendingDelete = null;
          closeModal(deleteModal);
          uncacheGuidelinesFor(id);
          if (info.isFollowUp) {
            removeFollowUpEntry();
            toast('That follow-up no longer exists.', 'error');
            return;
          }
          removeRootFromFeed();
          removeLocalFollowUpsForThread(id);
          renderQAList();
          renderHome();
          showQAList(false);
          toast('That question no longer exists.', 'error');
          return;
        }
        confirmDeleteButton.disabled = false;
        confirmDeleteButton.textContent = label;
        if (err && err.code === 'invalid_session') {
          toast('Please log in again to delete this question.', 'error');
          return;
        }
        toast((err && err.message) || 'Could not delete the question. Try again.', 'error');
      });
    });
  }

  function showPending(question, message) {
    currentThread = null;
    guidelinesRun += 1;
    showQAAnswer();
    answerBody.innerHTML =
      answerHead(question, 'Your question') +
      '<div class="typing" role="status">' +
        '<span class="dot"></span><span class="dot"></span><span class="dot"></span>' +
        '<span class="typing-text">' + escapeHtml(message || 'Dr. Martin is reading your question…') + '</span>' +
      '</div>' +
      '<div class="answer-actions"><button class="btn ghost small" type="button" id="cancel-ask">Cancel</button></div>';

    var cancelButton = $('#cancel-ask');
    if (cancelButton) {
      cancelButton.addEventListener('click', function () {
        if (activeController) activeController.abort();
      });
    }
  }

  function showSetup(question, fallback) {
    currentThread = null;
    guidelinesRun += 1;
    showQAAnswer();
    answerBody.innerHTML =
      answerHead(question, 'Your question') +
      '<div class="notice">' +
        '<strong class="notice-title">No AI key configured yet</strong>' +
        '<span>Add an API key in User settings and Dr. Martin can answer new questions. Archived answers work without a key.</span>' +
      '</div>' +
      '<div class="answer-actions">' +
        '<button class="btn primary small" type="button" id="answer-open-settings">Open user settings</button>' +
        (fallback ? '<button class="btn ghost small" type="button" id="answer-use-archive">Show archived answer</button>' : '') +
      '</div>';
    bindAnswerActions(question, fallback);
  }

  function showError(question, err, fallback) {
    var info = ai.describeError(err);
    currentThread = null;
    guidelinesRun += 1;
    showQAAnswer();
    answerBody.innerHTML =
      answerHead(question, 'Your question') +
      '<div class="notice error">' +
        '<strong class="notice-title">' + escapeHtml(info.title) + '</strong>' +
        '<span>' + escapeHtml(info.message) + '</span>' +
      '</div>' +
      '<div class="answer-actions">' +
        (info.showSettings ? '<button class="btn primary small" type="button" id="answer-open-settings">Open user settings</button>' : '') +
        '<button class="btn ghost small" type="button" id="answer-retry">Try again</button>' +
        (fallback ? '<button class="btn ghost small" type="button" id="answer-use-archive">Show archived answer</button>' : '') +
      '</div>';
    bindAnswerActions(question, fallback);
  }

  function pushHistory(question, answer, guidelines) {
    var entry = {
      id: 'h-' + Date.now(),
      question: question,
      answer: answer,
      guidelines: normalizeGuidelines(guidelines),
      reanswers: 0,
      at: new Date().toISOString()
    };
    history.unshift(entry);
    history = history.slice(0, MAX_HISTORY);
    writeJSON(STORAGE.history, history);
    renderQAList();
    renderHome();
    return entry;
  }

  function recordAnswer(question, answer, guidelines) {
    if (!ADM.auth.getUser()) {
      var entry = pushHistory(question, answer, guidelines);
      return Promise.resolve({
        answer: {
          id: entry.id,
          question: entry.question,
          answer: entry.answer,
          guidelines: entry.guidelines,
          createdAt: entry.at
        },
        duplicate: false,
        updated: false,
        localOnly: true
      });
    }

    return ADM.auth.saveAnswer(question, answer, guidelines).then(function (saved) {
      loadFeed(true, { quiet: true });
      return saved;
    }).catch(function () {
      toast('That answer could not be saved to your account. Check the connection to the server.', 'error');
      return null;
    });
  }

  function renderQAList() {
    var signedIn = Boolean(ADM.auth.getUser());

    var written = signedIn
      ? feed.items.map(function (entry) {
        var meta = (entry.mine ? 'You' : entry.author) + ' · ' + formatDate(entry.createdAt);
        return {
          id: entry.id,
          question: entry.question,
          kind: 'question',
          meta: meta,
          metaHtml: entry.mine
            ? escapeHtml(meta)
            : userNameHtml(entry.author, entry.authorRole) + escapeHtml(' · ' + formatDate(entry.createdAt))
        };
      })
      : history.map(function (entry) {
        return {
          id: entry.id,
          question: entry.question,
          kind: 'history',
          meta: 'Saved on this device · ' + formatDate(entry.at)
        };
      }).concat(feed.items.map(function (entry) {
        var meta = entry.author + ' · ' + formatDate(entry.createdAt);
        return {
          id: entry.id,
          question: entry.question,
          kind: 'question',
          meta: meta,
          metaHtml: userNameHtml(entry.author, entry.authorRole) + escapeHtml(' · ' + formatDate(entry.createdAt))
        };
      }));

    var items = written.concat(ADM.seedQA.map(function (entry) {
      return {
        id: entry.id,
        question: entry.question,
        kind: 'seed',
        meta: 'Archive · ' + (entry.author || 'reader')
      };
    }));

    qaList.innerHTML = items.map(function (item) {
      return (
        '<li><button class="qa-item" type="button" data-qa-id="' + escapeHtml(item.id) + '" data-qa-kind="' + item.kind + '">' +
          '<span class="qa-item-question">' + formatQuestion(item.question) + '</span>' +
          '<span class="qa-item-meta">' + (item.metaHtml || escapeHtml(item.meta)) + '</span>' +
        '</button></li>'
      );
    }).join('');

    renderFeedStatus();
  }

  function renderFeedStatus() {
    if (!qaList) return;
    var status = $('#qa-feed-status');
    if (!status) {
      status = document.createElement('div');
      status.id = 'qa-feed-status';
      status.className = 'qa-feed-status';
      qaList.insertAdjacentElement('afterend', status);
    }

    if (feed.error) {
      status.innerHTML = '<p class="qa-feed-note">The shared question list could not be loaded.</p>' +
        '<button class="btn ghost small" type="button" id="qa-feed-retry">Try again</button>';
      var retry = $('#qa-feed-retry');
      if (retry) {
        retry.addEventListener('click', function () {
          loadFeed(true);
        });
      }
      return;
    }

    var remaining = feed.total - feed.items.length;
    if (remaining > 0) {
      status.innerHTML = '<button class="btn ghost small" type="button" id="qa-feed-more">Show older questions (' +
        remaining + ')</button>';
      var more = $('#qa-feed-more');
      if (more) {
        more.addEventListener('click', function () {
          more.disabled = true;
          loadFeed(false);
        });
      }
      return;
    }

    status.innerHTML = feed.loaded && feed.total
      ? '<p class="qa-feed-note">' + feed.total + (feed.total === 1 ? ' answer' : ' answers') + ' from the community so far.</p>'
      : '';
  }

  /* ----------------------------------------------------------------- home */

  var homeLatest = $('#home-latest');
  var homeNews = $('#home-news');
  var homeAsk = $('#home-ask');

  function latestAnswer() {
    var user = ADM.auth.getUser();

    var mine = feed.items.filter(function (entry) {
      return entry.mine;
    })[0];
    if (user && mine) {
      return {
        question: mine.question,
        text: mine.answer,
        eyebrow: 'Your last answer',
        meta: 'Answered ' + formatDate(mine.createdAt),
        id: mine.id,
        canDelete: true,
        reanswersRemaining: remainingReanswers(mine),
        guidelines: mine.guidelines
      };
    }

    if (!user && history.length) {
      var local = history[0];
      return {
        question: local.question,
        text: local.answer,
        eyebrow: 'Your last answer',
        meta: 'Saved on this device · ' + formatDate(local.at),
        id: local.id,
        canDelete: true,
        localOnly: true,
        reanswersRemaining: remainingReanswers(local),
        guidelines: local.guidelines
      };
    }

    if (feed.items.length) {
      var shared = feed.items[0];
      return {
        question: shared.question,
        text: shared.answer,
        eyebrow: 'Latest from the Q&A',
        meta: 'Asked by ' + shared.author + ' · ' + formatDate(shared.createdAt),
        metaHtml: escapeHtml('Asked by ') + userNameHtml(shared.author, shared.authorRole) +
          escapeHtml(' · ' + formatDate(shared.createdAt)),
        id: shared.id,
        canDelete: shared.mine,
        reanswersRemaining: remainingReanswers(shared),
        guidelines: shared.guidelines
      };
    }

    var seed = ADM.seedQA[0];
    if (!seed) return null;
    return {
      question: seed.question,
      text: seed.answer,
      eyebrow: 'From the archive',
      meta: 'Archived answer · ' + (seed.author || 'reader'),
      id: seed.id,
      guidelines: seed.guidelines
    };
  }

  var latestPreviewSource = '';

  function previewText(text) {
    var paragraphs = String(text || '').split(/\n{2,}/).map(function (block) {
      return block.trim();
    }).filter(function (block) {
      if (!block) return false;
      if (/^hi\b[^\n]{0,24},?$/i.test(block)) return false;
      if (SIGN_OFF.test(block)) return false;
      return block !== ADM.letter.signature;
    });

    var joined = paragraphs.join('\n\n');
    if (ADM.markdown && typeof ADM.markdown.toPlainText === 'function') {
      joined = ADM.markdown.toPlainText(joined);
    }
    return joined.replace(/\s+/g, ' ').trim().slice(0, 4000);
  }

  function truncatePreview(text, max) {
    if (text.length <= max) return text;
    var cut = text.slice(0, max - 1);
    var space = cut.lastIndexOf(' ');
    if (space > 0 && cut.length - space < 24) cut = cut.slice(0, space);
    return cut.replace(/[,;:.\s]+$/, '') + '…';
  }

  function fitLatestPreview(source) {
    if (typeof source === 'string') latestPreviewSource = source;
    if (!homeLatest) return;
    var target = homeLatest.querySelector('.home-side-preview');
    if (!target) return;
    if (!latestPreviewSource) {
      target.textContent = '';
      return;
    }

    var singleColumn = typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 900px)').matches;
    if (singleColumn) {
      target.textContent = truncatePreview(latestPreviewSource, 420);
      return;
    }

    target.textContent = latestPreviewSource;
    var available = target.clientHeight;
    if (available <= 0) {
      target.textContent = truncatePreview(latestPreviewSource, 420);
      return;
    }
    if (target.scrollHeight <= available + 1) return;

    var lo = 0;
    var hi = latestPreviewSource.length;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      target.textContent = latestPreviewSource.slice(0, mid) + '…';
      if (target.scrollHeight <= available + 1) lo = mid;
      else hi = mid - 1;
    }
    target.textContent = truncatePreview(latestPreviewSource, lo + 1);
  }

  var homePreviewTimer = null;
  window.addEventListener('resize', function () {
    if (homePreviewTimer) clearTimeout(homePreviewTimer);
    homePreviewTimer = setTimeout(function () {
      homePreviewTimer = null;
      fitLatestPreview();
      refreshNewsToggles();
    }, 80);
  });

  function renderHome() {
    if (!homeLatest) return;

    var item = latestAnswer();
    if (item) {
      var source = previewText(item.text);
      homeLatest.innerHTML =
        '<p class="home-eyebrow">' + escapeHtml(item.eyebrow) + '</p>' +
        '<p class="home-side-question">' + formatQuestion(item.question) + '</p>' +
        '<p class="home-side-preview">' + escapeHtml(truncatePreview(source, 420)) + '</p>' +
        '<span class="home-side-meta">' + (item.metaHtml || escapeHtml(item.meta)) + '</span>' +
        '<button class="btn ghost small" type="button" id="home-latest-read">Read the answer</button>';
      fitLatestPreview(source);

      var readButton = $('#home-latest-read');
      if (readButton) {
        readButton.addEventListener('click', function () {
          activateTab('qa');
          showAnswer({
            question: item.question,
            text: item.text,
            eyebrow: item.eyebrow,
            eyebrowHtml: item.eyebrowHtml,
            meta: item.meta,
            metaHtml: item.metaHtml,
            id: item.id,
            canDelete: item.canDelete,
            localOnly: item.localOnly,
            reanswersRemaining: item.reanswersRemaining,
            guidelines: item.guidelines
          });
        });
      }
    } else {
      latestPreviewSource = '';
      homeLatest.innerHTML = '<p class="home-side-empty">No answers yet. Ask the first question above.</p>';
    }

    var answers = ADM.seedQA.length + feed.total + (ADM.auth.getUser() ? 0 : history.length);
    var answerStat = $('#home-stat-answers');
    var clubStat = $('#home-stat-clubs');
    var serviceStat = $('#home-stat-services');
    if (answerStat) answerStat.textContent = String(answers);
    if (clubStat) clubStat.textContent = String(allClubs().length);
    if (serviceStat) serviceStat.textContent = String(ADM.services.length);

    if (homeNews) {
      homeNews.innerHTML = allNews().slice(0, 2).map(newsArticleHtml).join('');
      refreshNewsToggles(homeNews);
    }
  }

  if (homeAsk) {
    homeAsk.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      heroInput.focus({ preventScroll: true });
    });
  }

  document.addEventListener('click', function (event) {
    var target = event.target.closest('[data-goto]');
    if (!target) return;
    var name = target.getAttribute('data-goto');
    if (!isViewName(name)) return;
    activateTab(name);
    if (name === 'qa') showQAList(false);
  });

  if (qaList) {
    qaList.addEventListener('click', function (event) {
      var button = event.target.closest('[data-qa-id]');
      if (!button) return;
      lastQuestionButton = button;
      var id = button.dataset.qaId;

      if (button.dataset.qaKind === 'question') {
        var shared = feed.items.filter(function (item) {
          return item.id === id;
        })[0];
        if (!shared) return;
        showAnswer({
          question: shared.question,
          text: shared.answer,
          eyebrow: shared.mine ? 'Your question' : 'Asked by ' + shared.author,
          eyebrowHtml: shared.mine
            ? ''
            : escapeHtml('Asked by ') + userNameHtml(shared.author, shared.authorRole),
          meta: 'Answered by Dr. Martin · ' + formatDate(shared.createdAt),
          id: shared.id,
          canDelete: shared.mine,
          reanswersRemaining: remainingReanswers(shared),
          guidelines: shared.guidelines
        });
        return;
      }

      if (button.dataset.qaKind === 'history') {
        var entry = history.filter(function (item) {
          return item.id === id;
        })[0];
        if (!entry) return;
        showAnswer({
          question: entry.question,
          text: entry.answer,
          eyebrow: 'Previous answer',
          meta: 'Saved on this device · ' + formatDate(entry.at),
          id: entry.id,
          canDelete: true,
          localOnly: true,
          reanswersRemaining: remainingReanswers(entry),
          guidelines: entry.guidelines
        });
        return;
      }

      var seed = ADM.seedQA.filter(function (item) {
        return item.id === id;
      })[0];
      if (!seed) return;
      showAnswer({
        question: seed.question,
        text: seed.answer,
        eyebrow: 'From the archive',
        meta: 'Archived answer · ' + (seed.author || 'reader'),
        id: seed.id,
        guidelines: seed.guidelines
      });
    });
  }

  var STOP_WORDS = {};
  ('the a an is are was were be been do does did how what when where who why will would can could should ' +
    'i me my we our you your it its that this these those to for of and or in on at with about any more ' +
    'get gets got help helps best good much many there here from').split(' ').forEach(function (word) {
    STOP_WORDS[word] = true;
  });

  function tokenize(text) {
    var matches = String(text || '').toLowerCase().match(/[a-z0-9']+/g) || [];
    var seen = {};
    return matches.filter(function (word) {
      if (word.length < 3 || STOP_WORDS[word] || seen[word]) return false;
      seen[word] = true;
      return true;
    });
  }

  function matchSeed(question) {
    var asked = tokenize(question);
    var best = null;
    var bestScore = 0;

    ADM.seedQA.forEach(function (entry) {
      var questionWords = tokenize(entry.question);
      var answerWords = tokenize(entry.answer);
      var score = 0;
      questionWords.forEach(function (word) {
        if (asked.indexOf(word) >= 0) score += 2;
      });
      answerWords.forEach(function (word) {
        if (asked.indexOf(word) >= 0) score += 1;
      });
      if (score > bestScore) {
        bestScore = score;
        best = entry;
      }
    });

    return bestScore >= 2 ? best : null;
  }

  var NON_ALNUM = (function () {
    try {
      return new RegExp('[^\\p{L}\\p{N}]+', 'gu');
    } catch (err) {
      return /[^a-z0-9]+/g;
    }
  })();

  // Two questions are duplicates when they differ only in punctuation,
  // whitespace or letter case ("Why run?!" and " why  RUN " both become "whyrun").
  function normalizeQuestionKey(text) {
    var value = String(text || '');
    if (typeof value.normalize === 'function') {
      try {
        value = value.normalize('NFKC');
      } catch (err) {
        /* engines without String.normalize */
      }
    }
    return value.toLowerCase().replace(NON_ALNUM, '');
  }

  function sharedDuplicateView(entry) {
    var date = formatDate(entry.createdAt);
    return {
      id: entry.id,
      canDelete: Boolean(entry.mine),
      question: entry.question,
      text: entry.answer,
      eyebrow: entry.mine ? 'Your earlier question' : 'Already answered',
      meta: entry.mine
        ? 'Answered by Dr. Martin · ' + date
        : 'Asked by ' + entry.author + ' · ' + date,
      metaHtml: entry.mine
        ? ''
        : escapeHtml('Asked by ') + userNameHtml(entry.author, entry.authorRole) + escapeHtml(' · ' + date),
      reanswersRemaining: remainingReanswers(entry),
      guidelines: entry.guidelines
    };
  }

  function findLocalDuplicate(question) {
    var key = normalizeQuestionKey(question);
    if (!key) return null;

    var seed = ADM.seedQA.filter(function (entry) {
      return normalizeQuestionKey(entry.question) === key;
    })[0];
    if (seed) {
      return {
        source: 'archive',
        view: {
          question: seed.question,
          text: seed.answer,
          eyebrow: 'From the archive',
          meta: 'Archived answer · ' + (seed.author || 'reader'),
          id: seed.id,
          guidelines: seed.guidelines
        }
      };
    }

    if (!ADM.auth.getUser()) {
      var local = history.filter(function (entry) {
        return normalizeQuestionKey(entry.question) === key;
      })[0];
      if (local) {
        return {
          source: 'history',
          view: {
            question: local.question,
            text: local.answer,
            eyebrow: 'Your earlier question',
            meta: 'Saved on this device · ' + formatDate(local.at),
            id: local.id,
            canDelete: true,
            localOnly: true,
            reanswersRemaining: remainingReanswers(local),
            guidelines: local.guidelines
          }
        };
      }
    }

    var shared = feed.items.filter(function (entry) {
      return normalizeQuestionKey(entry.question) === key;
    })[0];
    if (shared) return { source: 'shared', view: sharedDuplicateView(shared) };
    return null;
  }

  function findDuplicate(question) {
    var local = findLocalDuplicate(question);
    if (local) return Promise.resolve(local);

    if (!ADM.auth || typeof ADM.auth.findQuestion !== 'function') return Promise.resolve(null);
    return ADM.auth.findQuestion(question).then(function (entry) {
      return entry ? { source: 'shared', view: sharedDuplicateView(entry) } : null;
    }).catch(function () {
      return null;
    });
  }

  function askQuestion(rawQuestion) {
    var question = String(rawQuestion || '').trim();
    if (!question) {
      toast('Type a question first.', 'error');
      heroInput.focus();
      return;
    }

    abortActiveAi();
    currentThread = null;
    syncHeroPlaceholder();

    var run = ++askRun;
    ai.whenReady().then(function (settings) {
      if (run !== askRun) return;
      deliverQuestion(question, settings, run);
    });
  }

  function deliverQuestion(question, settings, run) {
    findDuplicate(question).then(function (duplicate) {
      if (run !== askRun) return;

      if (duplicate) {
        showAnswer(duplicate.view);
        toast('That question has been answered before — showing the earlier answer.', 'success');
        return;
      }

      var fallback = matchSeed(question);

      if (!ai.isConfigured(settings)) {
        if (fallback) {
          showAnswer({
            question: fallback.question,
            text: fallback.answer,
            eyebrow: 'From the archive',
            meta: 'Archived answer · ' + (fallback.author || 'reader') + ' — add an API key for new questions',
            id: fallback.id,
            guidelines: fallback.guidelines
          });
        } else {
          showSetup(question, null);
        }
        return;
      }

      showPending(question);

      var controller = new AbortController();
      activeController = controller;
      var timedOut = false;
      var timer = setTimeout(function () {
        timedOut = true;
        controller.abort();
      }, 45000);

      var account = ADM.auth.getUser();
      ai.ask(question, {
        settings: settings,
        signal: controller.signal,
        readerName: account ? account.username : ''
      })
        .then(function (result) {
          clearTimeout(timer);
          if (activeController !== controller) return;
          activeController = null;

          showAnswer({
            question: question,
            text: result.text,
            eyebrow: 'Dr. Martin answers',
            meta: 'Answered by Dr. Martin',
            guidelines: result.guidelines
          });
          var thread = currentThread;
          if (thread) {
            thread.rootReadyPromise = recordAnswer(question, result.text, result.guidelines).then(function (saved) {
              if (!saved) return null;
              if (saved.duplicate && saved.answer) {
                if (currentThread === thread) {
                  showAnswer(sharedDuplicateView(saved.answer));
                  toast('That question has been answered before — showing the earlier answer.', 'success');
                }
                return saved;
              }
              applySavedRoot(thread, saved);
              return saved;
            });
          }
        })
        .catch(function (err) {
          clearTimeout(timer);
          if (activeController !== controller) return;
          activeController = null;

          if (err && err.name === 'AbortError') {
            if (timedOut) {
              showError(question, { code: 'timeout' }, fallback);
            } else {
              showQAAnswer();
              answerBody.innerHTML =
                answerHead(question, 'Your question') +
                '<div class="notice"><strong>Request cancelled.</strong> Ask again whenever you are ready.</div>' +
                '<div class="answer-actions"><button class="btn ghost small" type="button" id="answer-retry">Try again</button></div>';
              bindAnswerActions(question, fallback);
            }
            return;
          }

          showError(question, err, fallback);
        });
    });
  }

  function runHeroSearch() {
    var question = heroInput.value.trim();
    if (!question) {
      toast('Type a question first.', 'error');
      heroInput.focus();
      return;
    }
    var followUp = isFollowUpMode();
    if (!followUp) activateTab('qa');
    var panel = tabPanels.qa;
    if (panel && panel.scrollIntoView) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (followUp) askFollowUp(question);
    else askQuestion(question);
  }

  heroForm.addEventListener('submit', function (event) {
    event.preventDefault();
    runHeroSearch();
  });

  /* ----------------------------------------------------------------- init */

  renderSoulEntries();
  renderClubs();
  renderNews();
  renderServices();
  renderGuidelines();
  renderQAList();
  renderHome();
  loadNews();
  applyAccount(ADM.auth.getUser());
  ADM.auth.restore().then(function (user) {
    if (user) applyAccount(user);
  });
  activateTab(tabFromHash(), { updateHash: false });
  syncHeroPlaceholder();

  if (readClubInviteFromUrl()) loadClubInvite();

  if (location.hash === '#guidelines') {
    openModal(guidelinesModal);
  }
})();
