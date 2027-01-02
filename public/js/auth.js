(function () {
  'use strict';

  var ADM = window.ADM;
  var SESSION_KEY = 'adm.session';

  function detectBase() {
    var override = '';
    if (typeof window.ADM_API_BASE === 'string') override = window.ADM_API_BASE.trim();
    if (!override) {
      try {
        override = String(localStorage.getItem('adm.api.base') || '').trim();
      } catch (err) {
        /* storage may be unavailable */
      }
    }
    if (override) return override.replace(/\/+$/, '');

    if (location.protocol === 'http:' || location.protocol === 'https:') return '';
    return 'http://127.0.0.1:8787';
  }

  var apiBase = detectBase();
  var session = readSession();
  var listeners = [];

  function AuthError(code, message, status) {
    this.name = 'AuthError';
    this.code = code;
    this.message = message;
    this.status = status || 0;
  }
  AuthError.prototype = Object.create(Error.prototype);
  AuthError.prototype.constructor = AuthError;

  function readSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && parsed.token && parsed.user ? parsed : null;
    } catch (err) {
      return null;
    }
  }

  function persist(next) {
    session = next;
    try {
      if (next) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (err) {
      /* private mode: the session still works for this page load */
    }
    listeners.forEach(function (fn) {
      try {
        fn(getUser());
      } catch (err) {
        /* keep other listeners running */
      }
    });
  }

  function getUser() {
    return session ? session.user : null;
  }

  function getToken() {
    return session ? session.token : '';
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.push(fn);
  }

  function request(pathname, options) {
    var opts = options || {};
    var headers = { 'Content-Type': 'application/json' };
    var token = getToken();
    if (token) headers.Authorization = 'Bearer ' + token;

    return fetch(apiBase + pathname, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body)
    }).catch(function () {
      throw new AuthError('offline', 'Cannot reach the account service.', 0);
    }).then(function (response) {
      return response.json().catch(function () {
        return null;
      }).then(function (payload) {
        if (!response.ok) {
          var error = (payload && payload.error) || {};
          throw new AuthError(error.code || 'request_failed', error.message || 'Request failed (HTTP ' + response.status + ').', response.status);
        }
        return payload || {};
      });
    });
  }

  function startSession(payload) {
    persist({ token: payload.token, user: payload.user, expiresAt: payload.expiresAt });
    return payload.user;
  }

  function register(email, username, password) {
    return request('/api/auth/register', {
      method: 'POST',
      body: { email: email, username: username, password: password }
    }).then(startSession);
  }

  function login(email, password) {
    return request('/api/auth/login', { method: 'POST', body: { email: email, password: password } })
      .then(startSession);
  }

  function logout() {
    var hadSession = Boolean(session);
    persist(null);
    if (!hadSession) return Promise.resolve();
    return request('/api/auth/logout', { method: 'POST' }).catch(function () {
      /* the local session is already gone; a stale server session expires on its own */
    });
  }

  function restore() {
    if (!session) return Promise.resolve(null);
    return request('/api/auth/me').then(function (payload) {
      persist({ token: session.token, user: payload.user, expiresAt: session.expiresAt });
      return payload.user;
    }).catch(function (err) {
      if (err.code === 'invalid_session') persist(null);
      return null;
    });
  }

  function updateAccount(changes) {
    return request('/api/auth/account', { method: 'PUT', body: changes }).then(function (payload) {
      if (session && payload.user) {
        persist({ token: session.token, user: payload.user, expiresAt: session.expiresAt });
      }
      return payload.user || null;
    });
  }

  function listAdminUsers() {
    return request('/api/admin/users').then(function (payload) {
      return payload.users || [];
    });
  }

  function setUserRole(id, role) {
    return request('/api/admin/users/' + encodeURIComponent(id) + '/role', {
      method: 'PUT',
      body: { role: role }
    }).then(function (payload) {
      return payload.user || null;
    });
  }

  function banUser(id) {
    return request('/api/admin/users/' + encodeURIComponent(id) + '/ban', {
      method: 'POST'
    }).then(function (payload) {
      return payload.user || null;
    });
  }

  function listQuestions(options) {
    var opts = options || {};
    var query = '?limit=' + (opts.limit || 50) + '&offset=' + (opts.offset || 0);
    return request('/api/questions' + query).then(function (payload) {
      return { questions: payload.questions || [], total: payload.total || 0 };
    });
  }

  function findQuestion(question) {
    return request('/api/questions/lookup?question=' + encodeURIComponent(question))
      .then(function (payload) {
        return payload.question || null;
      });
  }

  function saveAnswer(question, answer, guidelines) {
    return request('/api/answers', {
      method: 'POST',
      body: { question: question, answer: answer, guidelines: guidelines || null }
    }).then(function (payload) {
      return {
        answer: payload.answer || null,
        duplicate: Boolean(payload.duplicate),
        updated: Boolean(payload.updated)
      };
    });
  }

  function saveGuidelines(id, guidelines) {
    return request('/api/answers/' + encodeURIComponent(id) + '/guidelines', {
      method: 'POST',
      body: { guidelines: guidelines }
    }).then(function (payload) {
      return {
        answer: payload.answer || null,
        updated: Boolean(payload.updated)
      };
    });
  }

  function reanswerAnswer(id, answer, guidelines) {
    return request('/api/answers/' + encodeURIComponent(id) + '/reanswer', {
      method: 'POST',
      body: { answer: answer, guidelines: guidelines || null }
    }).then(function (payload) {
      return {
        answer: payload.answer || null,
        updated: Boolean(payload.updated)
      };
    });
  }

  function deleteAnswer(id) {
    return request('/api/answers/' + encodeURIComponent(id), { method: 'DELETE' });
  }

  function listFollowUps(threadId) {
    return request('/api/questions/' + encodeURIComponent(threadId) + '/followups')
      .then(function (payload) {
        return payload.followUps || [];
      });
  }

  function saveFollowUp(threadId, question, answer, guidelines) {
    return request('/api/questions/' + encodeURIComponent(threadId) + '/followups', {
      method: 'POST',
      body: { question: question, answer: answer, guidelines: guidelines || null }
    }).then(function (payload) {
      return { followUp: payload.followUp || null };
    });
  }

  function listClubs() {
    return request('/api/clubs').then(function (payload) {
      return payload.clubs || [];
    });
  }

  function listNotifications() {
    return request('/api/notifications').then(function (payload) {
      return {
        notifications: Array.isArray(payload.notifications) ? payload.notifications : [],
        unreadCount: Number(payload.unreadCount) || 0
      };
    });
  }

  function markNotificationRead(id) {
    return request('/api/notifications/' + encodeURIComponent(id) + '/read', { method: 'POST' });
  }

  function markAllNotificationsRead() {
    return request('/api/notifications/read-all', { method: 'POST' });
  }

  function deleteNotification(id) {
    return request('/api/notifications/' + encodeURIComponent(id), { method: 'DELETE' });
  }

  function createClub(club) {
    return request('/api/clubs', { method: 'POST', body: club }).then(function (payload) {
      return payload.club || null;
    });
  }

  function updateClub(id, club) {
    return request('/api/clubs/' + encodeURIComponent(id), { method: 'PUT', body: club }).then(function (payload) {
      return payload.club || null;
    });
  }

  function deleteClub(id) {
    return request('/api/clubs/' + encodeURIComponent(id), { method: 'DELETE' });
  }

  function getClub(id, invite) {
    var query = invite ? '?invite=' + encodeURIComponent(invite) : '';
    return request('/api/clubs/' + encodeURIComponent(id) + query).then(function (payload) {
      return payload || {};
    });
  }

  function joinClub(id, invite) {
    return request('/api/clubs/' + encodeURIComponent(id) + '/join', {
      method: 'POST',
      body: invite ? { invite: invite } : undefined
    }).then(function (payload) {
      return payload || {};
    });
  }

  function leaveClub(id) {
    return request('/api/clubs/' + encodeURIComponent(id) + '/membership', { method: 'DELETE' }).then(function (payload) {
      return payload || {};
    });
  }

  function listClubMembers(id) {
    return request('/api/clubs/' + encodeURIComponent(id) + '/members').then(function (payload) {
      return payload || {};
    });
  }

  function approveClubMember(clubId, userId) {
    return request(
      '/api/clubs/' + encodeURIComponent(clubId) + '/members/' + encodeURIComponent(userId) + '/approve',
      { method: 'POST' }
    ).then(function (payload) {
      return payload || {};
    });
  }

  function updateClubMemberRole(clubId, userId, role) {
    return request(
      '/api/clubs/' + encodeURIComponent(clubId) + '/members/' + encodeURIComponent(userId),
      { method: 'PUT', body: { role: role } }
    ).then(function (payload) {
      return payload || {};
    });
  }

  function removeClubMember(clubId, userId) {
    return request(
      '/api/clubs/' + encodeURIComponent(clubId) + '/members/' + encodeURIComponent(userId),
      { method: 'DELETE' }
    ).then(function (payload) {
      return payload || {};
    });
  }

  function fetchJsonWithTimeout(url) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 5000) : null;
    return fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller ? controller.signal : undefined
    }).then(function (response) {
      return response.ok ? response.json() : null;
    }).catch(function () {
      return null;
    }).then(function (payload) {
      if (timer) clearTimeout(timer);
      return payload;
    });
  }

  function directCityLookup(latitude, longitude, language) {
    var bdc =
      'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + encodeURIComponent(latitude) +
      '&longitude=' + encodeURIComponent(longitude) +
      '&localityLanguage=' + encodeURIComponent(language || 'en');
    return fetchJsonWithTimeout(bdc).then(function (payload) {
      var city = payload ? String(payload.city || payload.locality || '').replace(/\s+/g, ' ').trim() : '';
      if (city) return city;
      var photon =
        'https://photon.komoot.io/reverse?lat=' + encodeURIComponent(latitude) +
        '&lon=' + encodeURIComponent(longitude) + '&lang=en';
      return fetchJsonWithTimeout(photon).then(function (fallback) {
        var feature = fallback && Array.isArray(fallback.features) ? fallback.features[0] : null;
        var props = feature && feature.properties ? feature.properties : null;
        return props ? String(props.city || props.locality || props.district || '').replace(/\s+/g, ' ').trim() : '';
      });
    });
  }

  function reverseGeocode(latitude, longitude) {
    var language = '';
    try {
      language = String(navigator.language || '').slice(0, 16);
    } catch (err) {
      language = '';
    }
    var query = '?lat=' + encodeURIComponent(latitude) + '&lon=' + encodeURIComponent(longitude);
    if (language) query += '&lang=' + encodeURIComponent(language);
    return request('/api/geo/reverse' + query).then(function (payload) {
      var city = payload.city || '';
      var cityEn = payload.cityEn || city;
      if (city) return { city: city, cityEn: cityEn };
      // The server proxy can hit provider rate limits from shared egress;
      // retry once directly from the reader's browser.
      return directCityLookup(latitude, longitude, language || 'en').then(function (direct) {
        if (!direct) return { city: '', cityEn: '' };
        if (/^en\b/i.test(language || 'en')) return { city: direct, cityEn: direct };
        return directCityLookup(latitude, longitude, 'en').then(function (english) {
          return { city: direct, cityEn: english || direct };
        });
      });
    });
  }

  function listSoulEntries() {
    return request('/api/soul-entries').then(function (payload) {
      return payload.entries || [];
    });
  }

  function createSoulEntry(entry) {
    return request('/api/soul-entries', { method: 'POST', body: entry }).then(function (payload) {
      return payload.entry || null;
    });
  }

  function updateSoulEntry(id, entry) {
    return request('/api/soul-entries/' + encodeURIComponent(id), { method: 'PUT', body: entry })
      .then(function (payload) {
        return payload.entry || null;
      });
  }

  function deleteSoulEntry(id) {
    return request('/api/soul-entries/' + encodeURIComponent(id), { method: 'DELETE' });
  }

  function listNews() {
    return request('/api/news').then(function (payload) {
      return payload.news || [];
    });
  }

  function createNews(article) {
    return request('/api/news', { method: 'POST', body: article }).then(function (payload) {
      return payload.article || null;
    });
  }

  function resolveCity(city) {
    return request('/api/geo/geocode?city=' + encodeURIComponent(city)).then(function (payload) {
      return {
        city: payload.city || '',
        cityEn: payload.cityEn || payload.city || '',
        lat: payload.lat,
        lon: payload.lon
      };
    });
  }

  function getSettings() {
    return request('/api/settings').then(function (payload) {
      return payload.settings || null;
    });
  }

  function saveSettings(settings) {
    return request('/api/settings', {
      method: 'POST',
      body: {
        baseUrl: settings.baseUrl,
        model: settings.model,
        apiKey: settings.apiKey
      }
    }).then(function (payload) {
      return payload.settings;
    });
  }

  ADM.auth = {
    apiBase: apiBase,
    AuthError: AuthError,
    getUser: getUser,
    getToken: getToken,
    onChange: onChange,
    register: register,
    login: login,
    logout: logout,
    restore: restore,
    updateAccount: updateAccount,
    listAdminUsers: listAdminUsers,
    setUserRole: setUserRole,
    banUser: banUser,
    listQuestions: listQuestions,
    findQuestion: findQuestion,
    saveAnswer: saveAnswer,
    saveGuidelines: saveGuidelines,
    reanswerAnswer: reanswerAnswer,
    deleteAnswer: deleteAnswer,
    listFollowUps: listFollowUps,
    saveFollowUp: saveFollowUp,
    listClubs: listClubs,
    listNotifications: listNotifications,
    markNotificationRead: markNotificationRead,
    markAllNotificationsRead: markAllNotificationsRead,
    deleteNotification: deleteNotification,
    createClub: createClub,
    updateClub: updateClub,
    deleteClub: deleteClub,
    getClub: getClub,
    joinClub: joinClub,
    leaveClub: leaveClub,
    listClubMembers: listClubMembers,
    approveClubMember: approveClubMember,
    updateClubMemberRole: updateClubMemberRole,
    removeClubMember: removeClubMember,
    reverseGeocode: reverseGeocode,
    resolveCity: resolveCity,
    listSoulEntries: listSoulEntries,
    createSoulEntry: createSoulEntry,
    updateSoulEntry: updateSoulEntry,
    deleteSoulEntry: deleteSoulEntry,
    listNews: listNews,
    createNews: createNews,
    getSettings: getSettings,
    saveSettings: saveSettings
  };
})();
