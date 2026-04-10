Page({
  data: {
    // 查询参数
    device_id: '',
    create_time: '',
    year_month: '',
    day: '',
    
    // 分页参数
    limit: 20,
    page: 1,
    sort_by: 'create_time',
    sort_order: 'desc',
    
    // 加载状态
    isLoading: false
  },

  onLoad: function(options) {
    // 页面加载时可以做一些初始化
  },

  // 输入框事件处理
  onDeviceIdChange: function(e) {
    this.setData({ device_id: e.detail.value.trim() });
  },
  
  onCreateTimeChange: function(e) {
    this.setData({ create_time: e.detail.value.trim() });
  },
  
  onYearMonthChange: function(e) {
    this.setData({ year_month: e.detail.value.trim() });
  },
  
  onDayChange: function(e) {
    this.setData({ day: e.detail.value.trim() });
  },

  // 执行查询
  executeQuery: function() {
    this.setData({ isLoading: true });
    
    // 构建查询参数
    const params = {};
    
    if (this.data.device_id) {
      params.device_id = this.data.device_id;
    }
    
    if (this.data.create_time) {
      params.create_time = this.data.create_time;
    }
    
    if (this.data.year_month) {
      params.year_month = this.data.year_month;
    }
    
    if (this.data.day && !isNaN(this.data.day)) {
      params.day = parseInt(this.data.day);
    }
    
    // 添加分页参数
    params.limit = this.data.limit;
    params.page = this.data.page;
    params.sort_by = this.data.sort_by;
    params.sort_order = this.data.sort_order;
    
    console.log('查询参数:', params);
    
    wx.cloud.callFunction({
      name: 'querySensorData',
      data: params
    })
    .then(res => {
      this.setData({ isLoading: false });
      console.log('查询结果:', res);
      
      if (res.result && res.result.code === 0) {
        // 跳转到结果页面
        wx.navigateTo({
          url: `/pages/result/result?data=${encodeURIComponent(JSON.stringify(res.result))}&params=${encodeURIComponent(JSON.stringify(params))}`
        });
      } else {
        wx.showToast({
          title: res.result?.message || '查询失败',
          icon: 'none',
          duration: 2000
        });
      }
    })
    .catch(err => {
      console.error('查询失败:', err);
      this.setData({ isLoading: false });
      wx.showToast({
        title: '网络连接失败',
        icon: 'none',
        duration: 2000
      });
    });
  },

  // 返回首页
  goBack: function() {
    wx.navigateBack();
  }
});