/* Landing page: translation, language menu and pictures in the reader's language. */

import * as I18n from '../app/js/shared/i18n.js';

I18n.apply();
document.title = I18n.t('l.title');
document.getElementById('lang').addEventListener('change', (event) => I18n.set(event.target.value));

if (I18n.lang !== 'en') {
  for (const element of document.querySelectorAll('[data-alt]')) element.alt = I18n.t(element.getAttribute('data-alt'));
  /* The planner and the request exist in three languages: show the reader's own. */
  for (const element of document.querySelectorAll('[data-shot]')) {
    for (const name of ['srcset', 'src']) {
      if (element.hasAttribute(name))
        element.setAttribute(name, element.getAttribute(name).replace(/-en-/g, `-${I18n.lang}-`));
    }
  }
}
