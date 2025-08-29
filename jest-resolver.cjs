const jestResolve = require('jest-resolve');

module.exports = function (request, options) {
  // allow imports without .ts
  if (request.endsWith('.ts')) {
    request = request.replace(/\.ts$/, '');
  }
  return jestResolve.defaultResolver(request, options);
};