/* Learnings: theme toggle, contents list, reading progress, copy buttons, search and filters */
(function () {
  var root = document.documentElement;
  var y = document.getElementById('lxYear');
  if (y) y.textContent = new Date().getFullYear();

  var themeBtn = document.getElementById('lxTheme');
  if (themeBtn) themeBtn.addEventListener('click', function () {
    var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('learnings-theme', next); } catch (e) {}
  });

  var body = document.getElementById('lxBody');
  var bar = document.getElementById('lxProgress');

  if (body) {
    /* Contents list, numbered the same way as the headings */
    var heads = body.querySelectorAll('h2, h3');
    var h2n = 0, h3n = 0, items = [];
    heads.forEach(function (h) {
      if (!h.id) h.id = h.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      var num;
      if (h.tagName === 'H2') { h2n++; h3n = 0; num = h2n + '.'; } else { h3n++; num = h2n + '.' + h3n + '.'; }
      items.push({ el: h, num: num, lvl: h.tagName, text: h.textContent.trim() });
    });
    document.querySelectorAll('[data-toc]').forEach(function (list) {
      items.forEach(function (it) {
        var li = document.createElement('li');
        if (it.lvl === 'H3') li.className = 'lx-toc-h3';
        var a = document.createElement('a');
        a.href = '#' + it.el.id;
        a.innerHTML = '<span class="lx-toc-num">' + it.num + '</span>';
        a.appendChild(document.createTextNode(it.text));
        li.appendChild(a);
        list.appendChild(li);
      });
    });
    var links = document.querySelectorAll('.lx-toc .lx-toc-list a');
    function onScroll() {
      var top = window.scrollY + 100, current = null;
      items.forEach(function (it, i) { if (it.el.offsetTop <= top) current = i; });
      links.forEach(function (a, i) { a.classList.toggle('is-active', i === current); });
      if (bar) {
        var start = body.offsetTop, end = start + body.offsetHeight - window.innerHeight;
        var p = end > start ? (window.scrollY - start) / (end - start) : 1;
        bar.style.width = Math.max(0, Math.min(1, p)) * 100 + '%';
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    /* Code blocks: language label and copy button */
    body.querySelectorAll('pre').forEach(function (pre) {
      var wrap = pre.closest('div.highlighter-rouge');
      var m = wrap && wrap.className.match(/language-([\w-]+)/);
      if (m) {
        var lang = document.createElement('span');
        lang.className = 'lx-code-lang';
        lang.textContent = m[1];
        pre.appendChild(lang);
      }
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lx-copy';
      btn.textContent = 'Copy';
      btn.addEventListener('click', function () {
        var code = pre.querySelector('code');
        var text = code ? code.innerText : pre.innerText;
        if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () {
          btn.textContent = 'Copied';
          setTimeout(function () { btn.textContent = 'Copy'; }, 1500);
        });
      });
      pre.appendChild(btn);
    });
  }

  /* Listing: search and category filter (category is kept in the address, e.g. #kafka) */
  var cards = document.querySelectorAll('.lx-card');
  var search = document.getElementById('lxSearch');
  var chips = document.querySelectorAll('.lx-chip');
  var empty = document.getElementById('lxEmpty');
  if (cards.length && chips.length) {
    var cat = 'all';
    function apply() {
      var q = (search && search.value || '').trim().toLowerCase();
      var shown = 0;
      cards.forEach(function (c) {
        var ok = (cat === 'all' || c.getAttribute('data-cat') === cat) &&
                 (!q || (c.getAttribute('data-text') || '').indexOf(q) !== -1);
        c.hidden = !ok;
        if (ok) shown++;
      });
      chips.forEach(function (ch) { ch.classList.toggle('is-active', ch.getAttribute('data-cat') === cat); });
      if (empty) empty.hidden = shown !== 0;
    }
    function fromHash() {
      var h = decodeURIComponent(location.hash.replace('#', ''));
      var match = Array.prototype.some.call(chips, function (ch) { return ch.getAttribute('data-cat') === h; });
      cat = match ? h : 'all';
      apply();
    }
    chips.forEach(function (ch) {
      ch.addEventListener('click', function () {
        cat = ch.getAttribute('data-cat');
        history.replaceState(null, '', cat === 'all' ? location.pathname : '#' + cat);
        apply();
      });
    });
    if (search) search.addEventListener('input', apply);
    window.addEventListener('hashchange', fromHash);
    fromHash();
  }
})();
