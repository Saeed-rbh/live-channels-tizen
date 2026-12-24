const assert = require('node:assert/strict');
const create = require('../LiveChannels/motion.js');
let reduced = false, system = false, preference;
const env = {
  document: {body: {classList: {contains: () => reduced}}},
  matchMedia: () => ({get matches() {return system;}, addEventListener: (_, fn) => {preference = fn;}}),
  getComputedStyle: () => ({opacity: '0.6', transform: 'matrix(1, 0, 0, 1, 0, 5)'})
};
const motion = create(env), animations = [];
const element = {hidden: false, animate(frames, options) {
  const a = {frames, options, cancel() {this.cancelled = true;}, finish() {if(this.onfinish)this.onfinish();}};
  animations.push(a); return a;
}};
motion.enter(element);
assert.equal(motion.activeCount(), 1);
assert.equal(animations[0].options.duration, 220);
assert.deepEqual(Object.keys(animations[0].frames[0]), ['opacity', 'transform']);
animations[0].finish();
assert.equal(motion.activeCount(), 0);
motion.hide(element);
const leaving = animations.at(-1), staleFinish = leaving.onfinish;
assert.equal(motion.isLeaving(element), true);
motion.reveal(element);
assert.equal(leaving.cancelled, true);
assert.equal(animations.at(-1).frames[0].opacity, '0.6');
staleFinish();
assert.equal(element.hidden, false, 'cancelled hide cannot hide a newly revealed HUD');
assert.equal(motion.activeCount(), 1);
motion.enter(element);
assert.equal(motion.activeCount(), 1, 'rapid navigation replaces earlier motion');
motion.finishAll();
assert.equal(motion.activeCount(), 0);
motion.hide(element);
motion.finishAll();
assert.equal(element.hidden, true, 'settling an exit commits hidden state');
element.hidden = false;
reduced = true;
const count = animations.length;
motion.enter(element); motion.hide(element);
assert.equal(animations.length, count);
assert.equal(element.hidden, true);
reduced = false; element.hidden = false;
motion.hide(element); system = true; preference();
assert.equal(element.hidden, true);
assert.equal(motion.activeCount(), 0);
system = false;
const unsupported = {hidden: false}; motion.hide(unsupported);
assert.equal(unsupported.hidden, true);
motion.enter(null); motion.cancel(null);
console.log('Motion: interruption, stale callbacks, reduced motion, cleanup and fallback passed');
