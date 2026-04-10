Page({
  data: {
    // 页面数据
    queryData: [],
    pagination: null,
    stats: null,
    queryParams: {},
    
    // 页面状态
    loading: false
  },

  onLoad: function(options) {
    // 解析传入的数据
    const resultData = options.data ? JSON.parse(decodeURIComponent(options.data)) : null;
    const queryParams = options.params ? JSON.parse(decodeURIComponent(options.params)) : {};
    
    console.log('结果页面接收数据:', { resultData, queryParams });
    
    if (resultData && resultData.code === 0) {
      // 处理查询结果数据
      const processedList = (resultData.data.list || []).map(item => {
        return {
          ...item,
          // 格式化为字符串，避免在 WXML 中进行复杂运算
          hcho_formatted: item.hcho ? item.hcho.toFixed(4) : '0.0000',
          temperature_formatted: item.temperature ? item.temperature.toFixed(1) : '0.0',
          humidity_formatted: item.humidity ? item.humidity.toFixed(1) : '0.0',
          tvoc_formatted: item.tvoc ? item.tvoc.toFixed(4) : '0.0000',
          co2_formatted: item.co2 ? item.co2.toFixed(0) : '0'
        };
      });
      
      this.setData({
        queryData: processedList,
        pagination: resultData.data.pagination || null,
        stats: resultData.data.stats || null,
        queryParams: resultData.data.query_params || queryParams,
        loading: false
      });
      
      // 调试：查看第一条处理后的数据
      if (processedList.length > 0) {
        console.log('处理后的第一条数据:', processedList[0]);
      }
    } else {
      wx.showToast({
        title: '数据加载失败',
        icon: 'none',
        duration: 1500
      });
      
      setTimeout(() => {
        this.goBack();
      }, 1500);
    }
  },

  // 格式化时间
  formatTime: function(timeStr) {
    if (!timeStr) return '未知时间';
    
    try {
      const date = new Date(timeStr);
      return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch (e) {
      return timeStr;
    }
  },

  // 加载上一页
  loadPrevPage: function() {
    if (this.data.pagination && this.data.pagination.page > 1) {
      this.loadPage(this.data.pagination.page - 1);
    }
  },

  // 加载下一页
  loadNextPage: function() {
    if (this.data.pagination && this.data.pagination.has_more) {
      this.loadPage(this.data.pagination.page + 1);
    }
  },

  // 加载指定页
loadPage: function(pageNum) {
  const params = {
    ...this.data.queryParams,
    page: pageNum,
    limit: this.data.pagination.limit
  };
  
  this.setData({ loading: true });
  
  wx.showLoading({ title: '加载中...' });
  
  wx.cloud.callFunction({
    name: 'querySensorData',
    data: params
  })
  .then(res => {
    wx.hideLoading();
    this.setData({ loading: false });
    
    if (res.result && res.result.code === 0) {
      // 在分页加载时也要格式化数据
      const processedList = (res.result.data.list || []).map(item => ({
        ...item,
        hcho_formatted: item.hcho ? item.hcho.toFixed(4) : '0.0000',
        temperature_formatted: item.temperature ? item.temperature.toFixed(1) : '0.0',
        humidity_formatted: item.humidity ? item.humidity.toFixed(1) : '0.0',
        tvoc_formatted: item.tvoc ? item.tvoc.toFixed(4) : '0.0000',
        co2_formatted: item.co2 ? item.co2.toFixed(0) : '0'
      }));
      
      this.setData({
        queryData: processedList,
        pagination: res.result.data.pagination || null,
        stats: res.result.data.stats || null
      });
    } else {
      wx.showToast({
        title: res.result?.message || '加载失败',
        icon: 'none',
        duration: 2000
      });
    }
  })
  .catch(err => {
    wx.hideLoading();
    this.setData({ loading: false });
    wx.showToast({
      title: '网络错误',
      icon: 'none',
      duration: 2000
    });
  });
},

  // 返回上一页
  goBack: function() {
    wx.navigateBack();
  }
});