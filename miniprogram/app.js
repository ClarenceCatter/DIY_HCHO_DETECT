// app.js
App({
  onLaunch: function (options) {
    console.log('🚀 小程序启动，场景值:', options?.scene || 'unknown');

    // 1. 云开发初始化（必须，但异步执行，不阻塞页面加载）
    this.initCloudBase();

    // 2. 获取系统信息
    this.getSystemInfo();

    // 3. 检查登录状态（可选）
    this.checkLoginStatus();
  },
  
  onShow: function (options) {
    console.log('📱 小程序显示，场景值:', options?.scene || 'unknown');
  },
  
  onHide: function () {
    console.log('💤 小程序隐藏');
  },
  
  onError: function (msg) {
    console.error('❌ 全局错误:', msg);
  },
  
  // 初始化云开发
  initCloudBase: function() {
    console.log('☁️ 开始初始化云开发...');

    // 从配置获取环境ID,避免硬编码
    const envConfig = this.globalData.config;
    if (!envConfig || !envConfig.env) {
      console.error('❌ 云开发配置缺失');
      this.globalData.cloudError = { message: '云开发配置缺失' };
      return;
    }

    wx.cloud.init({
      env: envConfig.env,
      region: envConfig.region || "ap-shanghai",
      traceUser: true
    }).then(() => {
      console.log('✅ 云开发初始化成功');
      console.log('📊 云环境ID:', envConfig.env);

      // 标记云开发已就绪
      this.globalData.cloudReady = true;

      // 通知已加载的页面
      this.notifyCloudReady();

    }).catch(err => {
      console.error('❌ 云开发初始化失败:', err);
      this.globalData.cloudError = err;
      // 提供重试机制
      setTimeout(() => this.initCloudBase(), 3000);
    });
  },
  
  // 获取系统信息
  getSystemInfo: function() {
    Promise.resolve().then(() => {
      try {
        const systemInfo = wx.getSystemInfoSync();
        this.globalData.systemInfo = systemInfo;
        console.log('📱 系统信息:', {
          platform: systemInfo.platform,
          version: systemInfo.version,
          SDKVersion: systemInfo.SDKVersion
        });
      } catch (err) {
        console.error('❌ 获取系统信息失败:', err);
      }
    });
  },
  
  // 检查登录状态
  checkLoginStatus: function() {
    this.globalData.isLoggedIn = false;
  },
  
  // 通知页面云开发已就绪
  notifyCloudReady: function() {
    // 获取当前页面实例
    const pages = getCurrentPages();
    if (pages.length > 0) {
      const currentPage = pages[pages.length - 1];
      
      // 如果页面有 onCloudReady 方法，则调用
      if (currentPage && typeof currentPage.onCloudReady === 'function') {
        currentPage.onCloudReady();
      }
    }
  },
  
  // 全局数据
  globalData: {
    // 云开发状态
    cloudReady: false,
    cloudError: null,
    
    // 系统信息
    systemInfo: null,
    
    // 用户状态
    isLoggedIn: false,
    userInfo: null,
    
    // 应用配置
    config: {
      env: "graduation-project-1d1ai79b0b887",
      region: "ap-shanghai",
      defaultDevice: "ESP8266_Device_01"
    },
    
    // 缓存数据
    sensorData: null,
    lastUpdateTime: null
  },
  
  // 全局工具方法
  utils: {
    // 格式化时间
    formatTime: function(date) {
      // 参数校验
      if (!date) {
        date = new Date();
      }
      const d = new Date(date);
      // 验证日期有效性
      if (isNaN(d.getTime())) {
        console.error('❌ 无效的日期参数:', date);
        return '无效日期';
      }
      return `${d.getFullYear()}-${(d.getMonth()+1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
    },
    
    // 显示加载提示
    showLoading: function(title = '加载中') {
      wx.showLoading({ title, mask: true });
    },
    
    // 隐藏加载提示
    hideLoading: function() {
      wx.hideLoading();
    },
    
    // 显示成功提示
    showSuccess: function(title, duration = 1500) {
      wx.showToast({ title, icon: 'success', duration });
    },
    
    // 显示错误提示
    showError: function(title, duration = 2000) {
      wx.showToast({ title, icon: 'none', duration });
    }
  }
});