const config = require('flarum-webpack-config');

module.exports = (...args) => {
  let base = config();
  if (typeof base === 'function') base = base(...args);

  // `import m from 'mithril'` is core's own Mithril, the global `m`: never a second copy in the bundle.
  base.externals = [{ mithril: 'm' }, ...base.externals];

  return base;
};
