// Maya's box tags (bare tag + a components .css, no registration). Registered components
// declare their own `HTMLElementTagNameMap` entry next to their `defineElement`.
declare global {
  interface HTMLElementTagNameMap {
    // songbird's components/atoms/layout.css (imported by index.css)
    row: HTMLElement;
    column: HTMLElement;
    box: HTMLElement;
    // layout/maya-app.css (data/controllers/app/app.ts)
    'maya-app': HTMLElement;
    'app-list': HTMLElement;
    'app-chat': HTMLElement;
    'app-views': HTMLElement;
    'app-settings': HTMLElement;
    'settings-card': HTMLElement;
  }
}

export {};
