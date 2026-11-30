import { PurgeCSS } from 'purgecss';
import { writeFileSync } from 'node:fs';
const [,, pub] = process.argv;
const res = await new PurgeCSS().purge({
  content: [`${pub}/**/*.html`, `${pub}/assets/app.js`],
  css: [process.argv[3]],
  keyframes: false, fontFace: false, variables: false,
  safelist: { standard: ['open','menu-active','menu-open','active','selected','form-success','form-error','visible','html','body'],
              greedy: [/^calendar-/, /^booking-/, /^turnstile/, /^advisory-/, /^field-/, /^privacy-check/, /^reveal/] },
});
writeFileSync(`${pub}/assets/site.purged.css`, res[0].css);
console.log('bytes', res[0].css.length);
