/**
 * 公共微信分享配置（转发给朋友 + 分享到朋友圈）
 */

const DEFAULT_TITLE = '训练记一记 · 记录每一次进步';
const DEFAULT_PATH = '/pages/home/home';

function buildShareAppMessage(options = {}) {
  return {
    title: options.title || DEFAULT_TITLE,
    path: options.path || DEFAULT_PATH
  };
}

function buildShareTimeline(options = {}) {
  const payload = {
    title: options.title || DEFAULT_TITLE
  };
  if (options.query) {
    payload.query = options.query;
  }
  return payload;
}

module.exports = {
  DEFAULT_TITLE,
  DEFAULT_PATH,
  buildShareAppMessage,
  buildShareTimeline
};
