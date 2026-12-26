/* Declarative event wiring: markup names an action, scripts provide it.
     <button data-action="name" data-arg="x">   runs on click
     <select data-change="name">                runs on change
   "data-self" ignores clicks that come from a child element (dialog backdrops). */

export function bindActions(actions) {
  for (const [type, attribute] of [
    ['click', 'data-action'],
    ['change', 'data-change']
  ]) {
    document.addEventListener(type, (event) => {
      const element = event.target.closest(`[${attribute}]`);
      if (!element || (element.hasAttribute('data-self') && event.target !== element)) return;
      actions[element.getAttribute(attribute)]?.(element.dataset.arg, element, event);
    });
  }
}
