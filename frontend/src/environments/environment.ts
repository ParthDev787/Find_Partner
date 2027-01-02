export const environment = {
  production: false,
  websiteApiBaseUrl: 'http://localhost:5150',
  adminApiBaseUrl: 'http://localhost:5151',
  appApiBaseUrl: 'http://localhost:5152',
  enableDemoQuickLogin: true,
  demoAccounts: [
    { label: 'Alex (@alex)', username: 'alex', password: 'Demo@123', secondary: false },
    { label: 'Admin (admin)', username: 'admin', password: 'Admin@123', secondary: true }
  ]
};
