/**
 * 计划详情页面
 * 支持用户计划(planId)和经典模板(templateId)两种模式
 */

const { findOne, find, update, remove } = require('../../../localdb/db.js');
const { requireLogin, handleLoginSuccess, handleLoginClose } = require('../../../utils/auth.js');
const { buildShareAppMessage, buildShareTimeline } = require('../../../utils/share.js');

Page({
  data: {
    planId: null,
    templateId: null,
    isTemplate: false,
    plan: null,
    exercises: [],
    groupedExercises: {},
    weekSchedule: [],
    trainingDaysList: [],
    activeDayCount: 0,
    restDayCount: 0,
    loading: true,
    showIntro: false,
    showDeleteModal: false,
    showExerciseDetail: false,
    detailExercise: null,
    gifLoadError: false,
    loginSheet: { visible: false, desc: '' }
  },

  onLoad(options) {
    if (options.planId) {
      this.setData({ planId: options.planId, isTemplate: false });
      this.loadPlan(options.planId);
    } else if (options.templateId) {
      this.setData({ templateId: options.templateId, isTemplate: true });
      this.loadTemplate(options.templateId);
    }
  },

  onShow() {
    if (!this.data.isTemplate && this.data.planId) {
      this.loadPlan(this.data.planId);
    }
  },

  /**
   * 加载用户计划详情
   */
  loadPlan(planId) {
    this.setData({ loading: true });

    const plan = findOne('plans', { id: planId });

    if (!plan) {
      wx.showToast({ title: '计划不存在', icon: 'error' });
      wx.navigateBack();
      return;
    }

    // 获取计划动作
    const planExercises = find('plan_exercises', { plan_id: planId });

    // 获取动作详情并按日期分组
    const exercisesWithDetails = planExercises.map(pe => {
      const exercise = findOne('exercises', { id: pe.exercise_id });
      return {
        ...pe,
        exercise_name: exercise ? exercise.name : '未知动作',
        muscle_group: exercise ? exercise.muscle_group : '',
        equipment: exercise ? (exercise.equipment || '') : '',
        target_muscles: exercise ? (exercise.target_muscles || '') : '',
        description: exercise ? (exercise.description || '') : '',
        tips: exercise ? (exercise.tips || '') : '',
        name_en: exercise ? exercise.name_en : '',
        video_url: exercise ? exercise.video_url : ''
      };
    }).filter(e => e !== null);

    // 按星期几分组
    const grouped = {};
    const weekDays = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

    exercisesWithDetails.forEach(ex => {
      const day = ex.day_of_week;
      if (!grouped[day]) {
        grouped[day] = [];
      }
      grouped[day].push(ex);
    });

    // 构建训练日列表（仅展示有动作的训练日，隐藏休息日空卡）
    const weekSchedule = this.buildWeekSchedule(grouped, weekDays);
    const trainingDaysList = weekSchedule.filter(d => !d.isRest);
    const activeDayCount = trainingDaysList.length;
    const restDayCount = Math.max(0, 7 - activeDayCount);

    this.setData({
      plan,
      exercises: exercisesWithDetails,
      groupedExercises: grouped,
      weekSchedule,
      trainingDaysList,
      activeDayCount,
      restDayCount,
      loading: false
    });
  },

  /**
   * 加载经典模板详情
   */
  loadTemplate(templateId) {
    this.setData({ loading: true });

    const template = findOne('plan_templates', { id: templateId });

    if (!template) {
      wx.showToast({ title: '计划不存在', icon: 'error' });
      wx.navigateBack();
      return;
    }

    // 获取动作名称映射
    const exercises = find('exercises') || [];
    const exerciseMap = {};
    exercises.forEach(ex => {
      exerciseMap[ex.id] = ex;
    });

    // 构建带详情的动作列表
    const exercisesWithDetails = (template.exercises || []).map(ex => {
      const exercise = exerciseMap[ex.exercise_id];
      return {
        ...ex,
        exercise_name: exercise ? exercise.name : (ex.name || '未知动作'),
        muscle_group: exercise ? exercise.muscle_group : '',
        equipment: exercise ? (exercise.equipment || '') : '',
        target_muscles: exercise ? (exercise.target_muscles || '') : '',
        description: exercise ? (exercise.description || '') : '',
        tips: exercise ? (exercise.tips || '') : '',
        name_en: exercise ? exercise.name_en : '',
        video_url: exercise ? exercise.video_url : ''
      };
    });

    // 按星期几分组
    const grouped = {};
    const weekDays = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

    exercisesWithDetails.forEach(ex => {
      const day = ex.day_of_week || 0;
      if (!grouped[day]) {
        grouped[day] = [];
      }
      grouped[day].push(ex);
    });

    // 构建训练日列表（仅展示有动作的训练日，隐藏休息日空卡）
    const weekSchedule = this.buildWeekSchedule(grouped, weekDays);
    const trainingDaysList = weekSchedule.filter(d => !d.isRest);
    const activeDayCount = template.training_days || trainingDaysList.length;
    const restDayCount = Math.max(0, 7 - activeDayCount);

    // 构建 plan 对象用于页面展示
    const plan = {
      id: template.id,
      name: template.name,
      description: template.description,
      status: 'template',
      cycle_type: template.cycle_type || 'natural_week',
      training_days: template.training_days,
      difficulty: template.difficulty,
      background: template.background,
      suitable_for: template.suitable_for,
      notes: template.notes
    };

    this.setData({
      plan,
      exercises: exercisesWithDetails,
      groupedExercises: grouped,
      weekSchedule,
      trainingDaysList,
      activeDayCount,
      restDayCount,
      loading: false
    });
  },

  /**
   * 构建完整的周训练安排（包含休息日）
   */
  buildWeekSchedule(grouped, weekDays) {
    const schedule = [];
    for (let day = 1; day <= 7; day++) {
      const exercises = grouped[day] || [];
      schedule.push({
        day,
        dayName: weekDays[day],
        isRest: exercises.length === 0,
        exercises
      });
    }
    return schedule;
  },

  /**
   * 切换介绍显示
   */
  onToggleIntro() {
    this.setData({ showIntro: !this.data.showIntro });
  },

  /**
   * 查看动作要领抽屉
   */
  onViewExerciseDetail(e) {
    const { exerciseId } = e.currentTarget.dataset;
    if (!exerciseId) return;
    const ex = findOne('exercises', { id: exerciseId });
    if (!ex) return;
    this.setData({
      showExerciseDetail: true,
      detailExercise: ex,
      gifLoadError: false
    });
  },

  onGifLoadError() {
    this.setData({ gifLoadError: true });
  },

  onCloseExerciseDetail() {
    this.setData({
      showExerciseDetail: false,
      detailExercise: null,
      gifLoadError: false
    });
  },

  /**
   * 查看动作教学视频
   */
  onViewVideo(e) {
    const { videoUrl, exerciseName } = e.currentTarget.dataset;
    if (videoUrl) {
      wx.navigateTo({
        url: '/pages/exercises/video/video?url=' + encodeURIComponent(videoUrl) + '&name=' + encodeURIComponent(exerciseName)
      });
    } else {
      wx.showToast({ title: '暂无教学视频', icon: 'none' });
    }
  },

  /**
   * 使用此模板（模板模式）
   */
  onLoginSheetSuccess() {
    handleLoginSuccess(this);
  },

  onLoginSheetClose() {
    handleLoginClose(this);
  },

  onUseTemplate() {
    const { templateId } = this.data;
    requireLogin(this, '登录后即可使用该模板并按需调整', () => {
      wx.navigateTo({
        url: '/pages/plans/create/create?templateId=' + templateId
      });
    });
  },

  /**
   * 空操作
   */
  noop() {},

  /**
   * 恢复计划（支持首页多计划并行，不再强行暂停其他计划）
   */
  onActivatePlan() {
    requireLogin(this, '登录后即可管理你的训练计划', () => {
      const { plan } = this.data;
      update('plans', plan.id, { status: 'active', updated_at: Date.now() });
      wx.showToast({ title: '计划已恢复', icon: 'success' });
      this.loadPlan(plan.id);
      this._triggerSilentSync();
    });
  },

  /**
   * 暂停计划（从首页移出，保留记录可随时恢复）
   */
  onArchivePlan() {
    requireLogin(this, '登录后即可管理你的训练计划', () => {
      const { plan } = this.data;
      update('plans', plan.id, { status: 'archived', updated_at: Date.now() });
      wx.showToast({ title: '计划已暂停', icon: 'success' });
      this.loadPlan(plan.id);
      this._triggerSilentSync();
    });
  },

  _triggerSilentSync() {
    const app = getApp();
    if (app && typeof app.startSync === 'function') {
      app.startSync();
    }
  },

  /**
   * 编辑计划
   */
  onEditPlan() {
    const { plan } = this.data;
    requireLogin(this, '登录后即可编辑你的训练计划', () => {
      wx.navigateTo({
        url: '/pages/plans/create/create?planId=' + plan.id
      });
    });
  },

  /**
   * 删除计划
   */
  onDeletePlan() {
    requireLogin(this, '登录后即可管理你的训练计划', () => {
      this.setData({ showDeleteModal: true });
    });
  },

  onCancelDeletePlan() {
    this.setData({ showDeleteModal: false });
  },

  onConfirmDeletePlan() {
    const { plan } = this.data;
    if (!plan) return;
    this.setData({ showDeleteModal: false });

    const planExercises = find('plan_exercises', { plan_id: plan.id });
    planExercises.forEach(pe => {
      remove('plan_exercises', pe.id);
    });

    remove('plans', plan.id);
    this._triggerSilentSync();

    wx.showToast({ title: '计划已删除', icon: 'success' });

    setTimeout(() => {
      wx.navigateBack();
    }, 800);
  },

  /**
   * 返回
   */
  onBack() {
    wx.navigateBack();
  },

  onShareAppMessage() {
    if (this.data.isTemplate && this.data.templateId && this.data.plan) {
      return buildShareAppMessage({
        title: `${this.data.plan.name} · 经典训练计划推荐`,
        path: `/pages/plans/detail/detail?templateId=${this.data.templateId}`
      });
    }
    return buildShareAppMessage();
  },

  onShareTimeline() {
    if (this.data.isTemplate && this.data.templateId && this.data.plan) {
      return buildShareTimeline({
        title: `${this.data.plan.name} · 经典训练计划推荐`,
        query: `templateId=${this.data.templateId}`
      });
    }
    return buildShareTimeline();
  }
});
