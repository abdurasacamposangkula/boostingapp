const liveServerUrl = process.env['CAPACITOR_SERVER_URL']?.trim() ?? '';
const useLiveServer = /^https:\/\//i.test(liveServerUrl);

const config = {
  appId: 'shop.proboostph.app',
  appName: 'CHOCOPH',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
    ...(useLiveServer ? { url: liveServerUrl.replace(/\/+$/, '') } : {}),
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#2563EB',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#FFFFFF',
    },
  },
};

export default config;
