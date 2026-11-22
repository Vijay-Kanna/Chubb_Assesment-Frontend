module.exports = {
  '/api/**': {
    target: 'http://127.0.0.1:4311',
    changeOrigin: true,
  },
};
