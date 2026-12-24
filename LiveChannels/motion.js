/* Short compositor-friendly motion. No snapshots, permanent layers, or animated blur. */
(function (root) {
  'use strict';
  function create(env) {
    var active = new Set();
    var byElement = new WeakMap();
    var media = env.matchMedia ? env.matchMedia('(prefers-reduced-motion: reduce)') : null;
    function enabled() {
      return !(media && media.matches) && !env.document.body.classList.contains('reduce-motion');
    }
    function cancel(element) {
      var item = element && byElement.get(element);
      if (!item) return;
      item.animation.onfinish = item.animation.oncancel = null;
      byElement.delete(element);
      active.delete(item);
      item.animation.cancel();
    }
    function run(element, leaving, controls, done) {
      if (!element) return;
      var previous = byElement.get(element), from;
      // Read the current frame only when reversing an in-flight animation.
      if (previous && env.getComputedStyle) {
        var style = env.getComputedStyle(element);
        from = {opacity: style.opacity, transform: style.transform};
      }
      cancel(element);
      if (!enabled() || typeof element.animate !== 'function' || element.hidden) {
        if (done) done();
        return;
      }
      var rest = {opacity: 1, transform: 'none'};
      var start = from || (leaving ? rest : {opacity: controls ? 0 : 0.4, transform: 'translateY(' + (controls ? 14 : 8) + 'px)'});
      var end = leaving ? {opacity: 0, transform: 'translateY(8px)'} : rest;
      var animation;
      try {
        animation = element.animate([start, end], {duration: leaving ? 140 : controls ? 180 : 220, easing: leaving ? 'ease-in' : 'cubic-bezier(.2,.7,.2,1)', fill: 'none'});
      } catch (error) { if (done) done(); return; }
      var item = {element: element, animation: animation, leaving: leaving};
      byElement.set(element, item);
      active.add(item);
      function cleanup() {
        if (byElement.get(element) !== item) return false;
        byElement.delete(element);
        active.delete(item);
        animation.onfinish = animation.oncancel = null;
        return true;
      }
      animation.onfinish = function () { if (cleanup() && done) done(); };
      animation.oncancel = cleanup;
    }
    function finishAll() {
      Array.from(active).forEach(function (item) {
        var finish = item.animation.onfinish;
        try { item.animation.finish(); } catch (error) {}
        // Commit immediately as reduced-motion changes can occur between frames.
        if (finish) finish();
        item.animation.cancel();
      });
    }
    function onPreference() { if (!enabled()) finishAll(); }
    if (media) {
      if (media.addEventListener) media.addEventListener('change', onPreference);
      else if (media.addListener) media.addListener(onPreference);
    }
    return {
      enabled: enabled,
      enter: function (element) { run(element, false, false); },
      reveal: function (element) { run(element, false, true); },
      hide: function (element) {
        if (!element || element.hidden || (byElement.get(element) || {}).leaving) return;
        run(element, true, true, function () { element.hidden = true; });
      },
      cancel: cancel,
      isLeaving: function (element) { return Boolean((byElement.get(element) || {}).leaving); },
      finishAll: finishAll,
      activeCount: function () { return active.size; }
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = create;
  else root.tvMotion = create(root);
}(this));
