import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  forbidOnly: true,
  workers: 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', {open:'never'}]],
  use: {baseURL:'http://127.0.0.1:4173', trace:'retain-on-failure', screenshot:'only-on-failure'},
  projects: [{name:'mobile-chromium',use:{...devices['iPhone 13'],browserName:'chromium',viewport:{width:844,height:390},launchOptions:{args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox']}}}],
  webServer:{command:'npm run preview -- --port 4173 --strictPort',url:'http://127.0.0.1:4173',reuseExistingServer:false,timeout:30000},
});
