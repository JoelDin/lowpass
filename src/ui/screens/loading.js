import { logo } from '../logo.js';

export default {
  html: ({ t }) => `
    <div class="loading-box">
      ${logo()}
      <div class="loading-line"><i></i></div>
      <p class="loading-text"><b>${t('loading.text')}</b><span>${t('loading.tip')}</span></p>
    </div>`,
};
