'use strict'
const messages={
  "en": "Getting ready to launch…",
  "ru": "Готовим приложение к запуску…",
  "ja": "起動の準備をしています…",
  "de": "Start wird vorbereitet…",
  "fr": "Préparation du lancement…",
  "es": "Preparando el inicio…",
  "pt": "Preparando o aplicativo…",
  "zh": "正在准备启动…"
}
const locale=localStorage.lang || navigator.language.split('-')[0]
document.documentElement.lang=Object.hasOwn(messages,locale)?locale:'en'
document.querySelector('[role=status]').textContent=messages[document.documentElement.lang]
