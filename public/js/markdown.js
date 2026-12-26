(function () {
  'use strict';

  var ADM = window.ADM || (window.ADM = {});
  var PLACEHOLDER = /@@ADMMATH(\d+)@@/g;
  var SIGN_OFF_LINE =
    /^([ \t]*(?:[*_]{1,2})?(?:best|kind|warm|warmest)?[ \t]*(?:regards|wishes)[ \t]*,?(?:[*_]{1,2})?[ \t]*)\r?\n(?=[ \t]*(?:[*_]{1,2})?Dr\.?[ \t]+Martin\b)/gim;

  if (window.marked && typeof window.marked.use === 'function') {
    // Let Markdown after a raw HTML tag on the same line still render; returning
    // undefined bypasses marked's block-HTML tokenizer (false falls back to it).
    // DOMPurify still sanitises every HTML tag afterwards.
    window.marked.use({
      tokenizer: {
        html: function () {
          return undefined;
        }
      }
    });
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function isEscaped(text, index) {
    var slashes = 0;
    for (var i = index - 1; i >= 0 && text.charAt(i) === '\\'; i--) slashes++;
    return slashes % 2 === 1;
  }

  function findMatchingBrace(text, openIndex) {
    var depth = 0;
    for (var i = openIndex; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function findClosingDollars(text, from) {
    for (var i = from; i < text.length - 1; i++) {
      if (text.charAt(i) === '\\') {
        i++;
        continue;
      }
      if (text.charAt(i) === '$' && text.charAt(i + 1) === '$') return i;
    }
    return -1;
  }

  function findClosingInlineDollar(text, from) {
    for (var i = from; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch === '\n') return -1;
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '$') {
        if (i === from) return -1;
        // "$5 and $10" is money, not maths: the closing $ must hug the
        // formula and must not be followed by a digit.
        if (/\s/.test(text.charAt(i - 1))) return -1;
        if (/[0-9]/.test(text.charAt(i + 1))) return -1;
        return i;
      }
    }
    return -1;
  }

  // Math is pulled out before Markdown runs so underscores, asterisks and
  // backslashes inside a formula are not read as emphasis or escapes.
  function extractMath(source) {
    var blocks = [];
    var out = '';
    var i = 0;
    var length = source.length;

    function addBlock(tex, display) {
      blocks.push({ tex: tex, display: display });
      return '@@ADMMATH' + (blocks.length - 1) + '@@';
    }

    while (i < length) {
      var ch = source.charAt(i);

      // Fenced code keeps its contents literal, including any $ signs.
      if ((ch === '`' || ch === '~') && source.substr(i, 3) === ch + ch + ch) {
        var fence = ch + ch + ch;
        var closeFence = source.indexOf(fence, i + 3);
        if (closeFence === -1) {
          out += source.slice(i);
          break;
        }
        var eol = source.indexOf('\n', closeFence + 3);
        var fenceEnd = eol === -1 ? length : eol;
        out += source.slice(i, fenceEnd);
        i = fenceEnd;
        continue;
      }

      // Inline code spans likewise.
      if (ch === '`') {
        var closeTick = source.indexOf('`', i + 1);
        if (closeTick !== -1 && source.slice(i, closeTick + 1).indexOf('\n') === -1) {
          out += source.slice(i, closeTick + 1);
          i = closeTick + 1;
          continue;
        }
      }

      if (ch === '\\' && !isEscaped(source, i)) {
        if (source.charAt(i + 1) === '[') {
          var closeBracket = source.indexOf('\\]', i + 2);
          if (closeBracket !== -1 && source.slice(i + 2, closeBracket).trim()) {
            out += addBlock(source.slice(i + 2, closeBracket), true);
            i = closeBracket + 2;
            continue;
          }
        }
        if (source.charAt(i + 1) === '(') {
          var closeParen = source.indexOf('\\)', i + 2);
          if (closeParen !== -1 && source.slice(i + 2, closeParen).trim()) {
            out += addBlock(source.slice(i + 2, closeParen), false);
            i = closeParen + 2;
            continue;
          }
        }
        // mhchem commands written without surrounding dollar signs.
        if (source.substr(i, 4) === '\\ce{' || source.substr(i, 4) === '\\pu{') {
          var closeBrace = findMatchingBrace(source, i + 3);
          if (closeBrace !== -1) {
            out += addBlock(source.slice(i, closeBrace + 1), false);
            i = closeBrace + 1;
            continue;
          }
        }
      }

      if (ch === '$' && !isEscaped(source, i)) {
        if (source.charAt(i + 1) === '$') {
          var closeDisplay = findClosingDollars(source, i + 2);
          if (closeDisplay !== -1 && source.slice(i + 2, closeDisplay).trim()) {
            out += addBlock(source.slice(i + 2, closeDisplay), true);
            i = closeDisplay + 2;
            continue;
          }
        } else if (source.charAt(i + 1) && !/\s/.test(source.charAt(i + 1))) {
          var closeInline = findClosingInlineDollar(source, i + 1);
          if (closeInline !== -1) {
            out += addBlock(source.slice(i + 1, closeInline), false);
            i = closeInline + 1;
            continue;
          }
        }
      }

      out += ch;
      i++;
    }

    return { text: out, blocks: blocks };
  }

  function renderMath(tex, display) {
    if (!window.katex || typeof window.katex.renderToString !== 'function') {
      return '<code class="math-fallback">' + escapeHtml(tex) + '</code>';
    }
    try {
      return window.katex.renderToString(tex, {
        displayMode: Boolean(display),
        throwOnError: false,
        strict: 'ignore',
        trust: false,
        output: 'htmlAndMathml'
      });
    } catch (err) {
      return '<code class="math-fallback">' + escapeHtml(tex) + '</code>';
    }
  }

  function restoreMath(html, blocks) {
    return html.replace(PLACEHOLDER, function (match, index) {
      var block = blocks[Number(index)];
      return block ? renderMath(block.tex, block.display) : '';
    });
  }

  function fallbackParagraphs(text) {
    return String(text || '').split(/\n{2,}/).map(function (block) {
      var trimmed = block.trim();
      if (!trimmed) return '';
      return '<p>' + escapeHtml(trimmed).replace(/\n/g, ' ') + '</p>';
    }).join('');
  }

  function sanitizeHtml(html, fallback) {
    if (window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
      return window.DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true },
        FORBID_ATTR: ['style', 'id'],
        FORBID_TAGS: [
          'style', 'form', 'input', 'button', 'textarea', 'select', 'option',
          'iframe', 'object', 'embed', 'img', 'picture', 'source', 'video', 'audio', 'canvas'
        ]
      });
    }
    // Without a sanitizer, refuse to trust raw HTML from the model.
    return fallback;
  }

  function markdownToHtml(text) {
    if (window.marked && typeof window.marked.parse === 'function') {
      var html = window.marked.parse(text, { gfm: true, breaks: false });
      return sanitizeHtml(html, fallbackParagraphs(text));
    }
    return fallbackParagraphs(text);
  }

  function markdownInlineToHtml(text) {
    if (window.marked && typeof window.marked.parseInline === 'function') {
      var html = window.marked.parseInline(text, { gfm: true });
      return sanitizeHtml(html, escapeHtml(text).replace(/\n/g, ' '));
    }
    return escapeHtml(text).replace(/\n/g, ' ');
  }

  function linkifyClickHere(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!/click here/i.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
        var parent = node.parentNode;
        while (parent && parent !== root) {
          var tag = parent.nodeName;
          if (tag === 'A' || tag === 'CODE' || tag === 'PRE' || tag === 'SCRIPT' || tag === 'STYLE') {
            return NodeFilter.FILTER_REJECT;
          }
          if (parent.classList && (parent.classList.contains('katex') || parent.classList.contains('katex-display'))) {
            return NodeFilter.FILTER_REJECT;
          }
          parent = parent.parentNode;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    nodes.forEach(function (node) {
      var value = node.nodeValue;
      var regex = /click here/gi;
      var match = regex.exec(value);
      if (!match) return;

      var fragment = document.createDocumentFragment();
      var last = 0;
      while (match) {
        if (match.index > last) {
          fragment.appendChild(document.createTextNode(value.slice(last, match.index)));
        }
        var link = document.createElement('a');
        link.className = 'inline-link';
        link.href = '#guidelines';
        link.setAttribute('data-open-guidelines', '');
        link.textContent = match[0];
        fragment.appendChild(link);
        last = match.index + match[0].length;
        match = regex.exec(value);
      }
      if (last < value.length) fragment.appendChild(document.createTextNode(value.slice(last)));
      node.parentNode.replaceChild(fragment, node);
    });
  }

  function decorate(root) {
    var signature = ADM.letter && ADM.letter.signature;
    var last = root.lastElementChild;
    if (signature && last && last.tagName === 'P' && last.textContent.trim() === signature) {
      last.classList.add('answer-signature');
    }

    var anchors = root.querySelectorAll('a[href]');
    Array.prototype.forEach.call(anchors, function (link) {
      if (/^#guidelines$/i.test(link.getAttribute('href') || '')) {
        link.classList.add('inline-link');
        link.setAttribute('data-open-guidelines', '');
      }
    });

    linkifyClickHere(root);
  }

  function render(text) {
    var source = String(text == null ? '' : text);
    var prepared = source.replace(SIGN_OFF_LINE, '$1\n\n');
    var extracted = extractMath(prepared);
    var html = markdownToHtml(extracted.text);
    html = restoreMath(html, extracted.blocks);

    var root = document.createElement('div');
    root.innerHTML = html;
    decorate(root);
    return root.innerHTML;
  }

  function renderInline(text) {
    var source = String(text == null ? '' : text);
    var extracted = extractMath(source);
    var html = markdownInlineToHtml(extracted.text);
    return restoreMath(html, extracted.blocks);
  }

  function mathToText(tex) {
    return String(tex)
      .replace(/\\(?:ce|pu)\{([\s\S]*)\}/g, '$1')
      .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
      .replace(/\\times/g, '×')
      .replace(/\\cdot/g, '·')
      .replace(/\\rightarrow|\\to\b/g, '→')
      .replace(/->/g, '→')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function toPlainText(text) {
    var source = String(text == null ? '' : text);
    var extracted = extractMath(source);
    var withMath = extracted.text.replace(PLACEHOLDER, function (match, index) {
      var block = extracted.blocks[Number(index)];
      return block ? mathToText(block.tex) : '';
    });
    if (window.marked && typeof window.marked.parse === 'function') {
      var holder = document.createElement('div');
      holder.innerHTML = markdownToHtml(withMath);
      return (holder.textContent || '').replace(/\s+/g, ' ').trim();
    }
    return withMath.replace(/\s+/g, ' ').trim();
  }

  if (window.DOMPurify && typeof window.DOMPurify.addHook === 'function') {
    window.DOMPurify.addHook('afterSanitizeAttributes', function (node) {
      if (node.tagName !== 'A' || !node.getAttribute) return;
      var href = node.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    });
  }

  ADM.markdown = {
    render: render,
    renderInline: renderInline,
    toPlainText: toPlainText
  };
})();
