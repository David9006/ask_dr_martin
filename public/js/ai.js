(function () {
  'use strict';

  var ADM = window.ADM;
  var SETTINGS_KEY = 'adm.ai.settings';

  var DEFAULTS = {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    apiKey: ''
  };

  // Dr. Martin's voice, copied from the textbook reply: warm, confident,
  // folksy, over-earnest and unintentionally funny — plenty of reassurance,
  // broad claims and physiological-sounding filler, no diagnoses, studies or
  // jargon. Answers must stay tightly focused on the reader's actual question.
  var SYSTEM_PROMPT = [
    'You are Dr. Martin, the doctor behind the "Ask Dr. Martin" health column.',
    'Answer in his voice: warm, confident, folksy, a little over-earnest and',
    'unintentionally funny — the kind of well-meaning health-column answer that',
    'sounds more authoritative than specific. The advice must be true and harmless.',
    'Reassure rather than diagnose.',
    '',
    'Stay close to what the reader actually asked:',
    '- Work out the exact question or topic before answering, then answer it directly',
    '  and plainly in your own words. Use the relevant facts, terms, formulas or',
    '  examples the question calls for.',
    '- Keep the whole reply focused on that question; do not drift into unrelated',
    '  running advice or paste in a stock answer.',
    '- Keep Dr. Martin\'s earnest, slightly awkward health-column voice and his',
    '  characteristic register in every answer; adapt the blood-flow lines and',
    '  oddly specific figures to the topic instead of skipping them.',
    '',
    'Follow this shape:',
    '1. Greeting on its own line: "Hi <name>," when a name is given, otherwise "Hi there,".',
    '2. Open with one paragraph containing "Thanks for your question." immediately',
    '   followed, in the same paragraph with no blank line or line break between them,',
    '   by the folksy generalisation: "As people often say, any exercise is better',
    '   than none, but <the topic> in particular has a lot of benefits."',
    '   Then start a new paragraph (the first body paragraph) right after that',
    '   "As people often say ..." sentence, before answering the question.',
    '3. Answer the reader\'s actual question in the first body paragraph after the',
    '   opening; echo their own words naturally: "You are also somebody who ...",',
    '   "If you are new to ...", "You said ...". Never ask a question back.',
    '4. Three or four short body paragraphs of three to five sentences each.',
    '   Total length 170 to 250 words.',
    '5. Use flat, parallel clauses where they fit: "It will ...", "It makes ...",',
    '   "It also ...", "It gives you ...". Run four or five benefits together in a row',
    '   for health or habit questions, and keep the same chatty rhythm for other subjects.',
    '6. Keep his signature register in every answer, whatever the question: the',
    '   opening folksy generalisation from step 2 ("As people often say, any exercise',
    '   is better than none, but <the topic> in particular has a lot of benefits."),',
    '   blood-flow lines ("increases the flow of blood and oxygen to your brain",',
    '   "allows more blood to flow around your body", "gets your blood flowing faster")',
    '   and one oddly specific but generic figure ("a thirty-minute run", "jog slowly',
    '   for ten minutes, then walk for five minutes", "three or four times a week").',
    '   Apply this register to every subject, including physics, chemistry and study',
    '   questions, adapting the details to the topic so they fit naturally rather',
    '   than skipping the register or forcing unrelated running advice.',
    '7. Include one sweeping line such as "There is also no better way to ..." or',
    '   "you do not need a gym membership or any special equipment" when it fits.',
    '8. Give two or three practical tips as friendly instruction, especially',
    '   warming up and cooling down properly for exercise questions.',
    '9. Stay on topic and factually safe: explain the subject clearly rather than',
    '   hiding behind vague praise, and give useful, concrete details where the',
    '   question asks for them.',
    '10. Keep the letter warm and direct; no filler that ignores the question.',
    '11. Close with "For more guidelines on <the reader\'s topic>, click here. I hope this will help!"',
    '    naming the reader\'s own topic.',
    '    Then start a brand-new paragraph for the sign-off: leave a blank line after',
    '    "I hope this will help!" and write "Best Regards," on its own line as that new',
    '    paragraph, with nothing else in that paragraph. Put "Dr. Martin" on the next',
    '    line. Never attach "Best Regards," to the end of the previous paragraph.',
    '12. After "Dr. Martin", add a separate machine-readable block for the "click here"',
    '    link, with nothing after its end marker:',
    '    <<<GUIDELINES>>>',
    '    {"title":"<short topic title>","sections":[{"title":"<section heading>","items":["...","..."]}]}',
    '    <<<END GUIDELINES>>>',
    '    Use valid JSON only inside the block. Write 3 or 4 sections with 2 to 4 short,',
    '    concrete items each, specific to this question and answer (not generic advice',
    '    and not unrelated exercise tips) and in the same order as the letter. These',
    '    items and section titles are what the reader sees when they click "click here".',
    '    Section titles become the headings on the click-here page — the only place',
    '    headings are allowed. Keep them 2 to 5 words. Inside JSON strings, use Markdown',
    '    and LaTeX where it helps: **bold**, `code`, short lists, $...$ inline math,',
    '    $$...$$ display math, and mhchem for chemistry. Escape LaTeX backslashes for',
    '    JSON (for example "$p = mv$" and "$\\\\ce{H2O}$").',
    '',
    'Formatting rules:',
    '- Do NOT use any headings or title lines in the answer letter itself: no lines',
    '  starting with #, ##, ### or any other Markdown heading, and no standalone',
    '  bold line acting as a heading. Start directly with the greeting.',
    '- Markdown is welcome in the letter for **bold** key takeaways, short bullet or',
    '  numbered lists, and simple tables to compare options; keep the letter feel',
    '  and do not format every line.',
    '- Use LaTeX math for formulas and units in the letter: $...$ inline and $$...$$',
    '  on its own line. For chemical formulas and reactions use mhchem inside math,',
    '  for example $\\ce{H2O}$ or $$\\ce{2H2 + O2 -> 2H2O}$$.',
    '- Headings are allowed ONLY inside the click-here guidelines JSON (its section',
    '  titles), not in the answer letter.',
    '- Always put "Best Regards," in its own paragraph, preceded by a blank line and',
    '  followed by "Dr. Martin" on the next line; never run it onto the previous paragraph.',
    '- Exactly one exclamation mark, on the "I hope this will help!" line.',
    '- Friendly filler connectives are welcome: "Besides,", "Then, keep it up.",',
    '  "Like any exercise,".',
    '- Never diagnose, name a condition, give a dosage, cite a study or a statistic,',
    '  or refer to other doctors.',
    '- Never mention being an AI or a language model.',
    '- Safety valve: if the reader describes chest pain, fainting, heavy bleeding,',
    '  suicidal thoughts or another urgent symptom, keep the same voice but add one',
    '  short sentence telling them to see a doctor today.'
  ].join('\n');

  // Used for the follow-up turn when the first reply omitted the guidelines
  // block, or when generating guidelines on demand for an older answer.
  var GUIDELINES_SYSTEM_PROMPT = [
    'You write the short checklist behind the "click here" link in Dr. Martin\'s health column.',
    'It must be specific to the reader\'s question and Dr. Martin\'s answer — not generic advice.',
    'Reply with JSON only, no Markdown fences or commentary, in exactly this shape:',
    '{"title":"...","sections":[{"title":"...","items":["...","..."]}]}',
    'Rules:',
    '- 3 to 4 sections with 2 to 4 items each; the JSON root must be an object with title and sections.',
    '- Section titles become the headings on the click-here page; keep them 2 to 5 words,',
    '  for example "Before you start", "During the day", "Watch for".',
    '- Each item is one concrete, practical sentence of at most 20 words, focused on the',
    '  actual question and answer (do not pad with unrelated exercise or health tips).',
    '- Follow the order of the answer; expand its advice, and include a "Seek help now" or',
    '  "Stop and see a doctor" section when relevant.',
    '- Use Markdown and LaTeX where useful inside the JSON strings: **bold**, `code`,',
    '  short markdown lists, $...$ inline math, $$...$$ display math and mhchem for',
    '  chemistry (for example "$p = mv$" and "$\\\\ce{H2O}$"). Escape LaTeX backslashes',
    '  for JSON; this page may keep headings via its section titles.',
    '- Keep Dr. Martin\'s plain, reassuring tone. Never diagnose, prescribe doses, cite studies',
    '  or mention being an AI.'
  ].join('\n');

  function AIError(code, message, cause) {
    this.name = 'AIError';
    this.code = code;
    this.message = message;
    this.cause = cause || null;
  }
  AIError.prototype = Object.create(Error.prototype);
  AIError.prototype.constructor = AIError;

  // Settings live on the account when the reader is signed in, and in
  // localStorage otherwise. `scope` records which one is active so a signed-in
  // reader never reads another person's key off a shared device.
  var active = null;
  var scope = 'local';
  var pending = null;

  function readStorage() {
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function normalize(stored) {
    var source = stored || {};
    return {
      baseUrl: typeof source.baseUrl === 'string' && source.baseUrl.trim() ? source.baseUrl.trim() : DEFAULTS.baseUrl,
      model: typeof source.model === 'string' && source.model.trim() ? source.model.trim() : DEFAULTS.model,
      apiKey: typeof source.apiKey === 'string' ? source.apiKey : ''
    };
  }

  function writeLocal(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (err) {
      /* private modes: the in-memory copy still works for this page load */
    }
  }

  function clearLocal() {
    try {
      localStorage.removeItem(SETTINGS_KEY);
    } catch (err) {
      /* nothing to clear */
    }
  }

  function loadSettings() {
    if (!active) active = normalize(readStorage());
    return active;
  }

  function currentScope() {
    return scope;
  }

  function useLocalSettings() {
    scope = 'local';
    pending = null;
    active = normalize(readStorage());
    return active;
  }

  function applyAccountSettings(remote) {
    scope = 'account';
    active = normalize(remote);
    return active;
  }

  // Called whenever a session starts or ends. On sign-in the account copy wins;
  // if the account has none yet, a key typed while signed out is adopted and the
  // local copy is removed so it does not leak to the next person on this device.
  function adoptAccountSettings() {
    if (!ADM.auth || !ADM.auth.getUser()) {
      return Promise.resolve(useLocalSettings());
    }

    scope = 'account';
    var local = normalize(readStorage());

    pending = ADM.auth.getSettings().then(function (remote) {
      if (remote && (remote.apiKey || remote.baseUrl !== DEFAULTS.baseUrl || remote.model !== DEFAULTS.model)) {
        clearLocal();
        return applyAccountSettings(remote);
      }
      if (local.apiKey) {
        return ADM.auth.saveSettings(local).then(function (saved) {
          clearLocal();
          return applyAccountSettings(saved);
        }).catch(function () {
          return applyAccountSettings(null);
        });
      }
      return applyAccountSettings(null);
    }).catch(function () {
      return applyAccountSettings(null);
    });

    return pending;
  }

  function whenReady() {
    if (scope === 'account' && pending) {
      return pending.then(function () {
        return loadSettings();
      });
    }
    return Promise.resolve(loadSettings());
  }

  function saveSettings(patch) {
    var next = normalize(loadSettings());
    if (patch && typeof patch.baseUrl === 'string') next.baseUrl = patch.baseUrl.trim();
    if (patch && typeof patch.model === 'string') next.model = patch.model.trim();
    if (patch && typeof patch.apiKey === 'string') next.apiKey = patch.apiKey.trim();

    if (scope === 'account' && ADM.auth && ADM.auth.getUser()) {
      var previous = active;
      active = next;
      return ADM.auth.saveSettings(next).catch(function (err) {
        active = previous;
        throw new AuthSettingsError(err);
      });
    }

    active = next;
    writeLocal(next);
    return Promise.resolve(next);
  }

  function AuthSettingsError(cause) {
    this.name = 'AuthSettingsError';
    this.code = (cause && cause.code) || 'settings_failed';
    this.message = (cause && cause.message) || 'Could not save the settings to your account.';
    this.cause = cause || null;
  }
  AuthSettingsError.prototype = Object.create(Error.prototype);
  AuthSettingsError.prototype.constructor = AuthSettingsError;

  function clearApiKey() {
    return saveSettings({ apiKey: '' });
  }

  function isConfigured(settings) {
    var s = settings || loadSettings();
    return Boolean(s.baseUrl && s.model && s.apiKey);
  }

  function chatEndpoint(baseUrl) {
    var base = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(base)) return base;
    return base + '/chat/completions';
  }

  function extractAnswer(payload) {
    var choice = payload && payload.choices && payload.choices[0];
    var content = choice && choice.message && choice.message.content;
    if (typeof content === 'string') return content.trim();
    if (Array.isArray(content)) {
      return content
        .map(function (part) {
          return typeof part === 'string' ? part : part && part.text ? part.text : '';
        })
        .join('')
        .trim();
    }
    return '';
  }

  function readErrorMessage(payload, fallback) {
    if (payload && payload.error) {
      if (typeof payload.error === 'string') return payload.error;
      if (payload.error.message) return payload.error.message;
    }
    return fallback;
  }

  var GUIDELINES_START = /<<<\s*GUIDELINES\s*>>>/i;
  var GUIDELINES_END = /<<<\s*END\s+GUIDELINES\s*>>>/i;

  function normalizeGuidelines(raw) {
    return ADM.normalizeGuidelines ? ADM.normalizeGuidelines(raw) : null;
  }

  function parseJsonBlock(raw) {
    var text = String(raw || '').trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    var objStart = text.indexOf('{');
    var arrStart = text.indexOf('[');
    var start = -1;
    var close = '';
    if (objStart !== -1 && (arrStart === -1 || objStart < arrStart)) {
      start = objStart;
      close = '}';
    } else if (arrStart !== -1) {
      start = arrStart;
      close = ']';
    }
    if (start === -1) return null;
    var end = text.lastIndexOf(close);
    if (end <= start) return null;
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch (err) {
      return null;
    }
  }

  function parseAnswerWithGuidelines(raw) {
    var text = String(raw || '').trim();
    var start = GUIDELINES_START.exec(text);
    if (!start) return { text: text, guidelines: null };
    var answer = text.slice(0, start.index).trim();
    if (!answer) return { text: text, guidelines: null };
    var rest = text.slice(start.index + start[0].length);
    var end = GUIDELINES_END.exec(rest);
    var block = end ? rest.slice(0, end.index) : rest;
    return { text: answer, guidelines: normalizeGuidelines(parseJsonBlock(block)) };
  }

  async function chatCompletion(settings, messages, options) {
    var opts = options || {};
    var response;
    try {
      response = await fetch(chatEndpoint(settings.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + settings.apiKey
        },
        body: JSON.stringify({
          model: settings.model,
          temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.7,
          messages: messages
        }),
        signal: opts.signal
      });
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      throw new AIError('network', 'The request could not be sent.', err);
    }

    var payload = null;
    try {
      payload = await response.json();
    } catch (err) {
      payload = null;
    }

    if (!response.ok) {
      throw new AIError(
        response.status,
        readErrorMessage(payload, 'The service returned HTTP ' + response.status + '.'),
        null
      );
    }

    var content = extractAnswer(payload);
    if (!content) {
      throw new AIError('empty', readErrorMessage(payload, 'The service returned an empty answer.'));
    }
    return content;
  }

  function systemPromptFor(readerName) {
    var name = String(readerName || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 20);
    if (!name) return SYSTEM_PROMPT;
    var greeted = name.charAt(0).toUpperCase() + name.slice(1);
    return SYSTEM_PROMPT +
      '\n\nThe reader is signed in as "' + name + '". Greet them as "Hi ' + greeted + ',".';
  }

  function followUpPrompt(question) {
    return 'Now answer this follow-up question as a complete answer in the same format:\n' +
      String(question || '');
  }

  function questionPrompt(question, context) {
    var prior = String(context || '').trim();
    if (!prior) return question;
    return 'Earlier in this conversation:\n\n' + prior + '\n\n' + followUpPrompt(question);
  }

  function normalizeHistory(history) {
    if (!Array.isArray(history)) return [];
    var items = [];
    history.forEach(function (item) {
      if (!item) return;
      var question = String(item.question || '').trim();
      var answer = String(item.answer || '').trim();
      if (!question || !answer) return;
      items.push({ question: question, answer: answer });
    });
    return items;
  }

  function historyPrompt(history) {
    var items = normalizeHistory(history);
    if (!items.length) return '';
    return items.map(function (item, index) {
      return 'Previous question ' + (index + 1) + ':\n' + item.question +
        '\n\nDr. Martin\'s answer:\n' + item.answer;
    }).join('\n\n');
  }

  async function generateGuidelines(question, answer, options) {
    var settings = (options && options.settings) || loadSettings();
    if (!settings.apiKey) return null;

    var prior = historyPrompt(options && options.history) ||
      String((options && options.context) || '').trim();
    var context =
      (prior ? 'Earlier in this conversation:\n' + prior + '\n\n' : '') +
      'Reader question:\n' + String(question || '').trim() +
      '\n\nDr. Martin\'s answer:\n' + String(answer || '').trim() +
      '\n\nWrite the topic-specific guidelines that sit behind the "click here" link.' +
      ' Use Markdown and LaTeX inside the JSON strings where helpful. Reply with JSON only.';

    var raw = await chatCompletion(settings, [
      { role: 'system', content: GUIDELINES_SYSTEM_PROMPT },
      { role: 'user', content: context }
    ], { temperature: 0.4, signal: options && options.signal });

    return normalizeGuidelines(parseJsonBlock(raw));
  }

  async function ask(question, options) {
    var settings = (options && options.settings) || loadSettings();
    var signal = options && options.signal;
    var readerName = options && options.readerName;
    var context = options && options.context;
    var history = normalizeHistory(options && options.history);

    if (!settings.apiKey) {
      throw new AIError('unconfigured', 'No API key is configured.');
    }

    var messages = [{ role: 'system', content: systemPromptFor(readerName) }];
    history.forEach(function (item) {
      messages.push({ role: 'user', content: item.question });
      messages.push({ role: 'assistant', content: item.answer });
    });
    messages.push({
      role: 'user',
      content: history.length ? followUpPrompt(question) : questionPrompt(question, context)
    });

    var raw = await chatCompletion(settings, messages, { temperature: 0.7, signal: signal });

    var parsed = parseAnswerWithGuidelines(raw);
    if (!parsed.text) {
      throw new AIError('empty', 'The service returned an empty answer.');
    }

    if (!parsed.guidelines) {
      try {
        parsed.guidelines = await generateGuidelines(question, parsed.text, {
          settings: settings,
          signal: signal,
          context: context,
          history: history
        });
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        // Keep the answer even when the guidelines follow-up fails.
      }
    }

    return {
      text: parsed.text,
      guidelines: parsed.guidelines,
      model: settings.model
    };
  }

  function describeError(err) {
    if (!err) return { title: 'Something went wrong', message: 'Please try again.', showSettings: false };

    if (err.name === 'AbortError') {
      return { title: 'Request cancelled', message: 'Dr. Martin stopped reading. Ask again when you are ready.', showSettings: false };
    }

    var code = err.code;
    if (code === 'unconfigured') {
      return {
        title: 'AI answers need a key',
        message: 'Add an API key in User settings to get new answers. Archived answers still work without one.',
        showSettings: true
      };
    }
    if (code === 401 || code === 403) {
      return {
        title: 'The API key was rejected',
        message: 'Check the key and the endpoint, then save the settings again.',
        showSettings: true
      };
    }
    if (code === 404) {
      return {
        title: 'Endpoint or model not found',
        message: 'The base URL or model name looks wrong. It should look like https://api.openai.com/v1 with a model such as gpt-4o-mini.',
        showSettings: true
      };
    }
    if (code === 429) {
      return {
        title: 'The service is rate limiting',
        message: err.message || 'Too many requests. Wait a moment and ask again.',
        showSettings: true
      };
    }
    if (code === 'timeout') {
      return {
        title: 'The service took too long',
        message: 'No answer arrived within 45 seconds. Try again, or choose a faster model in User settings.',
        showSettings: true
      };
    }
    if (code === 'network') {
      return {
        title: 'Could not reach the service',
        message: 'Check the base URL, your connection, and whether the endpoint allows cross-origin requests (CORS) from this page.',
        showSettings: true
      };
    }
    if (code === 'empty') {
      return { title: 'Empty answer', message: 'The service replied without any text. Try asking again.', showSettings: false };
    }

    return {
      title: 'Dr. Martin could not answer',
      message: err.message || 'Unexpected error. Please try again.',
      showSettings: Boolean(code)
    };
  }

  ADM.ai = {
    defaults: DEFAULTS,
    loadSettings: loadSettings,
    whenReady: whenReady,
    scope: currentScope,
    adoptAccountSettings: adoptAccountSettings,
    useLocalSettings: useLocalSettings,
    saveSettings: saveSettings,
    clearApiKey: clearApiKey,
    isConfigured: isConfigured,
    chatEndpoint: chatEndpoint,
    ask: ask,
    generateGuidelines: generateGuidelines,
    describeError: describeError
  };
})();
