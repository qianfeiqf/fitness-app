/**
 * 公共微信分享配置（转发给朋友 + 分享到朋友圈）
 * - 转发给朋友：统一使用官方 5:4 品牌封面图，避免截屏泄露个人训练计划与数据
 * - 分享到朋友圈：默认不传 imageUrl，由微信自动展示小程序官方正方形头像图标，避免裁切
 */

const DEFAULT_TITLE = '训练记一记 · 记录每一次进步';
const DEFAULT_PATH = '/pages/home/home';
const DEFAULT_IMAGE_URL = '/assets/share-cover.jpg';

function buildShareAppMessage(options = {}) {
  return {
    title: options.title || DEFAULT_TITLE,
    path: options.path || DEFAULT_PATH,
    imageUrl: options.imageUrl || DEFAULT_IMAGE_URL
  };
}

function buildShareTimeline(options = {}) {
  const payload = {
    title: options.title || DEFAULT_TITLE
  };
  if (options.imageUrl) {
    payload.imageUrl = options.imageUrl;
  }
  if (options.query) {
    payload.query = options.query;
  }
  return payload;
}

module.exports = {
  DEFAULT_TITLE,
  DEFAULT_PATH,
  DEFAULT_IMAGE_URL,
  buildShareAppMessage,
  buildShareTimeline
};
