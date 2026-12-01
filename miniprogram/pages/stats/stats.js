/**
 * 统计页面
 */

const { find, findOne, insert, getCollection } = require('../../localdb/db.js');
const { getBigThreeOverview, get1RMHistory } = require('../../services/rm.js');
const { startPageTour, advancePageTour, skipPageTour } = require('../../utils/tour.js');
const { buildShareAppMessage, buildShareTimeline } = require('../../utils/share.js');

Page({
  data: {
    // 三大项概览
    bigThree: [],

    // 容量统计
    selectedPeriod: '7',
    periodOptions: [
      { key: '7', label: '7天' },
      { key: '30', label: '30天' },
      { key: '90', label: '90天' },
      { key: '365', label: '1年' }
    ],
    periodTabs: [
      { title: '7天' },
      { title: '30天' },
      { title: '90天' },
      { title: '1年' }
    ],
    periodTabIndex: 0,
    periodVolume: 0,
    volumeTrend: [],

    // PR记录
    recentPRs: [],

    // 1RM趋势图
    chartPeriods: [
      { key: '30', label: '1月' },
      { key: '90', label: '3月' },
      { key: '180', label: '6月' },
      { key: 'all', label: '全部' }
    ],
    chartPeriodTabs: [
      { title: '1月' },
      { title: '3月' },
      { title: '6月' },
      { title: '全部' }
    ],
    chartPeriodTabIndex: 1,
    chartPeriod: '90',

    // 肌群建议
    muscleAdvice: '',

    // 月度训练日历
    calendarYear: new Date().getFullYear(),
    calendarMonth: new Date().getMonth() + 1,
    calendarWeekdays: ['一', '二', '三', '四', '五', '六', '日'],
    calendarDays: [],
    calendarTrainedDays: 0,
    calendarIsCurrentMonth: true,
    selectedDateKey: '',
    selectedDaySessions: [],

    // 加载状态
    loading: true,

    // 训练悬浮窗
    trainingFloat: null,

    // 页面实战高亮引导
    coachTour: { visible: false, rect: {}, title: '', desc: '', stepText: '', nextText: '下一步', isLast: false }
  },

  onLoad() {
    this.calcNavBarHeight();
    this.loadStats();
  },

  calcNavBarHeight() {
    const menuButton = wx.getMenuButtonBoundingClientRect();
    const windowInfo = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const navHeight = menuButton.top + menuButton.height + (menuButton.top - windowInfo.statusBarHeight);
    this.setData({ navHeight });
  },

  onShow() {
    this.loadStats();
    this.checkTrainingFloat();
    const app = getApp();
    if (app && app.globalData && app.globalData.fullTourStage === 'stats') {
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
      if (this._statsTourTimer) clearTimeout(this._statsTourTimer);
      this._statsTourTimer = setTimeout(() => {
        const offset = app.globalData.fullTourOffset || 5;
        const total = app.globalData.fullTourTotal || (offset + 2);
        startPageTour(this, [
          {
            selector: '.calendar-grid',
            title: '训练日历一目了然',
            desc: '绿色标记打卡日期，点击任意一天即可查看当天的训练摘要。',
            radius: 16,
            pad: 10
          },
          {
            selector: '.history-entry',
            title: '训练历史与当天补练',
            desc: '点这里查看全部历史记录，当天完成的训练点进详情还支持继续补练或追加动作。',
            radius: 20
          }
        ], {
          startOffset: offset,
          totalCount: total,
          lastNextText: '完成引导',
          onFinish: () => {
            app.globalData.fullTourStage = null;
            this._redrawChartsAfterTour();
            wx.switchTab({
              url: '/pages/home/home',
              complete: () => {
                wx.showToast({ title: '开始训练', icon: 'none' });
              }
            });
          },
          onSkip: () => {
            this._redrawChartsAfterTour();
          }
        });
      }, 380);
    }
  },

  _redrawChartsAfterTour() {
    setTimeout(() => {
      this.drawRMChart();
      const { muscleData } = this.calcMuscleDistribution();
      this.drawRadarChart(muscleData);
    }, 120);
  },

  onCoachTourNext() {
    advancePageTour(this);
  },

  onCoachTourSkip() {
    skipPageTour(this);
  },

  /**
   * 检查是否有最小化的训练悬浮窗
   */
  checkTrainingFloat() {
    const app = getApp();
    if (app.globalData.trainingMinimized && app.globalData.trainingSnapshot) {
      this.setData({ trainingFloat: app.globalData.trainingSnapshot });
    } else {
      this.setData({ trainingFloat: null });
    }
  },

  /**
   * 点击悬浮窗返回训练页
   */
  onTapTrainingFloat() {
    const app = getApp();
    const snapshot = app.globalData.trainingSnapshot;
    if (snapshot && snapshot.sessionId) {
      // 清除悬浮窗标记，避免训练页加载时混乱
      app.globalData.trainingMinimized = false;
      app.globalData.trainingMinimizedSessionId = null;
      wx.navigateTo({
        url: '/pages/home/training/training?sessionId=' + snapshot.sessionId
      });
    }
  },

  /**
   * 加载统计数据
   */
  loadStats() {
    this.setData({ loading: true });
    this._backfillOrphanCustomExercises();

    const periodDays = parseInt(this.data.selectedPeriod, 10);

    // 获取三大项1RM概览
    const bigThree = getBigThreeOverview();

    // 计算周期训练容量
    const periodVolume = this.calcPeriodVolume(periodDays);

    // 计算容量趋势
    const volumeTrend = this.calcVolumeTrend(periodDays);

    // 获取近期PR记录
    const recentPRs = this.getRecentPRs();

    // 计算肌群分布和建议
    const { muscleData, muscleAdvice } = this.calcMuscleDistribution();

    this.setData({
      bigThree,
      periodVolume,
      volumeTrend,
      recentPRs,
      muscleAdvice,
      loading: false
    });

    // 构建月度训练日历
    this.buildCalendar(this.data.calendarYear, this.data.calendarMonth);

    // 延迟绘制图表，等待 DOM 更新
    setTimeout(() => {
      this.drawRMChart();
      this.drawRadarChart(muscleData);
    }, 300);
  },

  /**
   * 计算肌群训练分布（近30天）
   */
  calcMuscleDistribution() {
    const now = Date.now();
    const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;

    // 获取近30天的训练组
    const sessions = find('sessions', s =>
      s.status === 'completed' && s.completed_at >= thirtyDaysAgo
    );

    const muscleGroups = ['胸部', '背部', '下肢', '硬拉', '肩部', '手臂', '核心'];
    const muscleVolumes = {};
    muscleGroups.forEach(g => muscleVolumes[g] = 0);

    sessions.forEach(session => {
      const sets = find('session_sets', { session_id: session.id });
      sets.forEach(set => {
        if (set.status === 'completed') {
          const exercise = findOne('exercises', { id: set.exercise_id });
          if (exercise && exercise.muscle_group) {
            const weightMult = set.weight_mode === 'single' ? 2 : 1;
            const volume = (set.actual_weight || 0) * weightMult * (set.actual_reps || 0);
            muscleVolumes[exercise.muscle_group] = (muscleVolumes[exercise.muscle_group] || 0) + volume;
          }
        }
      });
    });

    // 找出训练量最小和最大的肌群
    const sorted = muscleGroups
      .map(g => ({ group: g, volume: muscleVolumes[g] || 0 }))
      .sort((a, b) => b.volume - a.volume);

    const max = sorted[0];
    const min = sorted[sorted.length - 1];

    let advice = '';
    if (max.volume > 0 && min.volume === 0) {
      advice = `注意：${min.group} 近30天没有训练记录，建议增加相关训练`;
    } else if (max.volume > 0 && min.volume / max.volume < 0.3) {
      advice = `建议：${min.group} 训练量偏低，可以适当增加以保持肌群均衡发展`;
    } else if (sorted.filter(s => s.volume > 0).length >= 5) {
      advice = '肌群训练分布均衡，继续保持！';
    }

    // 归一化数据（以最大值为100%）
    const maxVolume = max.volume || 1;
    const muscleData = muscleGroups.map(g => ({
      name: g,
      value: muscleVolumes[g] ? Math.min((muscleVolumes[g] / maxVolume) * 100, 100) : 0
    }));

    return { muscleData, muscleAdvice: advice };
  },

  /**
   * 绘制肌群雷达图
   */
  drawRadarChart(muscleData) {
    if (!muscleData) return;

    const query = wx.createSelectorQuery().in(this);
    query.select('#muscleRadarChart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res[0]) return;
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        const dpr = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio;
        const width = res[0].width;
        const height = res[0].height;

        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.scale(dpr, dpr);

        this.renderRadarChart(ctx, width, height, muscleData);
      });
  },

  /**
   * 渲染雷达图
   */
  renderRadarChart(ctx, width, height, muscleData) {
    const centerX = width / 2;
    const centerY = height / 2 - 10;
    const radius = Math.min(width, height) / 2 - 50;
    const count = muscleData.length;

    ctx.clearRect(0, 0, width, height);

    if (muscleData.every(d => d.value === 0)) {
      ctx.font = '14px sans-serif';
      ctx.fillStyle = '#999';
      ctx.textAlign = 'center';
      ctx.fillText('暂无数据，完成训练后将自动生成', width / 2, height / 2);
      return;
    }

    // 绘制网格（5层）
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 5; i++) {
      ctx.beginPath();
      const r = (radius / 5) * i;
      for (let j = 0; j < count; j++) {
        const angle = (Math.PI * 2 / count) * j - Math.PI / 2;
        const x = centerX + Math.cos(angle) * r;
        const y = centerY + Math.sin(angle) * r;
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // 绘制轴线
    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 / count) * i - Math.PI / 2;
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(x, y);
      ctx.stroke();
    }

    // 绘制数据区域
    ctx.fillStyle = 'rgba(26, 26, 26, 0.15)';
    ctx.strokeStyle = '#1A1A1A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    muscleData.forEach((d, i) => {
      const angle = (Math.PI * 2 / count) * i - Math.PI / 2;
      const r = radius * (d.value / 100);
      const x = centerX + Math.cos(angle) * r;
      const y = centerY + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 绘制数据点
    muscleData.forEach((d, i) => {
      const angle = (Math.PI * 2 / count) * i - Math.PI / 2;
      const r = radius * (d.value / 100);
      const x = centerX + Math.cos(angle) * r;
      const y = centerY + Math.sin(angle) * r;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#1A1A1A';
      ctx.fill();
    });

    // 绘制标签
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#666';
    muscleData.forEach((d, i) => {
      const angle = (Math.PI * 2 / count) * i - Math.PI / 2;
      const labelR = radius + 20;
      const x = centerX + Math.cos(angle) * labelR;
      const y = centerY + Math.sin(angle) * labelR;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.name, x, y);
    });
  },

  /**
   * 计算指定周期总容量
   */
  calcPeriodVolume(periodDays) {
    const now = Date.now();
    const periodStart = now - periodDays * 24 * 60 * 60 * 1000;

    const sessions = find('sessions', s => s.status === 'completed' && s.completed_at >= periodStart);

    let totalVolume = 0;
    sessions.forEach(session => {
      const sets = find('session_sets', { session_id: session.id });
      sets.forEach(set => {
        if (set.status === 'completed') {
          totalVolume += (set.actual_weight || 0) * (set.weight_mode === 'single' ? 2 : 1) * (set.actual_reps || 0);
        }
      });
    });

    return totalVolume;
  },

  /**
   * 计算容量趋势（支持 7/30/90/365 天）
   */
  calcVolumeTrend(periodDays) {
    // 确定分段策略
    let segmentCount;
    if (periodDays <= 7) {
      segmentCount = 7;
    } else if (periodDays <= 30) {
      segmentCount = 6;
    } else if (periodDays <= 90) {
      segmentCount = 6;
    } else {
      segmentCount = 12;
    }

    const nowDate = new Date();
    nowDate.setHours(23, 59, 59, 999);
    const startDate = new Date(nowDate);
    startDate.setDate(startDate.getDate() - periodDays + 1);
    startDate.setHours(0, 0, 0, 0);

    const totalMs = nowDate.getTime() - startDate.getTime();
    const rawData = [];
    let maxVolume = 0;

    for (let i = 0; i < segmentCount; i++) {
      const segStart = new Date(startDate.getTime() + (i / segmentCount) * totalMs);
      const segEnd = new Date(startDate.getTime() + ((i + 1) / segmentCount) * totalMs);
      if (i === segmentCount - 1) {
        segEnd.setTime(nowDate.getTime());
      }

      const sessions = find('sessions', s =>
        s.status === 'completed' &&
        s.completed_at >= segStart.getTime() &&
        s.completed_at <= segEnd.getTime()
      );

      let segVolume = 0;
      sessions.forEach(session => {
        const sets = find('session_sets', { session_id: session.id });
        sets.forEach(set => {
          if (set.status === 'completed') {
            segVolume += (set.actual_weight || 0) * (set.weight_mode === 'single' ? 2 : 1) * (set.actual_reps || 0);
          }
        });
      });

      // 生成标签
      let label;
      if (periodDays <= 7) {
        const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
        label = days[segStart.getDay()];
      } else if (periodDays <= 30) {
        label = `${segStart.getMonth() + 1}-${segStart.getDate()}`;
      } else if (periodDays <= 90) {
        label = `${segStart.getMonth() + 1}/${segStart.getDate()}`;
      } else {
        label = `${segStart.getMonth() + 1}月`;
      }

      rawData.push({ date: label, volume: segVolume });
      if (segVolume > maxVolume) {
        maxVolume = segVolume;
      }
    }

    const referenceVolume = maxVolume > 0 ? maxVolume : 15000;
    return rawData.map(item => ({
      date: item.date,
      volume: item.volume,
      barHeight: item.volume > 0 ? Math.round((item.volume / referenceVolume) * 80) : 0,
      barStyle: `height: ${item.volume > 0 ? Math.round((item.volume / referenceVolume) * 80) : 0}%;`
    }));
  },

  /**
   * 自动补回历史遗留的未入库 custom_ 自定义动作，避免 PR 显示原始 ID
   */
  _backfillOrphanCustomExercises() {
    const validGroups = ['胸部', '背部', '下肢', '硬拉', '肩部', '手臂', '核心'];
    const allSets = getCollection('session_sets') || [];
    const allSessions = getCollection('sessions') || [];
    const allRM = getCollection('rm_history') || [];
    const orphanIds = new Set();
    allRM.forEach(r => {
      if (r && r.exercise_id && String(r.exercise_id).startsWith('custom_') && !findOne('exercises', { id: r.exercise_id })) {
        orphanIds.add(r.exercise_id);
      }
    });
    allSets.forEach(s => {
      if (s && s.exercise_id && String(s.exercise_id).startsWith('custom_') && !findOne('exercises', { id: s.exercise_id })) {
        orphanIds.add(s.exercise_id);
      }
    });
    orphanIds.forEach(exId => {
      const matchedSet = allSets.find(s => s && s.exercise_id === exId && s.exercise_name);
      let name = matchedSet ? matchedSet.exercise_name : '';
      let muscleGroup = '';
      for (let i = 0; i < allSessions.length; i++) {
        const list = allSessions[i] && allSessions[i].pending_exercises;
        if (!Array.isArray(list)) continue;
        const found = list.find(pe => pe && pe.exercise_id === exId);
        if (found) {
          if (!name) name = found.exercise_name || found.name || '';
          if (found.muscle_group && validGroups.includes(found.muscle_group)) {
            muscleGroup = found.muscle_group;
          }
          break;
        }
      }
      if (name) {
        insert('exercises', {
          id: exId,
          name,
          muscle_group: muscleGroup || '核心',
          equipment: '',
          is_system: false,
          alternatives: [],
          created_at: Date.now()
        });
      }
    });
  },

  /**
   * 获取近期PR记录
   */
  getRecentPRs() {
    const allRecords = find('rm_history')
      .filter(r => r.is_new_pr)
      .sort((a, b) => b.recorded_at - a.recorded_at)
      .slice(0, 10);

    return allRecords.map(r => {
      const exercise = findOne('exercises', { id: r.exercise_id });
      let displayName = (exercise && exercise.name) || r.exercise_name || '';
      if (!displayName) {
        const matchedSet = findOne('session_sets', { exercise_id: r.exercise_id });
        if (matchedSet && matchedSet.exercise_name) {
          displayName = matchedSet.exercise_name;
        }
      }
      const date = new Date(r.recorded_at);
      return {
        date: `${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')}`,
        exercise: displayName || '自定义动作',
        value: r.estimated_1rm.toFixed(1) + 'kg',
        type: '1RM'
      };
    });
  },

  /**
   * 查看训练历史
   */
  onViewHistory() {
    wx.navigateTo({
      url: '/pages/history/history'
    });
  },

  onGoToHome() {
    wx.switchTab({
      url: '/pages/home/home'
    });
  },

  onSelectVolumePeriodPill(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (Number.isNaN(index) || index === this.data.periodTabIndex) return;
    const period = this.data.periodOptions[index].key;
    this.setData({ selectedPeriod: period, periodTabIndex: index });
    this.loadStats();
  },

  onSelectChartPeriodPill(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (Number.isNaN(index) || index === this.data.chartPeriodTabIndex) return;
    const period = this.data.chartPeriods[index].key;
    this.setData({ chartPeriod: period, chartPeriodTabIndex: index });
    this.drawRMChart();
  },

  /**
   * 切换容量周期 Tab（兼容）
   */
  onPeriodTabChange(e) {
    const index = e.detail.index;
    const period = this.data.periodOptions[index].key;
    this.setData({ selectedPeriod: period, periodTabIndex: index });
    this.loadStats();
  },

  /**
   * 切换图表时间范围 Tab（兼容）
   */
  onChartPeriodTabChange(e) {
    const index = e.detail.index;
    const period = this.data.chartPeriods[index].key;
    this.setData({ chartPeriod: period, chartPeriodTabIndex: index });
    this.drawRMChart();
  },

  /**
   * 绘制 1RM 趋势图
   */
  drawRMChart() {
    const query = wx.createSelectorQuery().in(this);
    query.select('#rmTrendChart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res[0]) return;
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        const dpr = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio;
        const width = res[0].width;
        const height = res[0].height;

        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.scale(dpr, dpr);

        this.renderChart(ctx, width, height);
      });
  },

  /**
   * 渲染图表
   */
  renderChart(ctx, width, height) {
    const padding = { top: 30, right: 20, bottom: 40, left: 50 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    // 清空画布
    ctx.clearRect(0, 0, width, height);

    // 获取三大项数据
    const bigThreeIds = [
      { name: '卧推', color: '#1A1A1A', id: this.findExerciseId('卧推') },
      { name: '深蹲', color: '#666666', id: this.findExerciseId('深蹲') },
      { name: '硬拉', color: '#999999', id: this.findExerciseId('硬拉') }
    ];

    // 获取时间范围
    const period = this.data.chartPeriod;
    const now = Date.now();
    let startTime = 0;
    if (period !== 'all') {
      startTime = now - parseInt(period) * 24 * 60 * 60 * 1000;
    }

    // 收集数据
    const datasets = bigThreeIds.map(item => {
      if (!item.id) return { ...item, data: [] };
      const records = getCollection('rm_history')
        .filter(r => r.exercise_id === item.id && r.recorded_at >= startTime)
        .sort((a, b) => a.recorded_at - b.recorded_at);

      // 按日期去重，保留每天的最高值（并按当天 0 点对齐 X 轴）
      const dailyMax = {};
      records.forEach(r => {
        const dateKey = this.formatDateKey(r.recorded_at);
        const d = new Date(r.recorded_at);
        const dayTime = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        if (!dailyMax[dateKey] || r.estimated_1rm > dailyMax[dateKey].value) {
          dailyMax[dateKey] = {
            date: dateKey,
            label: `${d.getMonth() + 1}/${d.getDate()}`,
            value: r.estimated_1rm,
            time: r.recorded_at,
            dayTime
          };
        }
      });

      return {
        ...item,
        data: Object.values(dailyMax).sort((a, b) => a.dayTime - b.dayTime)
      };
    }).filter(d => d.data.length > 0);

    if (datasets.length === 0) {
      ctx.font = '14px sans-serif';
      ctx.fillStyle = '#999';
      ctx.textAlign = 'center';
      ctx.fillText('暂无数据，完成训练后将自动生成', width / 2, height / 2);
      return;
    }

    // 计算数值与日期范围
    let minValue = Infinity, maxValue = -Infinity;
    const dayMap = {};

    datasets.forEach(ds => {
      ds.data.forEach(d => {
        minValue = Math.min(minValue, d.value);
        maxValue = Math.max(maxValue, d.value);
        dayMap[d.date] = { dayTime: d.dayTime, label: d.label };
      });
    });

    const uniqueDays = Object.values(dayMap).sort((a, b) => a.dayTime - b.dayTime);
    const isSingleDay = uniqueDays.length === 1;
    const minDayTime = uniqueDays[0].dayTime;
    const maxDayTime = uniqueDays[uniqueDays.length - 1].dayTime;
    const dayTimeRange = maxDayTime - minDayTime || 1;

    // 留一些边距（所有值相等时给上下 10% 或至少 ±5kg 的呼吸空间）
    const valueRange = maxValue - minValue;
    const valueMargin = valueRange > 0 ? Math.max(valueRange * 0.15, 2) : Math.max(maxValue * 0.15, 5);
    const yMin = Math.max(0, minValue - valueMargin);
    const yMax = maxValue + valueMargin;

    const getX = (dayTime) => {
      if (isSingleDay) return padding.left + chartWidth / 2;
      return padding.left + ((dayTime - minDayTime) / dayTimeRange) * chartWidth;
    };
    const getY = (val) => padding.top + ((yMax - val) / (yMax - yMin)) * chartHeight;

    // 绘制网格线与 Y 轴标签
    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    ctx.lineWidth = 1;
    const gridLines = 5;
    for (let i = 0; i <= gridLines; i++) {
      const y = padding.top + chartHeight * (i / gridLines);
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(padding.left + chartWidth, y);
      ctx.stroke();

      const value = yMax - (yMax - yMin) * (i / gridLines);
      ctx.fillStyle = '#999';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(Math.round(value) + 'kg', padding.left - 8, y + 4);
    }

    // 绘制 X 轴标签（按实际不重复日期显示，避免同日刷屏）
    ctx.fillStyle = '#999';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    if (isSingleDay) {
      ctx.fillText(uniqueDays[0].label, padding.left + chartWidth / 2, padding.top + chartHeight + 20);
    } else if (uniqueDays.length <= 5) {
      uniqueDays.forEach(d => {
        ctx.fillText(d.label, getX(d.dayTime), padding.top + chartHeight + 20);
      });
    } else {
      const xLabels = 4;
      let prevLabel = '';
      for (let i = 0; i <= xLabels; i++) {
        const x = padding.left + chartWidth * (i / xLabels);
        const time = minDayTime + dayTimeRange * (i / xLabels);
        const date = new Date(time);
        const label = `${date.getMonth() + 1}/${date.getDate()}`;
        if (label !== prevLabel) {
          ctx.fillText(label, x, padding.top + chartHeight + 20);
          prevLabel = label;
        }
      }
    }

    // 单日数据时顶部给一句轻提示
    if (isSingleDay) {
      ctx.fillStyle = '#AAAAAA';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('记录更多日期的三大项后自动连成趋势线', padding.left + chartWidth / 2, 14);
    }

    // 绘制折线与数据点（单日单点也正常画点与数值）
    datasets.forEach((ds, dsIdx) => {
      if (ds.data.length >= 2) {
        ctx.strokeStyle = ds.color;
        ctx.lineWidth = 2.5;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        ctx.beginPath();
        ds.data.forEach((point, idx) => {
          const x = getX(point.dayTime);
          const y = getY(point.value);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      // 绘制数据点
      ctx.fillStyle = ds.color;
      const dotRadius = (isSingleDay || ds.data.length === 1) ? 4 : 3;
      ds.data.forEach(point => {
        const x = getX(point.dayTime);
        const y = getY(point.value);
        ctx.beginPath();
        ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
        ctx.fill();

        if (isSingleDay) {
          ctx.font = '11px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(`${ds.name} ${Math.round(point.value)}kg`, x + 10, y + 4 + (dsIdx > 0 ? 0 : 0));
        }
      });
    });
  },

  /**
   * 根据名称查找动作 ID
   */
  findExerciseId(name) {
    const exercises = getCollection('exercises');
    // 精确名称映射，避免 .includes 匹配到错误变体
    const exactMap = { '卧推': '杠铃卧推', '深蹲': '杠铃深蹲', '硬拉': '传统硬拉' };
    const exactName = exactMap[name] || name;
    const ex = exercises.find(e => e.name === exactName);
    return ex ? ex.id : null;
  },

  /**
   * 格式化日期键
   */
  formatDateKey(timestamp) {
    const d = new Date(timestamp);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },

  /**
   * 构建指定年月的训练日历数据
   */
  buildCalendar(year, month) {
    const now = new Date();
    const todayKey = this.formatDateKey(now.getTime());
    const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1;

    const allSessions = (getCollection('sessions') || []).filter(s => s && s.status === 'completed');
    const allSets = getCollection('session_sets') || [];
    const setsBySession = {};
    allSets.forEach(set => {
      if (set && set.status === 'completed' && set.session_id) {
        if (!setsBySession[set.session_id]) setsBySession[set.session_id] = [];
        setsBySession[set.session_id].push(set);
      }
    });

    const dayMap = {};
    allSessions.forEach(s => {
      const ts = s.completed_at || s.updated_at || s.started_at;
      if (!ts) return;
      const d = new Date(ts);
      if (d.getFullYear() !== year || d.getMonth() + 1 !== month) return;

      const dateKey = this.formatDateKey(ts);
      const sets = setsBySession[s.id] || s.completed_sets || [];
      let volume = 0;
      sets.forEach(set => {
        volume += (Number(set.actual_weight) || 0) * (set.weight_mode === 'single' ? 2 : 1) * (Number(set.actual_reps) || 0);
      });

      const durationMins = s.total_duration_seconds
        ? Math.max(1, Math.floor(s.total_duration_seconds / 60))
        : (s.started_at && s.completed_at ? Math.max(1, Math.floor((s.completed_at - s.started_at) / 60000)) : 0);

      const planName = s.plan_name || (s.is_free_workout ? '自由训练' : '计划训练');
      const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

      if (!dayMap[dateKey]) dayMap[dateKey] = [];
      dayMap[dateKey].push({
        id: s.id,
        planName,
        isFreeWorkout: !!s.is_free_workout,
        setCount: sets.length,
        volume: Math.round(volume),
        duration: durationMins > 0 ? `${durationMins}分钟` : '--',
        timeStr,
        completedAt: ts
      });
    });

    Object.keys(dayMap).forEach(k => {
      dayMap[k].sort((a, b) => b.completedAt - a.completedAt);
    });

    const firstDayOfWeek = (new Date(year, month - 1, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month, 0).getDate();
    const calendarDays = [];

    for (let i = 0; i < firstDayOfWeek; i++) {
      calendarDays.push({ isEmpty: true });
    }

    let trainedDays = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const sessions = dayMap[dateKey] || [];
      const hasWorkout = sessions.length > 0;
      if (hasWorkout) trainedDays++;

      calendarDays.push({
        isEmpty: false,
        day,
        dateKey,
        isToday: dateKey === todayKey,
        hasWorkout,
        planTag: hasWorkout ? sessions[0].planName : '',
        sessionCount: sessions.length,
        sessions
      });
    }

    const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;
    const selectedDateKey = this.data.selectedDateKey && this.data.selectedDateKey.startsWith(monthPrefix)
      ? this.data.selectedDateKey
      : (isCurrentMonth && dayMap[todayKey] ? todayKey : '');
    const selectedDaySessions = selectedDateKey ? (dayMap[selectedDateKey] || []) : [];

    this.setData({
      calendarYear: year,
      calendarMonth: month,
      calendarDays,
      calendarTrainedDays: trainedDays,
      calendarIsCurrentMonth: isCurrentMonth,
      selectedDateKey,
      selectedDaySessions
    });
  },

  onPrevMonth() {
    let { calendarYear, calendarMonth } = this.data;
    if (calendarMonth === 1) {
      calendarYear -= 1;
      calendarMonth = 12;
    } else {
      calendarMonth -= 1;
    }
    this.setData({ selectedDateKey: '', selectedDaySessions: [] });
    this.buildCalendar(calendarYear, calendarMonth);
  },

  onNextMonth() {
    let { calendarYear, calendarMonth } = this.data;
    if (calendarMonth === 12) {
      calendarYear += 1;
      calendarMonth = 1;
    } else {
      calendarMonth += 1;
    }
    this.setData({ selectedDateKey: '', selectedDaySessions: [] });
    this.buildCalendar(calendarYear, calendarMonth);
  },

  onBackToCurrentMonth() {
    const now = new Date();
    this.setData({ selectedDateKey: '', selectedDaySessions: [] });
    this.buildCalendar(now.getFullYear(), now.getMonth() + 1);
  },

  onSelectCalendarDay(e) {
    const { dateKey } = e.currentTarget.dataset;
    if (!dateKey) return;

    if (this.data.selectedDateKey === dateKey) {
      this.setData({ selectedDateKey: '', selectedDaySessions: [] });
      return;
    }

    const dayObj = this.data.calendarDays.find(d => !d.isEmpty && d.dateKey === dateKey);
    this.setData({
      selectedDateKey: dateKey,
      selectedDaySessions: dayObj ? dayObj.sessions : []
    });
  },

  onViewSessionDetail(e) {
    const { sessionId } = e.currentTarget.dataset;
    if (!sessionId) return;
    wx.navigateTo({
      url: '/pages/history/detail/detail?sessionId=' + sessionId
    });
  },

  onShareAppMessage() {
    return buildShareAppMessage();
  },

  onShareTimeline() {
    return buildShareTimeline();
  }
});
