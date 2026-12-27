import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.heist.royalmint3d',
  appName: 'Royal Mint Heist 3D',
  webDir: 'dist',
  backgroundColor: '#090a0f',
  server: {
    androidScheme: 'https',
    hostname: 'localhost',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#090a0f',
    webContentsDebuggingEnabled: false,
    captureInput: true,
  },
};

export default config;
